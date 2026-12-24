import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const MAX_FILE_SIZE = 52_428_800;
const MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "application/rtf",
]);
const encoder = new TextEncoder();

function responseJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}
function isAllowedOrigin(origin: string, allow: Set<string>) {
  if (allow.has(origin)) return true;
  try {
    const host = new URL(origin).hostname;
    return /^shri-sundarkand-mandal-management-[a-z0-9-]+-sundarkand-mandal\\.vercel\\.app$/.test(host);
  } catch {
    return false;
  }
}
function cors(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  const allow = new Set([
    "https://shri-sundarkand-mandal-management.vercel.app",
    "capacitor://localhost", "https://localhost", "http://localhost",
    ...(Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((v) => {
      try { return new URL(v.trim()).origin; } catch { return ""; }
    }).filter(Boolean),
  ]);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (isAllowedOrigin(origin, allow)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function adminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function context(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw new Error("Authentication required.");
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!anon) throw new Error("Supabase publishable key is not configured.");
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) throw new Error("Invalid session.");
  const admin = adminClient();
  const { data: membership, error: membershipError } = await admin.from("mandal_members")
    .select("mandal_id,role,is_active").eq("user_id", authData.user.id).eq("is_active", true).maybeSingle();
  if (membershipError) throw new Error("Could not verify Mandal access.");
  if (membership) {
    return {
      admin, userClient, user: authData.user, mandalId: membership.mandal_id as string,
      role: membership.role as string, isManager: ["admin", "sub_admin"].includes(membership.role),
    };
  }
  const { data: inactive, error: inactiveError } = await admin.from("mandal_members")
    .select("id").eq("user_id", authData.user.id).limit(1).maybeSingle();
  if (inactiveError) throw new Error("Could not verify Mandal access.");
  if (inactive) throw new Error("Mandal access is inactive.");
  const { data: approval, error: approvalError } = await admin.from("registration_approval_requests")
    .select("mandal_id,status,rejection_reason").eq("user_id", authData.user.id).maybeSingle();
  if (approvalError || !approval || !(
    approval.status === "APPROVED" ||
    (approval.status === "WITHDRAWN" && approval.rejection_reason === "Account designation changed to user")
  )) throw new Error("Approved Mandal access is required.");
  return {
    admin, userClient, user: authData.user, mandalId: approval.mandal_id as string,
    role: "user", isManager: false,
  };
}
function decodeBase64(value: string) {
  const raw = atob(value);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function decryptToken(ciphertext: string) {
  const raw = Deno.env.get("GOOGLE_TOKEN_ENCRYPTION_KEY") ?? "";
  const keyBytes = decodeBase64(raw);
  if (keyBytes.length !== 32) throw new Error("Google Drive encryption key is not configured correctly.");
  const [ivPart, dataPart] = ciphertext.split(".");
  if (!ivPart || !dataPart) throw new Error("Stored Google Drive credential is invalid.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decodeBase64(ivPart) }, key, decodeBase64(dataPart));
  return new TextDecoder().decode(clear);
}
async function connection(ctx: Awaited<ReturnType<typeof context>>) {
  const { data, error } = await ctx.admin.from("mandal_google_drive_connections")
    .select("encrypted_refresh_token,drive_folder_id,connection_status")
    .eq("mandal_id", ctx.mandalId).maybeSingle();
  if (error || !data || data.connection_status !== "CONNECTED") {
    throw new Error("Google Drive is not connected. Ask an Admin to connect it in Settings.");
  }
  return data;
}
async function accessToken(ctx: Awaited<ReturnType<typeof context>>) {
  const conn = await connection(ctx);
  const refreshToken = await decryptToken(conn.encrypted_refresh_token);
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Google OAuth credentials are not configured.");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    await ctx.admin.from("mandal_google_drive_connections").update({ connection_status: "REAUTH_REQUIRED", updated_at: new Date().toISOString() }).eq("mandal_id", ctx.mandalId);
    throw new Error("Google Drive authorization expired. Reconnect the Mandal Drive account.");
  }
  return { token: tokenData.access_token as string, folderId: conn.drive_folder_id as string | null };
}
async function ensureFolder(ctx: Awaited<ReturnType<typeof context>>, token: string, folderId: string | null) {
  if (folderId) return folderId;
  const res = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Shri Sundarkand Mandal Bhajan Library", mimeType: "application/vnd.google-apps.folder" }),
  });
  const data = await res.json();
  if (!res.ok || !data.id) throw new Error("Google Drive library folder could not be created.");
  const { error } = await ctx.admin.from("mandal_google_drive_connections")
    .update({ drive_folder_id: data.id, updated_at: new Date().toISOString() }).eq("mandal_id", ctx.mandalId);
  if (error) throw new Error("Google Drive folder reference could not be saved.");
  return data.id as string;
}
async function driveDelete(token: string, fileId: string) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE", headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 404) throw new Error("Google Drive file could not be deleted.");
}

