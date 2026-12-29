import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  DownloadCloud,
  FileText,
  Info,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { SundarkandReader } from '../components/bhajan/SundarkandReader';
import { bhajanCollectionService } from '../services/bhajanCollectionService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  filterBhajanDocuments,
  formatBhajanFileSize,
  validateBhajanFile,
  type BhajanCategory,
  type BhajanDocument,
  type BhajanLanguage,
} from '../utils/bhajan';

const LANGUAGES: BhajanLanguage[] = ['मराठी', 'हिंदी', 'संस्कृत', 'इतर'];
const CATEGORIES: BhajanCategory[] = [
  'भजन',
  'आरती',
  'स्तोत्र',
  'चालिसा',
  'कविता / अभंग',
  'सुंदरकांड संदर्भ',
];

const BhajanCollection: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [documents, setDocuments] = useState<BhajanDocument[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reader modal for Unicode text
  const [activeDoc, setActiveDoc] = useState<BhajanDocument | null>(null);

  // Upload modal (Admin / Co-Admin only)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [firstLine, setFirstLine] = useState('');
  const [language, setLanguage] = useState<BhajanLanguage>('मराठी');
  const [category, setCategory] = useState<BhajanCategory>('भजन');
  const [unicodeText, setUnicodeText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ctx, list] = await Promise.all([
        getActiveMandalContext().catch(() => null),
        bhajanCollectionService.listDocuments(),
      ]);
      setCanManage(ctx ? getRolePermissions(ctx.role).canManageBhajans : false);
      setDocuments(list.items);
      setBackendConnected(list.backendConnected);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredDocs = useMemo(
    () =>
      filterBhajanDocuments(documents, {
        query: debouncedQuery,
        language: languageFilter,
        category: categoryFilter,
      }),
    [documents, debouncedQuery, languageFilter, categoryFilter]
  );

  const resetUploadForm = () => {
    setTitle('');
    setFirstLine('');
    setLanguage('मराठी');
    setCategory('भजन');
    setUnicodeText('');
    setSelectedFile(null);
    setUploadError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setUploadError('');
    if (!selectedFile) {
      setUploadError('कृपया PDF, DOC किंवा DOCX फाइल निवडा.');
      return;
    }
    const validation = validateBhajanFile(selectedFile);
    if (!validation.valid) {
      setUploadError(validation.error ?? 'अवैध फाइल निवडली आहे.');
      return;
    }

    setUploading(true);
    try {
      const created = await bhajanCollectionService.uploadDocument({
        title,
        firstLine,
        language,
        category,
        unicodeText,
        file: selectedFile,
      });
      setNotice({
        type: 'ok',
        text: `"${created.title}" भजन संग्रह यादीत (Frontend Preview) जोडले गेले.`,
      });
      resetUploadForm();
      setUploadOpen(false);
      await loadAll();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'दस्तऐवज जोडता आला नाही.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: BhajanDocument) => {
    if (!canManage) return;
    setNotice(null);
    try {
      await bhajanCollectionService.deleteDocument(doc.id);
      setNotice({ type: 'ok', text: `"${doc.title}" भजन संग्रहातून काढले.` });
      if (activeDoc?.id === doc.id) setActiveDoc(null);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'दस्तऐवज काढता आला नाही.',
      });
    }
  };

  const handleToggleOffline = async (doc: BhajanDocument) => {
    const next = !doc.offlineAvailable;
    await bhajanCollectionService.toggleOfflineCache(doc.id, next);
    await loadAll();
    setNotice({
      type: 'ok',
      text: next
        ? `"${doc.title}" ऑफलाइन वाचनासाठी चिन्हांकित केले.`
        : `"${doc.title}" ऑफलाइन यादीतून काढले.`,
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <h2 className="page-title text-maroon flex items-center gap-2">
            <BookOpen className="h-5 w-5 sm:h-6 sm:w-6 text-forest shrink-0" />
            <span>भजन संग्रह</span>
          </h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">
            सुंदरकांड वाचक, भजन-आरती संग्रह, पहिली ओळ/भाषा/वर्गानुसार शोध व ऑफलाइन वाचन सुविधा.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              resetUploadForm();
              setUploadOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] shadow-sm hover:bg-[#5c1618] transition"
          >
            <Plus className="h-4 w-4" />
            <span>नवीन भजन / फाइल जोडा</span>
          </button>
        )}
      </div>

      {/* Prominent Sundarkand Reader section INSIDE Bhajan Collection (NOT a 9th tab) */}
      <SundarkandReader canManageSource={canManage} />

      {/* Bhajan Documents Library */}
      <section aria-labelledby="bhajan-library-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="bhajan-library-heading" className="section-title text-maroon flex items-center gap-2">
            <FileText className="h-5 w-5 text-forest shrink-0" />
            <span>भजन, आरती व स्तोत्र दस्तऐवज</span>
          </h3>
          <span className="text-xs font-medium text-stone-500 tabular-nums">
            एकूण: {filteredDocs.length}
          </span>
        </div>

        {!backendConnected && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Frontend Preview:</strong> 50 MB पर्यंतच्या PDF/Word फाइल्सची सुरक्षित साठवणूक व सर्व्हर-साइड Unicode मजकूर निष्कर्षणासाठी backend स्टोरेज API जोडणी प्रलंबित आहे.
            </p>
          </div>
        )}

        {notice && (
          <div
            role={notice.type === 'err' ? 'alert' : 'status'}
            className={`rounded-lg border px-3.5 py-2.5 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="शीर्षक, पहिली ओळ किंवा शब्दानुसार शोधा…"
              aria-label="भजन संग्रह शोधा"
              className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-maroon focus:outline-none"
            />
          </div>
          <select
            aria-label="भाषा निवडा"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">सर्व भाषा</option>
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <select
            aria-label="वर्ग निवडा"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="sm:col-span-3 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">सर्व वर्ग</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Document Cards */}
        {loading ? (
          <div role="status" aria-label="भजन संग्रह लोड होत आहे" className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} aria-hidden="true" className="space-y-3 rounded-xl border border-gold-light/70 bg-white p-4">
                <div className="h-5 w-2/3 animate-pulse rounded bg-stone-200" />
                <div className="h-4 w-full animate-pulse rounded bg-stone-100" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-stone-100" />
                <div className="mt-4 h-8 w-24 animate-pulse rounded-lg bg-amber-100" />
              </div>
            ))}
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-10 text-center space-y-1.5">
            <FileText className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
            <p className="text-sm font-medium text-stone-700">
              {documents.length === 0
                ? 'सध्या भजन संग्रहात कोणताही दस्तऐवज अपलोड केलेला नाही.'
                : 'या शोधाशी जुळणारे कोणतेही भजन आढळले नाही.'}
            </p>
            <p className="text-xs text-stone-500">
              {canManage
                ? 'वरील "नवीन भजन / फाइल जोडा" बटणावर क्लिक करून PDF/Word दस्तऐवज (कमाल 50 MB) तपासा.'
                : 'मंडळ प्रशासकांनी दस्तऐवज जोडल्यानंतर येथे वाचण्यासाठी व ऑफलाइन जतन करण्यासाठी उपलब्ध होतील.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {filteredDocs.map((doc) => (
              <article
                key={doc.id}
                className="flex flex-col justify-between rounded-xl border border-gold-light/80 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-maroon break-words">{doc.title}</h4>
                    <span className="shrink-0 rounded-md border border-stone-200 bg-cream px-2 py-0.5 text-[11px] font-semibold text-maroon">
                      {doc.fileType}
                    </span>
                  </div>
                  <p className="text-sm text-[#6B4E3B] line-clamp-2">&ldquo;{doc.firstLine}&rdquo;</p>
                  <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                    <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-900">
                      {doc.language}
                    </span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-stone-700">
                      {doc.category}
                    </span>
                    <span className="rounded bg-stone-50 px-2 py-0.5 text-stone-500 tabular-nums">
                      {formatBhajanFileSize(doc.fileSizeBytes)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveDoc(doc)}
                    className="inline-flex items-center gap-1 rounded-lg bg-maroon px-3 py-1.5 text-xs font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>वाचा</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleOffline(doc)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      doc.offlineAvailable
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <DownloadCloud className="h-3.5 w-3.5" />
                    <span>{doc.offlineAvailable ? 'ऑफलाइन सज्ज' : 'ऑफलाइन'}</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc)}
                      aria-label={`${doc.title} हटवा`}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>हटवा</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Unicode Reader Modal */}
      <Modal
        isOpen={Boolean(activeDoc)}
        onClose={() => setActiveDoc(null)}
        title={activeDoc?.title ?? 'भजन वाचन'}
        maxWidthClass="max-w-3xl"
      >
        {activeDoc && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs text-stone-600">
              <span className="rounded bg-cream border border-gold-light px-2 py-0.5 font-medium text-maroon">
                {activeDoc.language}
              </span>
              <span className="rounded bg-stone-100 px-2 py-0.5">{activeDoc.category}</span>
              <span className="rounded bg-stone-100 px-2 py-0.5 tabular-nums">
                {activeDoc.fileName} ({formatBhajanFileSize(activeDoc.fileSizeBytes)})
              </span>
            </div>
            {activeDoc.unicodeText ? (
              <div className="rounded-xl border border-gold-light/70 bg-[#FFFCF5] p-4 whitespace-pre-line text-base leading-relaxed text-[#3B2111]">
                {activeDoc.unicodeText}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-600">
                या दस्तऐवजाची पहिली ओळ: <strong>&ldquo;{activeDoc.firstLine}&rdquo;</strong>
                <p className="mt-2 text-xs text-stone-500">
                  पूर्ण फाइल वाचन व स्वयंचलित Unicode मजकूर निष्कर्षणासाठी backend फाइल सेवा प्रलंबित आहे.
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Admin / Co-Admin Upload Modal */}
      {canManage && (
        <Modal
          isOpen={uploadOpen}
          onClose={() => !uploading && setUploadOpen(false)}
          title="नवीन भजन / दस्तऐवज जोडा (PDF / Word ≤ 50 MB)"
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-4">
            {uploadError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:text-sm text-red-700">
                {uploadError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  भजन / दस्तऐवजाचे शीर्षक *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="उदा. श्री हनुमान चालीसा"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  पहिली ओळ (शोधासाठी) *
                </label>
                <input
                  type="text"
                  required
                  value={firstLine}
                  onChange={(e) => setFirstLine(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="उदा. श्रीगुरु चरन सरोज रज..."
                />
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">भाषा</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as BhajanLanguage)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">वर्ग</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BhajanCategory)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  फाइल निवडा (PDF, DOC किंवा DOCX · कमाल 50 MB) *
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) {
                      setSelectedFile(null);
                      return;
                    }
                    const res = validateBhajanFile(file);
                    if (!res.valid) {
                      setUploadError(res.error ?? 'अवैध फाइल.');
                      setSelectedFile(null);
                      e.currentTarget.value = '';
                      return;
                    }
                    setUploadError('');
                    setSelectedFile(file);
                  }}
                  className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                />
                {selectedFile && (
                  <p className="mt-1 text-xs text-emerald-700 tabular-nums">
                    निवडलेली फाइल: {selectedFile.name} ({formatBhajanFileSize(selectedFile.size)})
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  Unicode मजकूर (वाचन व शोधासाठी — ऐच्छिक)
                </label>
                <textarea
                  rows={4}
                  value={unicodeText}
                  onChange={(e) => setUnicodeText(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  placeholder="मंजूर मराठी/हिंदी/संस्कृत Unicode मजकूर येथे पेस्ट करा…"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                <span>{uploading ? 'जोडत आहे…' : 'संग्रहात जोडा'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default BhajanCollection;
