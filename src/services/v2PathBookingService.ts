import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

export type V2BookingAvailability = 'AVAILABLE' | 'BOOKED';
export type V2BookingType = 'TEMPLE' | 'HOME' | 'OTHER';
export type V2BookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RESCHEDULED' | 'CANCELLED';

export interface V2BookingCalendarSlot {
  id: string;
  serviceDate: string;
  startTime: string;
  endTime: string;
  availability: V2BookingAvailability;
  bookingType: V2BookingType;
}

export interface V2MandalCalendarEvent { id: string; name: string; date: string; description: string | null; abstract: string | null; status: string; }

export interface V2PathBookingRequest {
  id: string;
  slotId: string;
  serviceDate: string;
  startTime: string;
  endTime: string;
  status: V2BookingStatus;
  bookingType: V2BookingType;
  createdAt: string;
  updatedAt: string;
  participantsCount: number;
  // Applicant details are returned only for the request owner or a manager,
  // as enforced by the Staging path_bookings RLS policy.
  familyName?: string;
  mobile?: string;
  address?: string;
  specialInstructions?: string | null;
  adminNotes?: string | null;
}

type BookingRow = {
  id: string;
  slot_id: string;
  status: V2BookingStatus;
  created_at: string;
  updated_at: string;
  family_name?: string;
  mobile?: string;
  address?: string;
  special_instructions?: string | null;
  admin_notes?: string | null;
  participants_count?: number;
};

type SlotRow = {
  id: string;
  service_date: string;
  start_time: string;
  end_time: string;
  booking_type: V2BookingType;
};

function db() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase;
}

function isManager(role: string): boolean {
  return role === 'admin' || role === 'sub_admin';
}