Deno.serve(async (req: Request) => {
  const headers = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return responseJson({ error: "Method not allowed." }, 405, headers);
  try {
    const ctx = await context(req);
    const body = await req.json();
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "list") {
      const { data, error } = await ctx.userClient.from("bhajan_library_items")
        .select("id,title,language,first_line,category,mime_type,file_size_bytes,is_published,sort_order,created_at")
        .eq("mandal_id", ctx.mandalId).order("sort_order").order("title");
      if (error) throw new Error("Bhajan Library could not be loaded.");
      return responseJson({ items: data ?? [] }, 200, headers);
    }

    if (action === "upload_session") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can upload Bhajans.");
      const fileName = String(body.fileName ?? "").trim().slice(0, 180);
      const mimeType = String(body.mimeType ?? "");
      const fileSize = Number(body.fileSize);
      const title = String(body.title ?? "").trim();
      if (!fileName || !title || !MIME_TYPES.has(mimeType) || !Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) {
        throw new Error("File details are invalid. Supported formats are PDF, DOC, DOCX, TXT and RTF up to 50 MB.");
      }
      const { token, folderId: existingFolder } = await accessToken(ctx);
      const folderId = await ensureFolder(ctx, token, existingFolder);
      const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": mimeType,
          "X-Upload-Content-Length": String(fileSize),
        },
        body: JSON.stringify({ name: fileName, mimeType, parents: [folderId] }),
      });
      if (!res.ok) throw new Error("Google Drive upload session could not be created.");
      const uploadUrl = res.headers.get("Location");
      if (!uploadUrl) throw new Error("Google Drive did not return an upload session URL.");
      return responseJson({ upload_url: uploadUrl, expires_in_seconds: 3600, max_file_size_bytes: MAX_FILE_SIZE }, 200, headers);
    }

    if (action === "finalize_upload") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can publish Bhajans.");
      const driveFileId = String(body.driveFileId ?? "").trim();
      const title = String(body.title ?? "").trim();
      const language = String(body.language ?? "मराठी").trim().slice(0, 40);
      const firstLine = String(body.firstLine ?? "").trim().slice(0, 500);
      const category = String(body.category ?? "").trim().slice(0, 80);
      if (!driveFileId || !title || title.length > 200) throw new Error("Bhajan title and Drive file ID are required.");
      const { token, folderId } = await accessToken(ctx);
      if (!folderId) throw new Error("Drive library folder is missing. Start a new upload.");
      const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?fields=id,name,mimeType,size,parents`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const meta = await metaRes.json();
      const size = Number(meta.size);
      if (!metaRes.ok || !meta.id || !(meta.parents ?? []).includes(folderId)
        || !MIME_TYPES.has(meta.mimeType) || !Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_SIZE) {
        await driveDelete(token, driveFileId).catch(() => undefined);
        throw new Error("Uploaded file failed Drive ownership, format, or 50 MB validation.");
      }
      const { data, error } = await ctx.userClient.from("bhajan_library_items").insert({
        mandal_id: ctx.mandalId, title, file_name: String(meta.name ?? fileName).slice(0, 200), language: language || "मराठी",
        first_line: firstLine || null, category: category || null,
        mime_type: meta.mimeType, file_size_bytes: size, drive_file_id: driveFileId,
        is_published: body.isPublished === true, uploaded_by: ctx.user.id,
      }).select("id,title,language,first_line,category,mime_type,file_size_bytes,is_published").single();
      if (error) {
        await driveDelete(token, driveFileId).catch(() => undefined);
        throw new Error("Bhajan metadata could not be saved.");
      }
      return responseJson({ item: data }, 201, headers);
    }

    if (action === "download") {
      const itemId = String(body.itemId ?? "");
      const { data: item, error } = await ctx.userClient.from("bhajan_library_items")
        .select("title,file_name,mime_type,drive_file_id").eq("id", itemId).eq("mandal_id", ctx.mandalId).maybeSingle();
      if (error || !item) throw new Error("Bhajan file is not available for this account.");
      const { token } = await accessToken(ctx);
      const fileRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.drive_file_id)}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!fileRes.ok || !fileRes.body) throw new Error("Bhajan file could not be downloaded from Drive.");
      const safeName = String(item.file_name || item.title).replace(/[\\r\\n"]/g, "").slice(0, 200) || "bhajan";
      return new Response(fileRes.body, {
        status: 200,
        headers: {
          ...headers, "Content-Type": item.mime_type,
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (action === "update") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can edit Bhajan details.");
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 200);
      if (body.language !== undefined) patch.language = String(body.language).trim().slice(0, 40);
      if (body.firstLine !== undefined) patch.first_line = String(body.firstLine).trim().slice(0, 500) || null;
      if (body.category !== undefined) patch.category = String(body.category).trim().slice(0, 80) || null;
      if (body.isPublished !== undefined) patch.is_published = body.isPublished === true;
      if (body.sortOrder !== undefined) patch.sort_order = Number(body.sortOrder);
      const { data, error } = await ctx.userClient.from("bhajan_library_items").update(patch)
        .eq("id", String(body.itemId ?? "")).eq("mandal_id", ctx.mandalId)
        .select("id,title,language,first_line,category,is_published,sort_order").single();
      if (error) throw new Error("Bhajan details could not be updated.");
      return responseJson({ item: data }, 200, headers);
    }

    if (action === "delete") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can delete Bhajans.");
      const itemId = String(body.itemId ?? "");
      const { data: item, error } = await ctx.userClient.from("bhajan_library_items")
        .select("drive_file_id").eq("id", itemId).eq("mandal_id", ctx.mandalId).maybeSingle();
      if (error || !item) throw new Error("Bhajan record was not found.");
      const { token } = await accessToken(ctx);
      await driveDelete(token, item.drive_file_id);
      const { error: deleteError } = await ctx.userClient.from("bhajan_library_items")
        .delete().eq("id", itemId).eq("mandal_id", ctx.mandalId);
      if (deleteError) throw new Error("Drive file deleted but its library record could not be removed. Contact support.");
      return responseJson({ success: true }, 200, headers);
    }

    return responseJson({ error: "Unsupported action." }, 400, headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = /Authentication required|Invalid session/.test(message) ? 401
      : /Only Admin or Co-Admin/.test(message) ? 403 : 400;
    return responseJson({ error: message }, status, headers);
  }
});
