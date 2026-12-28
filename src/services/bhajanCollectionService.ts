import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import { validateBhajanFile, type BhajanDocument, type BhajanCategory, type BhajanLanguage } from '../utils/bhajan';

export interface BhajanUploadInput {
  title: string;
  firstLine: string;
  language: BhajanLanguage;
  category: BhajanCategory;
  file: File;
}
type LibraryRow = {
  id: string; title: string; language: string; first_line: string | null;
  category: string | null; mime_type: string; file_size_bytes: number;
  file_name: string | null; is_published: boolean; created_at: string;
};
function client() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase;
}
function toDocument(row: LibraryRow): BhajanDocument {
  const fileName = row.file_name || row.title;
  const fileType = row.mime_type === 'application/pdf' ? 'PDF'
    : row.mime_type === 'application/msword' ? 'DOC' : 'DOCX';
  return {
    id: row.id, title: row.title, firstLine: row.first_line ?? '',
    language: row.language as BhajanLanguage,
    category: (row.category || 'भजन') as BhajanCategory,
    fileType, fileName, fileSizeBytes: Number(row.file_size_bytes),
    uploadedAt: row.created_at,
  };
}
function mimeFor(file: File, fileType: 'PDF' | 'DOC' | 'DOCX') {
  if (file.type) return file.type;
  return fileType === 'PDF' ? 'application/pdf'
    : fileType === 'DOC' ? 'application/msword'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
}
async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().functions.invoke('bhajan-library', { body });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}
export const bhajanCollectionService = {
  async listDocuments(): Promise<{ items: BhajanDocument[]; backendConnected: boolean }> {
    const { mandalId } = await getActiveMandalContext();
    const { data, error } = await client().from('bhajan_library_items')
      .select('id,title,language,first_line,category,mime_type,file_size_bytes,file_name,is_published,created_at')
      .eq('mandal_id', mandalId).order('sort_order').order('title');
    if (error) throw error;
    return { items: ((data ?? []) as LibraryRow[]).map(toDocument), backendConnected: true };
  },
  async uploadDocument(input: BhajanUploadInput): Promise<BhajanDocument> {
    const { role } = await getActiveMandalContext();
    if (role !== 'admin' && role !== 'sub_admin') throw new Error('फक्त Admin / Co-Admin दस्तऐवज अपलोड करू शकतात.');
    const validation = validateBhajanFile(input.file);
    if (!validation.valid || !validation.fileType) throw new Error(validation.error || 'अवैध फाइल.');
    const mimeType = mimeFor(input.file, validation.fileType);
    const session = await invoke<{
      upload_session_id: string; bucket: string; storage_path: string; upload_token: string;
    }>({
      action: 'upload_session', fileName: input.file.name, mimeType,
      fileSize: input.file.size, title: input.title.trim(),
    });
    const { error: uploadError } = await client().storage.from(session.bucket)
      .uploadToSignedUrl(session.storage_path, session.upload_token, input.file, { contentType: mimeType });
    if (uploadError) throw uploadError;
    const result = await invoke<{ item: LibraryRow }>({
      action: 'finalize_upload', uploadSessionId: session.upload_session_id,
      title: input.title.trim(), firstLine: input.firstLine.trim(),
      language: input.language, category: input.category, isPublished: true,
    });
    return toDocument(result.item);
  },
  async getViewUrl(id: string): Promise<{ url: string; mimeType: string; fileName: string }> {
    const result = await invoke<{ view_url: string; mime_type: string; file_name: string }>({
      action: 'view', itemId: id,
    });
    if (!result.view_url) throw new Error('वाचन लिंक मिळाली नाही.');
    return { url: result.view_url, mimeType: result.mime_type, fileName: result.file_name };
  },
  async getDownloadUrl(id: string): Promise<string> {
    const result = await invoke<{ download_url: string }>({ action: 'download', itemId: id });
    if (!result.download_url) throw new Error('डाउनलोड लिंक मिळाली नाही.');
    return result.download_url;
  },
  async deleteDocument(id: string): Promise<void> {
    await invoke<{ success: boolean }>({ action: 'delete', itemId: id });
  },
};
