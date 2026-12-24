import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const token = (req.headers.get("x-cron-secret") ?? "").trim();
    if (!token) return json({ error: "Unauthorized scheduler request." }, 401);
    const db = adminClient();
    const { data: valid, error: verifyError } = await db.rpc("verify_birthday_cron_secret", { p_secret: token });
    if (verifyError || valid !== true) return json({ error: "Unauthorized scheduler request." }, 401);

    const now = new Date().toISOString();
    const { data: expired, error: expiredError } = await db.from("bhajan_library_upload_sessions")
      .select("id,storage_path").is("consumed_at", null).lte("expires_at", now).limit(100);
    if (expiredError) throw new Error("Expired Bhajan upload sessions could not be loaded.");

    let filesRemoved = 0;
    let sessionsRemoved = 0;
    let failures = 0;
    for (const session of expired ?? []) {
      const { error: storageError } = await db.storage.from("bhajan-library").remove([session.storage_path]);
      if (storageError) { failures += 1; continue; }
      filesRemoved += 1;
      const { error: deleteError } = await db.from("bhajan_library_upload_sessions").delete().eq("id", session.id);
      if (deleteError) failures += 1;
      else sessionsRemoved += 1;
    }

    const retentionCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error: consumedError } = await db.from("bhajan_library_upload_sessions")
      .delete().not("consumed_at", "is", null).lt("consumed_at", retentionCutoff);
    if (consumedError) failures += 1;

    const { data: tokenRows, error: tokenError } = await db.from("birthday_notification_sms_webhook_tokens")
      .delete().lte("expires_at", now).select("log_id");
    if (tokenError) failures += 1;

    return json({
      success: true,
      expired_upload_files_removed: filesRemoved,
      expired_upload_sessions_removed: sessionsRemoved,
      consumed_upload_sessions_retention_days: 7,
      expired_sms_webhook_tokens_removed: tokenRows?.length ?? 0,
      failures,
    });
  } catch (error) {
    console.error("[maintenance-cleanup] failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Scheduled maintenance cleanup failed." }, 500);
  }
});
