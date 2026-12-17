// Supabase Edge Function: manage-user-accounts
// Actions: { action: "list" } or { action: "delete", targetUserId: string, reason: string }
// SUPABASE_SERVICE_ROLE_KEY is read only from the Edge Function environment.
import { createClient } from "npm:@supabase/supabase-js@2";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeOrigin(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin;
  } catch {
    return "";
  }
}

function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const allowed = new Set<string>();
  for (const item of (raw ?? "").split(",")) {
    const normalized = normalizeOrigin(item);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

function resolveCorsState(req: Request): {
  headers: Record<string, string>;
  originHeaderPresent: boolean;
  originAllowed: boolean;
} {
  const rawOrigin = req.headers.get("Origin")?.trim() ?? "";
  const originHeaderPresent = rawOrigin.length > 0;
  const normalizedOrigin = originHeaderPresent ? normalizeOrigin(rawOrigin) : "";
  const allowlist = parseAllowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));
  const originAllowed = Boolean(normalizedOrigin && allowlist.has(normalizedOrigin));

  return {
    originHeaderPresent,
    originAllowed,
    headers: {
      ...(originAllowed ? { "Access-Control-Allow-Origin": normalizedOrigin, "Vary": "Origin" } : {}),
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  };
}

function makeJsonResponder(corsHeaders: Record<string, string>) {
  return (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}

Deno.serve(async (req: Request) => {
  const { headers: corsHeaders, originHeaderPresent, originAllowed } = resolveCorsState(req);
  const json = makeJsonResponder(corsHeaders);

  if (originHeaderPresent && !originAllowed) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Server configuration is incomplete." }, 500);
  }

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Authentication required." }, 401);

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Invalid session." }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const actorId = authData.user.id;

  let payload: { action?: string; targetUserId?: string; reason?: string };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  if (payload.action === "my_access_status") {
    const [{ count: mandalCount, error: mandalCountError }, { data: myMembership, error: membershipError }] =
      await Promise.all([
        admin.from("mandals").select("id", { count: "exact", head: true }),
        admin
          .from("mandal_members")
          .select("mandal_id, role, is_active")
          .eq("user_id", actorId)
          .eq("is_active", true)
          .maybeSingle(),
      ]);

    if (mandalCountError || membershipError) {
      return json({ error: "Could not verify account status." }, 500);
    }

    return json({
      hasMandal: (mandalCount ?? 0) > 0,
      role: myMembership?.role ?? "user",
      isActive: !!myMembership?.is_active,
      mandalId: myMembership?.mandal_id ?? null,
    });
  }

  const { data: actorMemberships, error: actorError } = await admin
    .from("mandal_members")
    .select("mandal_id, role")
    .eq("user_id", actorId)
    .eq("is_active", true)
    .in("role", ["admin", "sub_admin"]);

  if (actorError) return json({ error: "Could not verify account-management permission." }, 500);
  if (!actorMemberships?.length) return json({ error: "Access denied." }, 403);
  if (actorMemberships.length !== 1) return json({ error: "Ambiguous Mandal access; contact the system administrator." }, 403);

  const mandalId = actorMemberships[0].mandal_id;
  const { count: mandalCount, error: mandalCountError } = await admin
    .from("mandals")
    .select("id", { count: "exact", head: true });
  if (mandalCountError || mandalCount !== 1) {
    return json({ error: "Global account listing is enabled only for this single-Mandal deployment." }, 403);
  }

  if (payload.action === "list") {
    const users: Array<{
      id: string;
      email?: string;
      created_at: string;
      email_confirmed_at?: string | null;
      banned_until?: string | null;
      user_metadata?: Record<string, unknown>;
    }> = [];
    const perPage = 1000;
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) return json({ error: "Could not load registered accounts." }, 500);
      users.push(...data.users);
      if (data.users.length < perPage) break;
    }

    const ids = users.map((user) => user.id);
    const [profilesResult, membershipsResult] = ids.length
      ? await Promise.all([
          admin.from("profiles").select("id, full_name").in("id", ids),
          admin.from("mandal_members").select("user_id, role, is_active").eq("mandal_id", mandalId).in("user_id", ids),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];

    if (profilesResult.error || membershipsResult.error) {
      return json({ error: "Could not load account details." }, 500);
    }

    const profiles = new Map((profilesResult.data ?? []).map((row: { id: string; full_name: string | null }) => [row.id, row.full_name]));
    const memberships = new Map((membershipsResult.data ?? []).map((row: { user_id: string; role: string; is_active: boolean }) => [row.user_id, row]));
    const now = Date.now();
    const accounts = users.map((user) => {
      const membership = memberships.get(user.id);
      const profileName = profiles.get(user.id);
      const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
      const email = user.email ?? "";
      const banned = !!user.banned_until && new Date(user.banned_until).getTime() > now;
      return {
        user_id: user.id,
        full_name: profileName || metadataName || email.split("@")[0] || "नाव उपलब्ध नाही",
        email,
        created_at: user.created_at,
        role: membership?.role ?? "user",
        is_active: !banned && (membership?.is_active ?? true),
        email_confirmed: !!user.email_confirmed_at,
      };
    });

    accounts.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return json({ accounts, mandalId, currentUserId: actorId });
  }

  if (payload.action === "delete") {
    const targetUserId = typeof payload.targetUserId === "string" ? payload.targetUserId.trim() : "";
    const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";
    if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
      return json({ error: "A valid target user ID is required." }, 400);
    }
    if (!reason || reason.length > 500) {
      return json({ error: "A removal reason of 1–500 characters is required." }, 400);
    }
    if (targetUserId === actorId) {
      return json({ error: "You cannot remove your own account." }, 400);
    }

    const { data: targetMembership, error: targetMembershipError } = await admin
      .from("mandal_members")
      .select("role, is_active")
      .eq("mandal_id", mandalId)
      .eq("user_id", targetUserId)
      .maybeSingle();
    if (targetMembershipError) return json({ error: "Could not verify the target account." }, 500);

    if (targetMembership?.role === "admin" && targetMembership.is_active) {
      const { count, error: countError } = await admin
        .from("mandal_members")
        .select("user_id", { count: "exact", head: true })
        .eq("mandal_id", mandalId)
        .eq("role", "admin")
        .eq("is_active", true);
      if (countError) return json({ error: "Could not verify active Admin count." }, 500);
      if ((count ?? 0) <= 1) return json({ error: "The last active Admin account cannot be removed." }, 409);
    }

    const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
    if (targetError || !targetData.user) return json({ error: "Target account not found." }, 404);

    const targetEmail = targetData.user.email ?? "";
    const { error: auditError } = await admin
      .from("admin_audit_log")
      .insert({
        mandal_id: mandalId,
        actor_user_id: actorId,
        target_user_id: targetUserId,
        actor_email: authData.user.email ?? null,
        target_email: targetEmail,
        action: "USER_ACCOUNT_DELETE_ATTEMPTED",
        details: { previous_role: targetMembership?.role ?? "user", reason },
      });
    if (auditError) return json({ error: "Could not create the required audit record." }, 500);

    const { error: deleteError } = await admin.auth.admin.deleteUser(targetUserId);
    if (deleteError) {
      await admin.from("admin_audit_log").insert({
        mandal_id: mandalId,
        actor_user_id: actorId,
        target_user_id: targetUserId,
        actor_email: authData.user.email ?? null,
        target_email: targetEmail,
        action: "USER_ACCOUNT_DELETE_FAILED",
        details: { previous_role: targetMembership?.role ?? "user", reason, error: deleteError.message },
      });
      return json({ error: deleteError.message || "Could not remove the account." }, 500);
    }

    // Audit records are append-only: record completion as a new event, never update history.
    const { error: completionAuditError } = await admin.from("admin_audit_log").insert({
      mandal_id: mandalId,
      actor_user_id: actorId,
      target_user_id: null,
      actor_email: authData.user.email ?? null,
      target_email: targetEmail,
      action: "USER_ACCOUNT_DELETED",
      details: { target_user_id: targetUserId, previous_role: targetMembership?.role ?? "user", reason },
    });

    return json({
      success: true,
      deletedUserId: targetUserId,
      auditWarning: !!completionAuditError,
    });
  }

  return json({ error: "Unsupported action." }, 400);
});
