import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function mapStatus(event: string): "SENT" | "DELIVERED" | "FAILED" | "SKIPPED" | null {
  const value = event.toLowerCase().replace(/[\s-]+/g, "_");
  if (["sent", "accepted"].includes(value)) return "SENT";
  if (value === "delivered") return "DELIVERED";
  if (["soft_bounce", "hard_bounce", "rejected", "rej", "blacklisted", "bl"].includes(value)) return "FAILED";
  if (["skip", "skipped", "unsubscribe", "unsubscribed"].includes(value)) return "SKIPPED";
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token") ?? "";
    if (!/^[a-f0-9]{64}$/.test(token)) return response({ error: "Unauthorized webhook." }, 401);

    const payload = await req.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return response({ error: "Invalid webhook payload." }, 400);
    }
    if (payload.type && String(payload.type).toLowerCase() !== "transactional") {
      return response({ error: "Unsupported SMS webhook type." }, 400);
    }

    const db = adminClient();
    const tokenHash = await sha256Hex(token);
    const now = new Date().toISOString();
    const { data: tokenRow, error: tokenError } = await db.from("birthday_notification_sms_webhook_tokens")
      .select("log_id").eq("token_hash", tokenHash).gt("expires_at", now).maybeSingle();
    if (tokenError || !tokenRow) return response({ error: "Unauthorized webhook." }, 401);

    const { data: log, error: logError } = await db.from("birthday_notification_logs")
      .select("id,mandal_id,status").eq("id", tokenRow.log_id).eq("channel", "SMS").maybeSingle();
    if (logError || !log) return response({ error: "SMS log not found." }, 404);

    const eventType = String(payload.msg_status ?? payload.event ?? payload.description ?? "unknown")
      .trim().toLowerCase().slice(0, 80);
    const mappedStatus = mapStatus(eventType);
    const providerMessageId = payload.messageId === undefined || payload.messageId === null
      ? null : String(payload.messageId).slice(0, 120);
    const ts = Number(payload.ts_event);
    const eventAt = Number.isFinite(ts) && ts > 0
      ? new Date(ts * 1000).toISOString()
      : (payload.date && !Number.isNaN(Date.parse(String(payload.date)))
        ? new Date(String(payload.date)).toISOString() : now);
    const reason = String(payload.description ?? payload.reason ?? payload.error_code ?? "")
      .trim().slice(0, 500) || null;

    const { error: eventError } = await db.from("birthday_notification_sms_events").upsert({
      mandal_id: log.mandal_id,
      log_id: log.id,
      provider_message_id: providerMessageId,
      event_type: eventType,
      mapped_status: mappedStatus,
      event_at: eventAt,
      reason,
    }, { onConflict: "log_id,event_type,event_at", ignoreDuplicates: true });
    if (eventError) throw new Error("SMS delivery event could not be recorded.");

    if (mappedStatus) {
      const allowedPrevious = mappedStatus === "SENT" ? ["QUEUED"]
        : ["QUEUED", "SENT"];
      const patch: Record<string, unknown> = { status: mappedStatus };
      if (mappedStatus === "FAILED" || mappedStatus === "SKIPPED") patch.error_code = reason;
      const { error: statusError } = await db.from("birthday_notification_logs").update(patch)
        .eq("id", log.id).in("status", allowedPrevious);
      if (statusError) throw new Error("SMS delivery status could not be updated.");
    }

    if (providerMessageId) {
      const { error: messageIdError } = await db.from("birthday_notification_logs")
        .update({ provider_message_id: providerMessageId })
        .eq("id", log.id);
      if (messageIdError) throw new Error("SMS provider reference could not be saved.");
    }

    return response({ success: true });
  } catch (error) {
    console.error("[brevo-sms-status] webhook processing failed", error instanceof Error ? error.message : "unknown");
    return response({ error: "SMS webhook processing failed." }, 500);
  }
});
