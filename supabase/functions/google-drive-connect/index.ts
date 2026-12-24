import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const encoder = new TextEncoder();
const allowedOrigins = new Set([
  "https://shri-sundarkand-mandal-management.vercel.app",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
  ...(Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((v) => {
    try { return new URL(v.trim()).origin; } catch { return ""; }
  }).filter(Boolean),
]);

function isAllowedOrigin(origin: string) {
  if (allowedOrigins.has(origin)) return true;
  try {
    const host = new URL(origin).hostname;
    return /^shri-sundarkand-mandal-management-[a-z0-9-]+-sundarkand-mandal\\.vercel\\.app$/.test(host);
  } catch {
    return false;
  }
}
function cors(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
  if (isAllowedOrigin(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}
function b64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function unb64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
async function sha256(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function encryptToken(token: string) {
  const raw = Deno.env.get("GOOGLE_TOKEN_ENCRYPTION_KEY") ?? "";
  const keyBytes = unb64(raw);
  if (keyBytes.length !== 32) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(token));
  return `${b64(iv)}.${b64(new Uint8Array(encrypted))}`;
}
function getAdmin() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function getManager(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw new Error("Authentication required.");
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!anon) throw new Error("Supabase publishable key is not configured.");
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) throw new Error("Invalid session.");
  const admin = getAdmin();
  const { data: membership, error: membershipError } = await admin.from("mandal_members")
    .select("mandal_id,role").eq("user_id", data.user.id).eq("is_active", true)
    .in("role", ["admin", "sub_admin"]).maybeSingle();
  if (membershipError || !membership) throw new Error("Only Admin or Co-Admin can connect Google Drive.");
  return { admin, user: data.user, mandalId: membership.mandal_id as string };
}

Deno.serve(async (req: Request) => {
  const headers = cors(req);
  const origin = req.headers.get("Origin") ?? "";
  if (origin && !isAllowedOrigin(origin)) return json({ error: "Origin not allowed." }, 403, headers);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");

    // OAuth callback is authenticated by a single-use, expiring, random state record.
    if (req.method === "GET" && code && state) {
      const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
      const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
      const redirectUri = Deno.env.get("GOOGLE_REDIRECT_URI");
      if (!clientId || !clientSecret || !redirectUri) throw new Error("Google OAuth environment variables are not configured.");
      const admin = getAdmin();
      const stateHash = await sha256(state);
      const { data: stateRow, error: stateError } = await admin.from("google_drive_oauth_states")
        .select("mandal_id,user_id,expires_at,used_at,redirect_url")
        .eq("state_hash", stateHash).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (stateError || !stateRow) throw new Error("OAuth state is invalid, expired, or already used.");
      const { data: consumed, error: consumeError } = await admin.from("google_drive_oauth_states")
        .update({ used_at: new Date().toISOString() }).eq("state_hash", stateHash).is("used_at", null)
        .select("state_hash").maybeSingle();
      if (consumeError || !consumed) throw new Error("OAuth state could not be consumed.");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code, client_id: clientId, client_secret: clientSecret,
          redirect_uri: redirectUri, grant_type: "authorization_code",
        }),
      });
      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok || !tokenData.refresh_token) {
        console.error("[google-drive-connect] token exchange failed", tokenData.error ?? tokenResponse.status);
        throw new Error("Google did not return a refresh token. Reconnect and approve Drive access.");
      }
      const encrypted = await encryptToken(tokenData.refresh_token);
      const userInfoResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userInfo = userInfoResponse.ok ? await userInfoResponse.json() : {};
      const { error: saveError } = await admin.from("mandal_google_drive_connections").upsert({
        mandal_id: stateRow.mandal_id,
        google_account_email: userInfo.email ?? null,
        encrypted_refresh_token: encrypted,
        token_key_version: 1,
        connection_status: "CONNECTED",
        connected_by: stateRow.user_id,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "mandal_id" });
      if (saveError) throw new Error("Google Drive connection could not be saved.");
      const redirect = stateRow.redirect_url ?? Deno.env.get("DRIVE_CONNECT_REDIRECT_URL")
        ?? "https://shri-sundarkand-mandal-management.vercel.app/settings?drive=connected";
      return Response.redirect(redirect, 302);
    }

    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
    const { action } = await req.json();
    const { admin, user, mandalId } = await getManager(req);

    if (action === "auth_url") {
      await admin.from("google_drive_oauth_states").delete().lt("expires_at", new Date().toISOString());
      const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
      const redirectUri = Deno.env.get("GOOGLE_REDIRECT_URI");
      if (!clientId || !redirectUri) throw new Error("Google OAuth client configuration is incomplete.");
      const random = crypto.getRandomValues(new Uint8Array(32));
      const state = b64(random).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      const stateHash = await sha256(state);
      const { error } = await admin.from("google_drive_oauth_states").insert({
        state_hash: stateHash, mandal_id: mandalId, user_id: user.id,
        redirect_url: isAllowedOrigin(req.headers.get("Origin") ?? "")
          ? new URL("/settings?drive=connected", req.headers.get("Origin")!).toString()
          : (Deno.env.get("DRIVE_CONNECT_REDIRECT_URL") ?? "https://shri-sundarkand-mandal-management.vercel.app/settings?drive=connected"),
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (error) throw new Error("Could not start Google Drive authorization.");
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirectUri, response_type: "code",
        access_type: "offline", prompt: "consent",
        scope: "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email",
        state,
      }).toString();
      return json({ authorization_url: authUrl.toString(), expires_in_seconds: 600 }, 200, headers);
    }

    if (action === "status") {
      const { data, error } = await admin.from("mandal_google_drive_connections")
        .select("google_account_email,drive_folder_id,connection_status,connected_at,updated_at")
        .eq("mandal_id", mandalId).maybeSingle();
      if (error) throw new Error("Could not read Google Drive connection status.");
      return json({ connected: data?.connection_status === "CONNECTED", connection: data ?? null }, 200, headers);
    }

    if (action === "disconnect") {
      const { data: current } = await admin.from("mandal_google_drive_connections")
        .select("encrypted_refresh_token").eq("mandal_id", mandalId).maybeSingle();
      if (current?.encrypted_refresh_token) {
        try {
          const raw = Deno.env.get("GOOGLE_TOKEN_ENCRYPTION_KEY") ?? "";
          const keyBytes = unb64(raw);
          const [ivPart, dataPart] = current.encrypted_refresh_token.split(".");
          const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
          const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(ivPart) }, key, unb64(dataPart));
          const refreshToken = new TextDecoder().decode(clear);
          await fetch("https://oauth2.googleapis.com/revoke", {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token: refreshToken }),
          });
        } catch (revokeError) {
          console.warn("[google-drive-connect] Google token revocation did not complete.", revokeError);
        }
      }
      const { error } = await admin.from("mandal_google_drive_connections").delete().eq("mandal_id", mandalId);
      if (error) throw new Error("Google Drive could not be disconnected.");
      return json({ success: true }, 200, headers);
    }

    return json({ error: "Unsupported action." }, 400, headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = /Authentication required|Invalid session/.test(message) ? 401
      : /Only Admin or Co-Admin/.test(message) ? 403 : 400;
    return json({ error: message }, status, headers);
  }
});
