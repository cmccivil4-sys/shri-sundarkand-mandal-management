// Supabase Edge Function: manage-user-accounts
// Actions:
// - { action: "my_access_status" }
// - { action: "list" }
// - { action: "delete", targetUserId: string, reason: string }
// SUPABASE_SERVICE_ROLE_KEY is read only from the Edge Function environment.
import { createClient } from "npm:@supabase/supabase-js@2";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_CHUNK_SIZE = 150;
const VALID_ROLES = new Set(["user", "member", "sub_admin", "admin"]);

function normalizeOrigin(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:" && parsed.protocol !== "capacitor:") return "";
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
  if (allowlist.size === 0) {
    allowlist.add("https://shri-sundarkand-mandal-management.vercel.app");
  }
  // Capacitor Android origins used by the installed APK.
  allowlist.add("capacitor://localhost");
  allowlist.add("https://localhost");
  allowlist.add("http://localhost");
  const originAllowed = Boolean(normalizedOrigin && allowlist.has(normalizedOrigin));

  return {
    originHeaderPresent,
    originAllowed,
    headers: {
      ...(originAllowed ? { "Access-Control-Allow-Origin": normalizedOrigin, "Vary": "Origin" } : {}),
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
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

function chunkArray<T>(items: ReadonlyArray<T>, size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function extractBearerToken(authorizationHeader: string | null): string {
  const match = (authorizationHeader ?? "").match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

function normalizeRole(raw: unknown): "user" | "member" | "sub_admin" | "admin" {
  if (typeof raw === "string" && VALID_ROLES.has(raw)) {
    return raw as "user" | "member" | "sub_admin" | "admin";
  }
  return "user";
}

function isUserBanned(bannedUntil: string | null | undefined, nowMs: number): boolean {
  if (!bannedUntil) return false;
  const timestamp = new Date(bannedUntil).getTime();
  return Number.isFinite(timestamp) && timestamp > nowMs;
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
  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("[manage-user-accounts] Missing required Supabase environment variables.");
    return json({ error: "Server configuration is incomplete." }, 500);
  }

  const token = extractBearerToken(req.headers.get("Authorization"));
  if (!token) {
    return json({ error: "Authentication required." }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) {
    return json({ error: "Invalid session." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const actorId = authData.user.id;
  const normalizedActorId = actorId.toLowerCase();

  let rawPayload: unknown;
  try {
    rawPayload = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return json({ error: "Invalid request body." }, 400);
  }

  const payload = rawPayload as { action?: unknown; targetUserId?: unknown; reason?: unknown; role?: unknown };
  const action = typeof payload.action === "string" ? payload.action : "";

  try {
    if (action === "my_access_status") {
      const [
        { count: mandalCount, error: mandalCountError },
        { data: myMemberships, error: membershipError },
      ] = await Promise.all([
        admin.from("mandals").select("id", { count: "exact", head: true }),
        admin
          .from("mandal_members")
          .select("mandal_id, role, is_active")
          .eq("user_id", actorId)
          .eq("is_active", true)
          .limit(2),
      ]);

      if (mandalCountError || membershipError) {
        console.error("[manage-user-accounts] my_access_status query failed.", {
          mandalCountError: mandalCountError?.message,
          membershipError: membershipError?.message,
        });
        return json({ error: "Could not verify account status." }, 500);
      }

      if ((myMemberships?.length ?? 0) > 1) {
        return json({ error: "Ambiguous Mandal access; contact the system administrator." }, 403);
      }

      const myMembership = myMemberships?.[0] ?? null;
      // Safety net for accounts created before the approval queue was introduced:
      // first verified login also creates the pending request if none exists.
      if (!myMembership && (mandalCount ?? 0) === 1 && authData.user.email_confirmed_at) {
        const { data: onlyMandal, error: onlyMandalError } = await admin.from("mandals").select("id").limit(1).single();
        if (onlyMandalError || !onlyMandal) {
          console.error("[manage-user-accounts] fallback registration Mandal lookup failed.", onlyMandalError?.message);
        } else {
          const fullName = typeof authData.user.user_metadata?.full_name === "string"
            ? authData.user.user_metadata.full_name.trim().slice(0, 160) : "";
          const { data: priorRequest, error: priorRequestError } = await admin
            .from("registration_approval_requests").select("status").eq("user_id", actorId).maybeSingle();
          if (!priorRequestError && !priorRequest) {
            const { error: fallbackInsertError } = await admin.from("registration_approval_requests").upsert({
              mandal_id: onlyMandal.id, user_id: actorId, full_name: fullName,
              email: (authData.user.email ?? "").trim().toLowerCase(), status: "PENDING",
            }, { onConflict: "user_id" });
            if (fallbackInsertError) console.error("[manage-user-accounts] fallback approval request insert failed.", fallbackInsertError.message);
          }
        }
      }
      const { data: priorApproval, error: priorApprovalError } = await admin
        .from("registration_approval_requests")
        .select("mandal_id,status,rejection_reason")
        .eq("user_id", actorId)
        .maybeSingle();
      if (priorApprovalError) {
        console.error("[manage-user-accounts] prior approval lookup failed.", priorApprovalError.message);
        return json({ error: "Could not verify dashboard access." }, 500);
      }
      const { data: inactiveMembership, error: inactiveMembershipError } = await admin
        .from("mandal_members")
        .select("user_id")
        .eq("user_id", actorId)
        .eq("is_active", false)
        .limit(1)
        .maybeSingle();
      if (inactiveMembershipError) {
        console.error("[manage-user-accounts] inactive membership lookup failed.", inactiveMembershipError.message);
        return json({ error: "Could not verify dashboard access." }, 500);
      }
      const approvedDashboardUser = !myMembership && !inactiveMembership && !!priorApproval && (
        priorApproval.status === "APPROVED" ||
        (priorApproval.status === "WITHDRAWN" && priorApproval.rejection_reason === "Account designation changed to user")
      );

      return json({
        hasMandal: (mandalCount ?? 0) > 0,
        role: myMembership ? normalizeRole(myMembership.role) : "user",
        isActive: !!myMembership?.is_active || approvedDashboardUser,
        mandalId: myMembership?.mandal_id ?? (approvedDashboardUser ? priorApproval.mandal_id : null),
      });
    }


    // A verified signup submits its approval request here. This path is intentionally
    // available to an authenticated new user before they have a Mandal membership.
    if (action === "request_registration_approval") {
      const { count: mandalCount, error: mandalCountError } = await admin
        .from("mandals").select("id", { count: "exact", head: true });
      if (mandalCountError || mandalCount !== 1) {
        console.error("[manage-user-accounts] registration Mandal lookup failed.", mandalCountError?.message);
        return json({ error: "Mandal registration is not available. Please contact the administrator." }, 409);
      }
      const { data: mandal, error: mandalError } = await admin.from("mandals").select("id").limit(1).single();
      if (mandalError || !mandal) return json({ error: "Could not locate the Mandal." }, 500);
      const { data: existingMembership, error: existingMembershipError } = await admin
        .from("mandal_members").select("role,is_active")
        .eq("mandal_id", mandal.id).eq("user_id", actorId).maybeSingle();
      if (existingMembershipError) return json({ error: "Could not verify existing Mandal access." }, 500);
      if (existingMembership?.is_active && ["admin", "sub_admin", "member"].includes(existingMembership.role)) {
        return json({ success: true, status: "already_assigned" });
      }
      const fullName = typeof authData.user.user_metadata?.full_name === "string"
        ? authData.user.user_metadata.full_name.trim().slice(0, 160) : "";
      const email = (authData.user.email ?? "").trim().toLowerCase();
      const { data: existingRequest, error: requestLookupError } = await admin
        .from("registration_approval_requests").select("id,status")
        .eq("user_id", actorId).maybeSingle();
      if (requestLookupError) return json({ error: "Could not check the existing approval request." }, 500);
      if (existingRequest?.status === "APPROVED") return json({ success: true, status: "approved" });
      const requestWrite = await admin.from("registration_approval_requests").upsert({
        mandal_id: mandal.id, user_id: actorId, full_name: fullName, email,
        status: "PENDING", requested_at: new Date().toISOString(),
        reviewed_at: null, reviewed_by: null, assigned_role: null, rejection_reason: null,
      }, { onConflict: "user_id" });
      if (requestWrite.error) {
        console.error("[manage-user-accounts] registration approval request insert failed.", requestWrite.error.message);
        return json({ error: "Could not submit the approval request." }, 500);
      }
      return json({ success: true, status: "pending" });
    }

    const { data: actorMemberships, error: actorError } = await admin
      .from("mandal_members")
      .select("mandal_id, role")
      .eq("user_id", actorId)
      .eq("is_active", true)
      .in("role", ["admin", "sub_admin"]);

    if (actorError) {
      console.error("[manage-user-accounts] actor permission lookup failed.", actorError.message);
      return json({ error: "Could not verify account-management permission." }, 500);
    }
    if (!actorMemberships?.length) {
      return json({ error: "Access denied." }, 403);
    }
    if (actorMemberships.length !== 1) {
      return json({ error: "Ambiguous Mandal access; contact the system administrator." }, 403);
    }

    const mandalId = actorMemberships[0].mandal_id;
    const actorRole = actorMemberships[0].role;
    const { count: mandalCount, error: mandalCountError } = await admin
      .from("mandals")
      .select("id", { count: "exact", head: true });
    if (mandalCountError) {
      console.error("[manage-user-accounts] mandal count check failed.", mandalCountError.message);
      return json({ error: "Could not verify Mandal configuration." }, 500);
    }
    if (mandalCount !== 1) {
      return json({ error: "Global account listing is enabled only for this single-Mandal deployment." }, 403);
    }


    if (action === "list_registration_requests") {
      const { data: requests, error: requestsError } = await admin
        .from("registration_approval_requests")
        .select("id,user_id,full_name,email,status,requested_at")
        .eq("mandal_id", mandalId).eq("status", "PENDING")
        .order("requested_at", { ascending: true });
      if (requestsError) {
        console.error("[manage-user-accounts] approval request list failed.", requestsError.message);
        return json({ error: "Could not load pending registration requests." }, 500);
      }
      return json({ requests: requests ?? [] });
    }

    if (action === "decide_registration_request") {
      const targetUserId = typeof payload.targetUserId === "string" ? payload.targetUserId.trim() : "";
      const role = typeof payload.role === "string" ? payload.role : "";
      const decision = typeof payload.reason === "string" ? payload.reason : "";
      if (!targetUserId || !UUID_REGEX.test(targetUserId) || targetUserId.toLowerCase() === normalizedActorId) {
        return json({ error: "A valid different target user is required." }, 400);
      }
      if (decision === "approve" && !["member", "sub_admin", "admin"].includes(role)) {
        return json({ error: "Choose a valid designation before approval." }, 400);
      }
      if (decision !== "approve" && decision !== "reject") return json({ error: "Invalid approval decision." }, 400);

      const { data: request, error: requestError } = await admin.from("registration_approval_requests")
        .select("id,mandal_id,user_id,status,email").eq("mandal_id", mandalId)
        .eq("user_id", targetUserId).eq("status", "PENDING").maybeSingle();
      if (requestError || !request) return json({ error: "Pending registration request not found." }, 404);

      let targetEmail = request.email ?? "";
      if (decision === "approve") {
        const { data: authTarget, error: authTargetError } = await admin.auth.admin.getUserById(targetUserId);
        if (authTargetError || !authTarget?.user?.email_confirmed_at) {
          return json({ error: "The user's email must be verified before approval." }, 409);
        }
        targetEmail = authTarget.user.email ?? targetEmail;
        if (actorMemberships[0].role === "sub_admin" && role !== "member") {
          return json({ error: "Only the Admin can approve an Admin or Co-Admin designation." }, 403);
        }
      }

      const { data: decisionResult, error: decisionError } = await admin.rpc("decide_registration_request_atomic", {
        p_mandal_id: mandalId,
        p_actor_user_id: actorId,
        p_target_user_id: targetUserId,
        p_decision: decision,
        p_role: decision === "approve" ? role : null,
        p_actor_email: authData.user.email ?? null,
        p_target_email: targetEmail,
      });
      if (decisionError) {
        console.error("[manage-user-accounts] atomic registration decision failed.", decisionError.message);
        const message = decisionError.message ?? "";
        const status = /Only the Admin|last active Admin|email must be verified|Pending registration request not found/i.test(message) ? 409 : 500;
        return json({ error: message || "The registration decision could not be saved." }, status);
      }
      return json(decisionResult ?? { success: true, status: decision === "approve" ? "APPROVED" : "REJECTED" });
    }

    if (action === "list") {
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
        if (error) {
          console.error("[manage-user-accounts] listUsers failed.", error.message);
          return json({ error: "Could not load registered accounts." }, 500);
        }
        users.push(...data.users);
        if (data.users.length < perPage) break;
      }

      const ids = users.map((user) => user.id);
      const profiles = new Map<string, string | null>();
      const memberships = new Map<string, { user_id: string; role: string; is_active: boolean }>();
      const approvalRequests = new Map<string, { status: string; rejection_reason: string | null }>();

      // Chunk .in() lookups to stay safely within PostgREST URL length limits.
      for (const idChunk of chunkArray(ids, ID_CHUNK_SIZE)) {
        const [profilesResult, membershipsResult, approvalResult] = await Promise.all([
          admin.from("profiles").select("id, full_name").in("id", idChunk),
          admin
            .from("mandal_members")
            .select("user_id, role, is_active")
            .eq("mandal_id", mandalId)
            .in("user_id", idChunk),
          admin
            .from("registration_approval_requests")
            .select("user_id, status, rejection_reason")
            .eq("mandal_id", mandalId)
            .in("user_id", idChunk),
        ]);

        if (profilesResult.error || membershipsResult.error || approvalResult.error) {
          console.error("[manage-user-accounts] detail chunk query failed.", {
            profilesError: profilesResult.error?.message,
            membershipsError: membershipsResult.error?.message,
            approvalError: approvalResult.error?.message,
          });
          return json({ error: "Could not load account details." }, 500);
        }

        for (const row of (profilesResult.data ?? []) as Array<{ id: string; full_name: string | null }>) {
          profiles.set(row.id, row.full_name);
        }
        for (const row of (membershipsResult.data ?? []) as Array<{ user_id: string; role: string; is_active: boolean }>) {
          memberships.set(row.user_id, row);
        }
        for (const row of (approvalResult.data ?? []) as Array<{ user_id: string; status: string; rejection_reason: string | null }>) {
          approvalRequests.set(row.user_id, row);
        }
      }

      const now = Date.now();
      const accounts = users.map((user) => {
        const membership = memberships.get(user.id);
        const profileName = profiles.get(user.id);
        const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
        const email = user.email ?? "";
        const banned = isUserBanned(user.banned_until, now);
        const approval = approvalRequests.get(user.id);
        const approvedDashboardUser = approval?.status === "APPROVED"
          || (approval?.status === "WITHDRAWN" && approval.rejection_reason === "Account designation changed to user");
        return {
          user_id: user.id,
          full_name: profileName || metadataName || email.split("@")[0] || "नाव उपलब्ध नाही",
          email,
          created_at: user.created_at,
          role: membership ? normalizeRole(membership.role) : "user",
          is_active: !banned && (membership ? membership.is_active : approvedDashboardUser),
          email_confirmed: !!user.email_confirmed_at,
        };
      });

      accounts.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      return json({ accounts, mandalId, currentUserId: actorId });
    }

    if (action === "delete") {
      const targetUserId = typeof payload.targetUserId === "string" ? payload.targetUserId.trim() : "";
      const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";
      if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
        return json({ error: "A valid target user ID is required." }, 400);
      }
      if (!reason || reason.length > 500) {
        return json({ error: "A removal reason of 1–500 characters is required." }, 400);
      }

      const normalizedTargetUserId = targetUserId.toLowerCase();
      if (normalizedTargetUserId === normalizedActorId) {
        return json({ error: "You cannot remove your own account." }, 400);
      }

      const { data: targetMembership, error: targetMembershipError } = await admin
        .from("mandal_members")
        .select("role, is_active")
        .eq("mandal_id", mandalId)
        .eq("user_id", normalizedTargetUserId)
        .maybeSingle();
      if (targetMembershipError) {
        console.error("[manage-user-accounts] target membership check failed.", targetMembershipError.message);
        return json({ error: "Could not verify the target account." }, 500);
      }

      if (actorRole === "sub_admin" && ["admin", "sub_admin"].includes(targetMembership?.role ?? "")) {
        return json({ error: "Only the Admin can remove an Admin or Co-Admin account." }, 403);
      }

      if (targetMembership?.role === "admin" && targetMembership.is_active) {
        const { count, error: countError } = await admin
          .from("mandal_members")
          .select("user_id", { count: "exact", head: true })
          .eq("mandal_id", mandalId)
          .eq("role", "admin")
          .eq("is_active", true);
        if (countError) {
          console.error("[manage-user-accounts] active admin count failed.", countError.message);
          return json({ error: "Could not verify active Admin count." }, 500);
        }
        if ((count ?? 0) <= 1) {
          return json({ error: "The last active Admin account cannot be removed." }, 409);
        }
      }

      const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(normalizedTargetUserId);
      if (targetError || !targetData.user) {
        return json({ error: "Target account not found." }, 404);
      }

      const targetEmail = targetData.user.email ?? "";

      const { error: pinVerificationError } = await admin.rpc("consume_recent_user_pin", {
        p_mandal_id: mandalId,
        p_user_id: actorId,
      });
      if (pinVerificationError) {
        console.warn("[manage-user-accounts] account deletion PIN verification rejected.", pinVerificationError.message);
        return json({ error: "A fresh PIN verification is required before deleting an account." }, 409);
      }
      const { error: auditError } = await admin
        .from("admin_audit_log")
        .insert({
          mandal_id: mandalId,
          actor_user_id: actorId,
          target_user_id: normalizedTargetUserId,
          actor_email: authData.user.email ?? null,
          target_email: targetEmail,
          action: "USER_ACCOUNT_DELETE_ATTEMPTED",
          details: { previous_role: targetMembership?.role ?? "user", reason },
        });
      if (auditError) {
        console.error("[manage-user-accounts] delete attempt audit insert failed.", auditError.message);
        return json({ error: "Could not create the required audit record." }, 500);
      }

      const { error: deleteError } = await admin.auth.admin.deleteUser(normalizedTargetUserId);
      if (deleteError) {
        console.error("[manage-user-accounts] deleteUser failed.", deleteError.message);
        try {
          await admin.from("admin_audit_log").insert({
            mandal_id: mandalId,
            actor_user_id: actorId,
            target_user_id: normalizedTargetUserId,
            actor_email: authData.user.email ?? null,
            target_email: targetEmail,
            action: "USER_ACCOUNT_DELETE_FAILED",
            details: { previous_role: targetMembership?.role ?? "user", reason },
          });
        } catch (failedAuditErr) {
          console.error("[manage-user-accounts] delete failure audit insert threw.", failedAuditErr);
        }
        return json(
          { error: "Could not remove the account. Linked database records may prevent deletion." },
          500
        );
      }

      // Audit records are append-only: record completion as a new event, never update history.
      const { error: completionAuditError } = await admin.from("admin_audit_log").insert({
        mandal_id: mandalId,
        actor_user_id: actorId,
        target_user_id: null,
        actor_email: authData.user.email ?? null,
        target_email: targetEmail,
        action: "USER_ACCOUNT_DELETED",
        details: { target_user_id: normalizedTargetUserId, previous_role: targetMembership?.role ?? "user", reason },
      });
      if (completionAuditError) {
        console.error("[manage-user-accounts] completion audit insert failed.", completionAuditError.message);
      }

      return json({
        success: true,
        deletedUserId: normalizedTargetUserId,
        auditWarning: !!completionAuditError,
      });
    }

    return json({ error: "Unsupported action." }, 400);
  } catch (err) {
    console.error("[manage-user-accounts] unhandled error.", err instanceof Error ? err.message : err);
    return json({ error: "Unexpected server error." }, 500);
  }
});
