import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const migrationPath = path.resolve(
  process.cwd(),
  'supabase/migrations/20270101110000_path_booking_lifecycle_history.sql'
);

test('Path Booking lifecycle migration provides requester-only atomic cancellation', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.cancel_own_path_booking\(p_booking_id uuid\)/i);
  assert.match(sql, /booked_by\s*=\s*v_actor/i);
  assert.match(sql, /FOR UPDATE/i);
  assert.match(sql, /v_booking\.status\s*=\s*'CANCELLED'/i);
  assert.match(sql, /v_booking\.status NOT IN \('PENDING', 'APPROVED', 'RESCHEDULED'\)/i);
  assert.match(sql, /v_start\s*<=\s*now\(\)/i);
  assert.match(sql, /SET status = 'CANCELLED'/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.cancel_own_path_booking\(uuid\) TO authenticated/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.cancel_own_path_booking\(uuid\) FROM PUBLIC, anon/i);
});

test('Path Booking lifecycle history is append-only and preserves full row snapshots', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.path_booking_history/i);
  assert.match(sql, /booking_snapshot jsonb NOT NULL/i);
  assert.match(sql, /requester_user_id uuid NOT NULL/i);
  assert.match(sql, /previous_slot_id uuid/i);
  assert.match(sql, /new_slot_id uuid/i);
  assert.match(sql, /AFTER INSERT OR UPDATE OR DELETE ON public\.path_bookings/i);
  assert.match(sql, /REVOKE ALL ON public\.path_booking_history[\s\S]*FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /path_booking_history_owner_or_manager/i);
  assert.match(sql, /REVOKE DELETE ON public\.path_bookings FROM authenticated/i);
});

test('notification lifecycle records events without claiming external delivery', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.path_booking_notification_events/i);
  for (const event of ['REQUEST_RECEIVED', 'APPROVED', 'REJECTED', 'RESCHEDULED', 'CANCELLED']) {
    assert.match(sql, new RegExp(event));
  }
  assert.match(sql, /delivery_status text NOT NULL DEFAULT 'EVENT_RECORDED'/i);
  assert.match(sql, /channel text NOT NULL DEFAULT 'IN_APP'/i);
  assert.match(sql, /does not send push, SMS, email or WhatsApp/i);
  assert.match(sql, /path_booking_notification_owner_or_manager/i);
});