export const v2PathBookingService = {
  async listCalendarSlots(fromDate: string, toDate: string): Promise<V2BookingCalendarSlot[]> {
    const client = db();
    const { mandalId } = await getActiveMandalContext();
    const { data, error } = await client.rpc('get_path_booking_calendar', {
      p_from_date: fromDate,
      p_to_date: toDate,
    });
    if (error) throw error;
    const safeRows = (data ?? []) as Array<{
      service_date: string; start_time: string; end_time: string;
      availability: V2BookingAvailability;
    }>;
    if (safeRows.length === 0) return [];

    // Load only active slots in the requested date range, then use a keyed
    // lookup rather than repeatedly scanning the full slot array for each day.
    const { data: slotData, error: slotError } = await client
      .from('path_booking_slots')
      .select('id,service_date,start_time,end_time,booking_type')
      .eq('mandal_id', mandalId)
      .eq('is_active', true)
      .gte('service_date', fromDate)
      .lte('service_date', toDate);
    if (slotError) throw slotError;

    const slotByTime = new Map<string, {
      id: string; service_date: string; start_time: string; end_time: string; booking_type: V2BookingType;
    }>();
    for (const slot of (slotData ?? []) as Array<{
      id: string; service_date: string; start_time: string; end_time: string; booking_type: V2BookingType;
    }>) {
      const key = [
        String(slot.service_date).slice(0, 10),
        String(slot.start_time).slice(0, 5),
        String(slot.end_time).slice(0, 5),
      ].join('|');
      slotByTime.set(key, slot);
    }

    return safeRows.flatMap((row) => {
      const serviceDate = String(row.service_date).slice(0, 10);
      const startTime = String(row.start_time).slice(0, 5);
      const endTime = String(row.end_time).slice(0, 5);
      const match = slotByTime.get([serviceDate, startTime, endTime].join('|'));
      if (!match) return [];
      return [{
        id: match.id,
        serviceDate,
        startTime,
        endTime,
        availability: row.availability,
        bookingType: match.booking_type,
      }];
    });
  },

  async listCalendarPrograms(fromDate: string, toDate: string): Promise<V2MandalCalendarEvent[]> {
    const { data, error } = await db().rpc('get_path_booking_program_events', {
      p_from_date: fromDate,
      p_to_date: toDate,
    });
    if (error) throw error;
    return ((data ?? []) as Array<{ id: string; name: string; event_date: string; description: string | null; abstract: string | null; status: string }>).map((row) => ({
      id: row.id, name: row.name, date: String(row.event_date).slice(0, 10),
      description: row.description, abstract: row.abstract, status: row.status,
    }));
  },

  async listRequests(): Promise<V2PathBookingRequest[]> {
    const client = db();
    const { mandalId } = await getActiveMandalContext();
    // RLS limits non-managers to their own rows, so returning these fields
    // lets a member/user view and share their own booking receipt safely.
    const columns = 'id,slot_id,status,created_at,updated_at,family_name,mobile,address,special_instructions,admin_notes,participants_count';

    // RLS limits non-managers to their own requests. Do not weaken or bypass it.
    const { data: bookingData, error: bookingError } = await client
      .from('path_bookings')
      .select(columns)
      .eq('mandal_id', mandalId)
      .order('created_at', { ascending: false });
    if (bookingError) throw bookingError;

    const rows = (bookingData ?? []) as unknown as BookingRow[];
    if (rows.length === 0) return [];
    const slotIds = [...new Set(rows.map((row) => row.slot_id))];
    const { data: slotData, error: slotError } = await client
      .from('path_booking_slots')
      .select('id,service_date,start_time,end_time,booking_type')
      .eq('mandal_id', mandalId)
      .in('id', slotIds);
    if (slotError) throw slotError;

    const slots = new Map<string, SlotRow>(
      ((slotData ?? []) as unknown as SlotRow[]).map((slot) => [slot.id, slot])
    );
    return rows.flatMap((row) => {
      const slot = slots.get(row.slot_id);
      if (!slot) return [];
      return [{
        id: row.id,
        slotId: row.slot_id,
        serviceDate: String(slot.service_date).slice(0, 10),
        startTime: String(slot.start_time).slice(0, 5),
        endTime: String(slot.end_time).slice(0, 5),
        status: row.status,
        bookingType: slot.booking_type,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        participantsCount: Number(row.participants_count ?? 1),
        familyName: row.family_name,
        mobile: row.mobile,
        address: row.address,
        specialInstructions: row.special_instructions,
        adminNotes: row.admin_notes,
      }];
    });
  },

  async createSlot(input: { serviceDate: string; startTime: string; endTime: string; bookingType: V2BookingType }): Promise<string> {
    const client = db();
    const { mandalId, role } = await getActiveMandalContext();
    if (!isManager(role)) throw new Error('Only Admin or Co-Admin can create slots.');
    const isSaturday = new Date(input.serviceDate + 'T12:00:00').getDay() === 6;
    if ((input.bookingType === 'TEMPLE' && !isSaturday) || (input.bookingType !== 'TEMPLE' && isSaturday)) {
      throw new Error('शनिवारसाठी मंदिर बुकिंग आणि इतर दिवसांसाठी घर/इतर ठिकाणचे पाठ बुकिंग निवडा.');
    }
    if (!input.startTime || !input.endTime || input.endTime <= input.startTime) {
      throw new Error('योग्य सुरुवातीची आणि समाप्तीची वेळ निवडा.');
    }
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) throw new Error('Please sign in.');
    const { data: existing, error: existingError } = await client.from('path_booking_slots')
      .select('id').eq('mandal_id', mandalId).eq('service_date', input.serviceDate)
      .eq('start_time', input.startTime).eq('end_time', input.endTime).eq('is_active', true).maybeSingle();
    if (existingError) throw existingError;
    if (existing?.id) return existing.id;
    const { data: created, error } = await client.from('path_booking_slots').insert({
      mandal_id: mandalId, service_date: input.serviceDate, booking_type: input.bookingType,
      start_time: input.startTime, end_time: input.endTime, created_by: userData.user.id, is_active: true,
    }).select('id').single();
    if (error) throw error;
    return created.id;
  },

  async deleteSlot(slotId: string): Promise<void> {
    const client = db();
    const { mandalId, role } = await getActiveMandalContext();
    if (!isManager(role)) throw new Error('Only Admin or Co-Admin can remove slots.');
    const { error } = await client.from('path_booking_slots').delete().eq('mandal_id', mandalId).eq('id', slotId);
    if (error) throw error;
  },

  async createRequest(input: {
    serviceDate: string;
    startTime: string;
    endTime: string;
    bookingType: V2BookingType;
    familyName: string;
    mobile: string;
    address: string;
    specialInstructions?: string;
    participantsCount: number;
  }): Promise<string> {
    const client = db();
    await getActiveMandalContext();
    const { data, error } = await client.rpc('create_path_booking_request', {
      p_service_date: input.serviceDate,
      p_start_time: input.startTime,
      p_end_time: input.endTime,
      p_booking_type: input.bookingType,
      p_family_name: input.familyName.trim(),
      p_mobile: input.mobile.trim(),
      p_address: input.address.trim(),
      p_special_instructions: input.specialInstructions?.trim() || null,
      p_participants_count: input.participantsCount,
    });
    if (error) throw error;
    if (typeof data !== 'string' || !data) throw new Error('बुकिंग विनंती सर्व्हरकडून निश्चित झाली नाही.');
    return data;
  },

  async cancelOwnRequest(bookingId: string): Promise<string> {
    const client = db();
    await getActiveMandalContext();
    const { data, error } = await client.rpc('cancel_own_path_booking', {
      p_booking_id: bookingId,
    });
    if (error) throw error;
    if (typeof data !== 'string' || !data) {
      throw new Error('बुकिंग रद्द झाल्याची सर्व्हरकडून पुष्टी मिळाली नाही.');
    }
    return data;
  },

  async reviewRequest(input: {
    bookingId: string;
    action: 'APPROVE' | 'REJECT' | 'RESCHEDULE' | 'CANCEL';
    newSlotId?: string;
    adminNotes?: string;
  }): Promise<string> {
    const client = db();
    const { role } = await getActiveMandalContext();
    if (!isManager(role)) {
      throw new Error('Only Admin or Co-Admin can manage Path Bookings.');
    }
    const { data, error } = await client.rpc('review_path_booking', {
      p_booking_id: input.bookingId,
      p_action: input.action,
      p_new_slot_id: input.newSlotId ?? null,
      p_admin_notes: input.adminNotes?.trim() || null,
    });
    if (error) throw error;
    if (typeof data !== 'string' || !data) {
      throw new Error('The booking update was not confirmed by the server.');
    }
    return data;
  },
};
