import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { canDownloadBhajan } from "./authorization.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "bhajan-library";
const MAX_FILE_SIZE = 52_428_800;
const MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "application/rtf",
]);

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function cors(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  const allow = new Set([
    "capacitor://localhost",
    "https://localhost",
    "http://localhost",
    ...(Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((v) => {
      try { return new URL(v.trim()).origin; } catch { return ""; }
    }).filter(Boolean),
  ]);
  const allowed = allow.has(origin);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (allowed) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function adminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server configuration is incomplete.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function getContext(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) throw new Error("Authentication required.");

  const url = Deno.env.get("SUPABASE_URL");
  const publishable = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !publishable) throw new Error("Supabase public configuration is incomplete.");

  const userClient = createClient(url, publishable, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) throw new Error("Invalid session.");

  const admin = adminClient();
  const { data: membership, error: membershipError } = await admin.from("mandal_members")
    .select("mandal_id,role,is_active")
    .eq("user_id", authData.user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (membershipError) throw new Error("Could not verify Mandal access.");

  if (membership) {
    return {
      admin, userClient, user: authData.user,
      mandalId: membership.mandal_id as string,
      role: membership.role as string,
      isManager: ["admin", "sub_admin"].includes(membership.role),
    };
  }

  const { data: inactive, error: inactiveError } = await admin.from("mandal_members")
    .select("id").eq("user_id", authData.user.id).limit(1).maybeSingle();
  if (inactiveError) throw new Error("Could not verify Mandal access.");
  if (inactive) throw new Error("Mandal access is inactive.");

  const { data: approval, error: approvalError } = await admin.from("registration_approval_requests")
    .select("mandal_id,status,rejection_reason")
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (approvalError || !approval || !(
    approval.status === "APPROVED" ||
    (approval.status === "WITHDRAWN" && approval.rejection_reason === "Account designation changed to user")
  )) throw new Error("Approved Mandal access is required.");

  return {
    admin, userClient, user: authData.user,
    mandalId: approval.mandal_id as string,
    role: "user",
    isManager: false,
  };
}

function fileNameMatchesMime(fileName: string, mimeType: string) {
  const extension = fileName.toLowerCase().split(".").pop() ?? "";
  const expected: Record<string, string> = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    rtf: "application/rtf",
  };
  return expected[extension] === mimeType;
}

function safeFileName(value: unknown) {
  const name = String(value ?? "").trim().replace(/[\\/\\r\\n\0]/g, "_").slice(0, 180);
  if (!name || name === "." || name === "..") throw new Error("A valid file name is required.");
  return name;
}

