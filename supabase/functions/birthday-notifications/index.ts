import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function localDateParts(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { date: `${value.year}-${value.month}-${value.day}`, monthDay: `${value.month}-${value.day}`, hour: Number(value.hour) };
}
async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomWebhookToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toIndianRecipient(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return "";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const cronToken = (req.headers.get("x-cron-secret") ?? "").trim();
  if (!cronToken) return json({ error: "Unauthorized scheduler request." }, 401);

  try {
    const db = adminClient();
    const { data: validCronSecret, error: secretError } = await db.rpc("verify_birthday_cron_secret", {
      p_secret: cronToken,
    });
    if (secretError || validCronSecret !== true) {
      return json({ error: "Unauthorized scheduler request." }, 401);
    }
    const { data: settings, error: settingsError } = await db.from("birthday_notification_settings")
      .select("mandal_id,sms_enabled,timezone,send_hour")
      .order("mandal_id");
    if (settingsError) throw new Error("Birthday notification settings could not be loaded.");

    const brevoKey = Deno.env.get("BREVO_API_KEY");
    const brevoSender = Deno.env.get("BREVO_SMS_SENDER");
    const brevoTemplateId = Number(Deno.env.get("BREVO_SMS_TEMPLATE_ID") ?? "");
    let inAppCreated = 0;
    let smsQueued = 0;
    let smsSkipped = 0;
    let failures = 0;

    for (const setting of settings ?? []) {
      const zone = setting.timezone || "Asia/Kolkata";
      const local = localDateParts(zone);
      if (local.hour !== Number(setting.send_hour ?? 9)) continue;

      const { data: members, error: memberError } = await db.from("mandal_directory_members")
        .select("id,mandal_id,name,phone,date_of_birth,birthday_sms_opt_in,birthday_sms_opt_in_at,birthday_sms_consent_method")
        .eq("mandal_id", setting.mandal_id).eq("active", true).not("date_of_birth", "is", null);
      if (memberError) { failures += 1; continue; }

      const todays = (members ?? []).filter((m) => {
        const dob = String(m.date_of_birth ?? "");
        return dob.length >= 10 && dob.slice(5, 10) === local.monthDay;
      });
      if (!todays.length) continue;

      const { data: managers, error: managerError } = await db.from("mandal_members")
        .select("user_id").eq("mandal_id", setting.mandal_id).eq("is_active", true).in("role", ["admin", "sub_admin"]);
      if (managerError) { failures += 1; continue; }

      const { data: mandal } = await db.from("mandals").select("name").eq("id", setting.mandal_id).maybeSingle();
      for (const member of todays) {
        const { data: inAppLog, error: logError } = await db.from("birthday_notification_logs")
          .insert({
            mandal_id: setting.mandal_id, directory_member_id: member.id,
            notification_date: local.date, channel: "IN_APP", status: "SENT", sent_at: new Date().toISOString(),
          }).select("id").maybeSingle();
        if (logError?.code === "23505") {
          // Already processed today; do not duplicate reminders.
        } else if (logError) {
          failures += 1;
        } else if (inAppLog) {
          const notifications = (managers ?? []).map((manager) => ({
            mandal_id: setting.mandal_id, user_id: manager.user_id,
            notification_type: "BIRTHDAY_REMINDER",
            title: "आज सभासदाचा वाढदिवस आहे",
            body: `${member.name} यांचा आज वाढदिवस आहे.`,
            payload: { directory_member_id: member.id, date: local.date },
          }));
          if (notifications.length) {
            const { error } = await db.from("mandal_notifications").insert(notifications);
            if (error) failures += 1;
            else inAppCreated += notifications.length;
          }
        }

        const hasConsent = member.birthday_sms_opt_in === true
          && !!member.birthday_sms_opt_in_at
          && !!member.birthday_sms_consent_method;
        if (!setting.sms_enabled || !hasConsent) { smsSkipped += 1; continue; }
        if (!brevoKey || !brevoSender || !Number.isInteger(brevoTemplateId) || brevoTemplateId <= 0) {
          smsSkipped += 1;
          continue;
        }
        const recipient = toIndianRecipient(String(member.phone ?? ""));
        if (!recipient) { smsSkipped += 1; continue; }

        const { data: existingSms } = await db.from("birthday_notification_logs")
          .select("id,status").eq("directory_member_id", member.id)
          .eq("notification_date", local.date).eq("channel", "SMS").maybeSingle();
        if (existingSms && existingSms.status !== "FAILED") continue;

        let smsLogId: string;
        if (existingSms) {
          const { data: resetLog, error: resetError } = await db.from("birthday_notification_logs")
            .update({ status: "QUEUED", error_code: null, provider_message_id: null, sent_at: null })
            .eq("id", existingSms.id).select("id").single();
          if (resetError || !resetLog) { failures += 1; continue; }
          smsLogId = resetLog.id;
        } else {
          const { data: reservedLog, error: reserveError } = await db.from("birthday_notification_logs").insert({
            mandal_id: setting.mandal_id, directory_member_id: member.id,
            notification_date: local.date, channel: "SMS", status: "QUEUED",
          }).select("id").single();
          if (reserveError || !reservedLog) { if (reserveError?.code !== "23505") failures += 1; continue; }
          smsLogId = reservedLog.id;
        }

        const webhookToken = randomWebhookToken();
        const tokenHash = await sha256Hex(webhookToken);
        const tokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const { error: tokenError } = await db.from("birthday_notification_sms_webhook_tokens").upsert({
          log_id: smsLogId, token_hash: tokenHash, expires_at: tokenExpiresAt,
        }, { onConflict: "log_id" });
        if (tokenError) {
          await db.from("birthday_notification_logs").update({ status: "FAILED", error_code: "WEBHOOK_TOKEN_SETUP_FAILED" }).eq("id", smsLogId);
          failures += 1;
          continue;
        }

        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        if (!supabaseUrl) {
          await db.from("birthday_notification_logs").update({ status: "FAILED", error_code: "SUPABASE_URL_MISSING" }).eq("id", smsLogId);
          failures += 1;
          continue;
        }
        const webhookUrl = new URL("/functions/v1/brevo-sms-status", supabaseUrl);
        webhookUrl.searchParams.set("token", webhookToken);

        const smsResponse = await fetch("https://api.brevo.com/v3/transactionalSMS/send", {
          method: "POST",
          headers: { "api-key": brevoKey, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            sender: brevoSender,
            recipient,
            templateId: brevoTemplateId,
            params: { FNAME: member.name, MANDAL_NAME: mandal?.name ?? "श्री सुंदरकांड मंडळ" },
            type: "transactional",
            tag: "mandal-birthday",
            unicodeEnabled: true,
            webUrl: webhookUrl.toString(),
          }),
        });
        const smsResult = await smsResponse.json().catch(() => ({}));
        if (!smsResponse.ok || !smsResult.messageId) {
          failures += 1;
          await db.from("birthday_notification_logs").update({
            status: "FAILED",
            error_code: String(smsResult.code ?? (smsResponse.ok ? "MISSING_MESSAGE_ID" : smsResponse.status)).slice(0, 120),
          }).eq("id", smsLogId);
          await db.from("birthday_notification_sms_webhook_tokens").delete().eq("log_id", smsLogId);
        } else {
          const { error: smsLogError } = await db.from("birthday_notification_logs").update({
            provider_message_id: String(smsResult.messageId),
            sent_at: new Date().toISOString(),
          }).eq("id", smsLogId);
          if (smsLogError) failures += 1;
          else smsQueued += 1;
        }
      }
    }
    return json({ success: true, in_app_notifications_created: inAppCreated, sms_queued: smsQueued, sms_skipped: smsSkipped, failures });
  } catch (error) {
    console.error("[birthday-notifications] processing failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Birthday notification processing failed." }, 500);
  }
});