function projectResumableEndpoint() {
  const url = Deno.env.get("SUPABASE_URL");
  if (!url) throw new Error("Supabase server configuration is incomplete.");
  const parsed = new URL(url);
  const projectRef = parsed.hostname.split(".")[0];
  return `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
}

Deno.serve(async (req: Request) => {
  const headers = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);

  try {
    const ctx = await getContext(req);
    const body = await req.json();
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "list") {
      const { data, error } = await ctx.userClient.from("bhajan_library_items")
        .select("id,title,language,first_line,category,mime_type,file_size_bytes,file_name,unicode_text,is_published,sort_order,created_at")
        .eq("mandal_id", ctx.mandalId)
        .order("sort_order").order("title");
      if (error) throw new Error("Bhajan Library could not be loaded.");
      return json({ items: data ?? [] }, 200, headers);
    }

    if (action === "upload_session") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can upload Bhajans.");
      const fileName = safeFileName(body.fileName);
      const mimeType = String(body.mimeType ?? "");
      const fileSize = Number(body.fileSize);
      const title = String(body.title ?? "").trim();
      if (!title || title.length > 200 || !MIME_TYPES.has(mimeType) ||
          !fileNameMatchesMime(fileName, mimeType) ||
          !Number.isSafeInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_SIZE) {
        throw new Error("File details are invalid. Supported formats are PDF, DOC, DOCX, TXT and RTF up to 50 MB.");
      }

      const sessionId = crypto.randomUUID();
      const storagePath = `${ctx.mandalId}/${sessionId}/${fileName}`;
      const expiresAt = new Date(Date.now() + 110 * 60 * 1000).toISOString();
      const { data: signed, error: signedError } = await ctx.admin.storage
        .from(BUCKET).createSignedUploadUrl(storagePath);
      if (signedError || !signed?.token) throw new Error("A secure upload URL could not be created.");

      const { error: sessionError } = await ctx.admin.from("bhajan_library_upload_sessions").insert({
        id: sessionId,
        mandal_id: ctx.mandalId,
        user_id: ctx.user.id,
        storage_path: storagePath,
        file_name: fileName,
        mime_type: mimeType,
        expected_size_bytes: fileSize,
        expires_at: expiresAt,
      });
      if (sessionError) {
        await ctx.admin.storage.from(BUCKET).remove([storagePath]).catch(() => undefined);
        throw new Error("Upload session could not be recorded.");
      }

      return json({
        upload_session_id: sessionId,
        bucket: BUCKET,
        storage_path: storagePath,
        upload_token: signed.token,
        resumable_endpoint: projectResumableEndpoint(),
        upload_signature_header: "x-signature",
        chunk_size_bytes: 6 * 1024 * 1024,
        expires_at: expiresAt,
        max_file_size_bytes: MAX_FILE_SIZE,
      }, 200, headers);
    }

    if (action === "finalize_upload") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can publish Bhajans.");
      const sessionId = String(body.uploadSessionId ?? "");
      const title = String(body.title ?? "").trim();
      const language = String(body.language ?? "मराठी").trim().slice(0, 40);
      const firstLine = String(body.firstLine ?? "").trim().slice(0, 500);
      const category = String(body.category ?? "").trim().slice(0, 80);
      const unicodeText = String(body.unicodeText ?? "").trim();
      const allowedLanguages = new Set(["मराठी", "हिंदी", "संस्कृत", "इतर"]);
      const allowedCategories = new Set(["भजन", "आरती", "स्तोत्र", "चालिसा", "कविता / अभंग", "सुंदरकांड संदर्भ"]);
      if (!sessionId || !title || title.length > 200 || !firstLine || firstLine.length > 500) {
        throw new Error("Upload session, Bhajan title and first line are required.");
      }
      if (!allowedLanguages.has(language) || !allowedCategories.has(category)) {
        throw new Error("Bhajan language or category is invalid.");
      }
      if (unicodeText.length > 100000) throw new Error("Unicode text must be 100,000 characters or less.");

      const { data: session, error: sessionError } = await ctx.admin.from("bhajan_library_upload_sessions")
        .select("id,storage_path,file_name,mime_type,expected_size_bytes,expires_at,consumed_at")
        .eq("id", sessionId).eq("mandal_id", ctx.mandalId).eq("user_id", ctx.user.id)
        .maybeSingle();
      if (sessionError || !session || session.consumed_at || new Date(session.expires_at).getTime() <= Date.now()) {
        throw new Error("Upload session is invalid, expired, or already used.");
      }

      const folder = session.storage_path.slice(0, session.storage_path.lastIndexOf("/"));
      const { data: files, error: listError } = await ctx.admin.storage.from(BUCKET).list(folder, {
        limit: 10,
        search: session.file_name,
      });
      if (listError) throw new Error("Uploaded file could not be verified in private storage.");
      const uploaded = (files ?? []).find((file) => file.name === session.file_name);
      const actualSize = Number(uploaded?.metadata?.size);
      const actualMime = String(uploaded?.metadata?.mimetype ?? uploaded?.metadata?.contentType ?? "");
      if (!uploaded || !Number.isSafeInteger(actualSize) || actualSize !== Number(session.expected_size_bytes) ||
          actualSize < 1 || actualSize > MAX_FILE_SIZE || actualMime !== session.mime_type) {
        throw new Error("Uploaded file failed size, MIME type, or storage verification.");
      }

      const { data: item, error: insertError } = await ctx.userClient.from("bhajan_library_items").insert({
        mandal_id: ctx.mandalId,
        title,
        file_name: session.file_name,
        language: language || "मराठी",
        first_line: firstLine,
        category,
        mime_type: session.mime_type,
        file_size_bytes: actualSize,
        storage_path: session.storage_path,
        unicode_text: unicodeText || null,
        is_published: body.isPublished === true,
        uploaded_by: ctx.user.id,
      }).select("id,title,language,first_line,category,mime_type,file_size_bytes,file_name,unicode_text,is_published,sort_order,created_at").single();
      if (insertError) throw new Error("Bhajan metadata could not be saved.");

      const { error: consumeError } = await ctx.admin.from("bhajan_library_upload_sessions")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", session.id).is("consumed_at", null);
      if (consumeError) {
        await ctx.userClient.from("bhajan_library_items").delete().eq("id", item.id).eq("mandal_id", ctx.mandalId);
        throw new Error("Upload session could not be finalized. Please retry.");
      }
      return json({ item }, 201, headers);
    }

    if (action === "view") {
      const itemId = String(body.itemId ?? "");
      const { data: item, error } = await ctx.userClient.from("bhajan_library_items")
        .select("title,file_name,storage_path,mime_type,is_published")
        .eq("id", itemId).eq("mandal_id", ctx.mandalId).maybeSingle();
      if (error || !item || (!ctx.isManager && item.is_published !== true)) {
        throw new Error("Bhajan file is not available for in-app viewing on this account.");
      }
      const { data: signed, error: signedError } = await ctx.admin.storage.from(BUCKET)
        .createSignedUrl(item.storage_path, 300);
      if (signedError || !signed?.signedUrl) throw new Error("A secure viewing link could not be created.");
      return json({
        view_url: signed.signedUrl,
        mime_type: item.mime_type,
        file_name: item.file_name || item.title,
        expires_in: 300,
      }, 200, headers);
    }

    if (action === "download") {
      // Members and regular Users may read the published library in-app, but
      // document downloads are restricted to Admin and Co-Admin accounts.
      if (!canDownloadBhajan(ctx.role)) throw new Error("Only Admin or Co-Admin can download Bhajan files.");
      const itemId = String(body.itemId ?? "");
      const { data: item, error } = await ctx.userClient.from("bhajan_library_items")
        .select("title,file_name,storage_path")
        .eq("id", itemId).eq("mandal_id", ctx.mandalId).maybeSingle();
      if (error || !item) throw new Error("Bhajan file is not available for this account.");

      const safeName = String(item.file_name || item.title).replace(/[\\r\\n\"]/g, "").slice(0, 200) || "bhajan";
      const { data: signed, error: signedError } = await ctx.admin.storage.from(BUCKET)
        .createSignedUrl(item.storage_path, 300, { download: safeName });
      if (signedError || !signed?.signedUrl) throw new Error("A secure download link could not be created.");
      return json({ download_url: signed.signedUrl, expires_in_seconds: 300, file_name: safeName }, 200, headers);
    }

    if (action === "update") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can edit Bhajan details.");
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      const allowedLanguages = new Set(["मराठी", "हिंदी", "संस्कृत", "इतर"]);
      const allowedCategories = new Set(["भजन", "आरती", "स्तोत्र", "चालिसा", "कविता / अभंग", "सुंदरकांड संदर्भ"]);
      if (body.title !== undefined) {
        const title = String(body.title).trim();
        if (!title || title.length > 200) throw new Error("Bhajan title is invalid.");
        patch.title = title;
      }
      if (body.language !== undefined) {
        const language = String(body.language).trim();
        if (!allowedLanguages.has(language)) throw new Error("Bhajan language is invalid.");
        patch.language = language;
      }
      if (body.firstLine !== undefined) {
        const firstLine = String(body.firstLine).trim();
        if (!firstLine || firstLine.length > 500) throw new Error("Bhajan first line is invalid.");
        patch.first_line = firstLine;
      }
      if (body.category !== undefined) {
        const category = String(body.category).trim();
        if (!allowedCategories.has(category)) throw new Error("Bhajan category is invalid.");
        patch.category = category;
      }
      if (body.unicodeText !== undefined) {
        const unicodeText = String(body.unicodeText ?? "").trim();
        if (unicodeText.length > 100000) throw new Error("Unicode text must be 100,000 characters or less.");
        patch.unicode_text = unicodeText || null;
      }
      if (body.isPublished !== undefined) patch.is_published = body.isPublished === true;
      if (body.sortOrder !== undefined) {
        const order = Number(body.sortOrder);
        if (!Number.isInteger(order) || order < 0 || order > 100000) throw new Error("Sort order is invalid.");
        patch.sort_order = order;
      }
      const { data, error } = await ctx.userClient.from("bhajan_library_items").update(patch)
        .eq("id", String(body.itemId ?? "")).eq("mandal_id", ctx.mandalId)
        .select("id,title,language,first_line,category,mime_type,file_size_bytes,file_name,unicode_text,is_published,sort_order,created_at").single();
      if (error) throw new Error("Bhajan details could not be updated.");
      return json({ item: data }, 200, headers);
    }

    if (action === "delete") {
      if (!ctx.isManager) throw new Error("Only Admin or Co-Admin can delete Bhajans.");
      const itemId = String(body.itemId ?? "");
      const { data: item, error } = await ctx.userClient.from("bhajan_library_items")
        .select("storage_path").eq("id", itemId).eq("mandal_id", ctx.mandalId).maybeSingle();
      if (error || !item) throw new Error("Bhajan record was not found.");

      const { error: removeError } = await ctx.admin.storage.from(BUCKET).remove([item.storage_path]);
      if (removeError) throw new Error("Bhajan file could not be removed from private storage.");
      const { error: deleteError } = await ctx.userClient.from("bhajan_library_items")
        .delete().eq("id", itemId).eq("mandal_id", ctx.mandalId);
      if (deleteError) throw new Error("File removed but its library record could not be deleted. Contact support.");
      return json({ success: true }, 200, headers);
    }

    return json({ error: "Unsupported action." }, 400, headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = /Authentication required|Invalid session/.test(message) ? 401
      : /Only Admin or Co-Admin/.test(message) ? 403
      : /not available for this account|Approved Mandal access/.test(message) ? 403 : 400;
    return json({ error: message }, status, headers);
  }
});
