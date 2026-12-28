import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { SundarkandReader } from '../components/bhajan/SundarkandReader';
import { bhajanCollectionService } from '../services/bhajanCollectionService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { useLanguage } from '../contexts/LanguageContext';
import { filterBhajanDocuments, formatBhajanFileSize, validateBhajanFile, type BhajanDocument, type BhajanCategory, type BhajanLanguage } from '../utils/bhajan';

const LANGUAGES: BhajanLanguage[] = ['मराठी', 'हिंदी', 'संस्कृत', 'इतर'];
const CATEGORIES: BhajanCategory[] = ['भजन', 'आरती', 'स्तोत्र', 'चालिसा', 'कविता / अभंग', 'सुंदरकांड संदर्भ'];

const BhajanCollection: React.FC = () => {
  const { t } = useLanguage();
  const [canManage, setCanManage] = useState(false);
  const [documents, setDocuments] = useState<BhajanDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeDoc, setActiveDoc] = useState<BhajanDocument | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [firstLine, setFirstLine] = useState('');
  const [language, setLanguage] = useState<BhajanLanguage>('मराठी');
  const [category, setCategory] = useState<BhajanCategory>('भजन');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ctx, list] = await Promise.all([getActiveMandalContext(), bhajanCollectionService.listDocuments()]);
      setCanManage(ctx.role === 'admin' || ctx.role === 'sub_admin');
      setDocuments(list.items);
    } catch (error) {
      setNotice({ type: 'err', text: error instanceof Error ? error.message : 'भजन संग्रह लोड करता आला नाही.' });
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadAll(); }, []);

  const filteredDocs = useMemo(() => filterBhajanDocuments(documents, {
    query, language: languageFilter, category: categoryFilter,
  }), [documents, query, languageFilter, categoryFilter]);

  const resetForm = () => {
    setTitle(''); setFirstLine(''); setLanguage('मराठी'); setCategory('भजन');
    setSelectedFile(null); setUploadError('');
  };

  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || !selectedFile) return;
    const valid = validateBhajanFile(selectedFile);
    if (!valid.valid) { setUploadError(valid.error || 'अवैध फाइल.'); return; }
    setUploading(true); setUploadError('');
    try {
      await bhajanCollectionService.uploadDocument({ title, firstLine, language, category, file: selectedFile });
      setNotice({ type: 'ok', text: 'भजन दस्तऐवज सुरक्षितपणे अपलोड व प्रकाशित केला.' });
      resetForm(); setUploadOpen(false); await loadAll();
    } catch (error) { setUploadError(error instanceof Error ? error.message : 'अपलोड अयशस्वी.'); }
    finally { setUploading(false); }
  };

  const download = async (doc: BhajanDocument) => {
    if (!canManage) return;
    // Open the tab during the user gesture so browsers do not block it after the async URL request.
    const downloadTab = window.open('about:blank', '_blank');
    if (downloadTab) downloadTab.opener = null;
    try {
      const url = await bhajanCollectionService.getDownloadUrl(doc.id);
      if (downloadTab) downloadTab.location.replace(url);
      else window.location.assign(url);
    } catch (error) {
      downloadTab?.close();
      setNotice({ type: 'err', text: error instanceof Error ? error.message : 'डाउनलोड लिंक मिळाली नाही.' });
    }
  };

  const remove = async (doc: BhajanDocument) => {
    if (!canManage || !window.confirm(t('हा दस्तऐवज कायमचा हटवायचा आहे का?'))) return;
    try {
      await bhajanCollectionService.deleteDocument(doc.id);
      setNotice({ type: 'ok', text: 'दस्तऐवज हटवला.' });
      if (activeDoc?.id === doc.id) setActiveDoc(null);
      await loadAll();
    } catch (error) { setNotice({ type: 'err', text: error instanceof Error ? error.message : 'दस्तऐवज हटवता आला नाही.' }); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div><h2 className="page-title flex items-center gap-2 text-maroon"><BookOpen className="h-6 w-6 text-forest" />भजन संग्रह</h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">भजन, आरती, स्तोत्र आणि सुंदरकांड वाचनासाठी मंडळाचा डिजिटल संग्रह.</p></div>
        {canManage && <button type="button" onClick={() => { resetForm(); setUploadOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-white"><Plus className="h-4 w-4" />नवीन भजन / फाइल जोडा</button>}
      </header>

      <SundarkandReader canManageSource={canManage} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="section-title flex items-center gap-2 text-maroon"><FileText className="h-5 w-5 text-forest" />भजन, आरती व स्तोत्र दस्तऐवज</h3><span className="text-xs text-stone-500">एकूण: {filteredDocs.length}</span></div>
        {notice && <p role={notice.type === 'err' ? 'alert' : 'status'} className={notice.type === 'err' ? 'rounded-lg bg-red-50 p-3 text-sm text-red-700' : 'rounded-lg bg-green-50 p-3 text-sm text-green-800'}>{notice.text}</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-6"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="शीर्षक, पहिली ओळ किंवा शब्द शोधा…" className="w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-sm" /></div>
          <select value={languageFilter} onChange={(e) => setLanguageFilter(e.target.value)} aria-label="भाषा निवडा" className="rounded-lg border bg-white px-3 py-2 text-sm sm:col-span-3"><option value="ALL">सर्व भाषा</option>{LANGUAGES.map((item) => <option key={item} value={item}>{t(item)}</option>)}</select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="वर्ग निवडा" className="rounded-lg border bg-white px-3 py-2 text-sm sm:col-span-3"><option value="ALL">सर्व वर्ग</option>{CATEGORIES.map((item) => <option key={item} value={item}>{t(item)}</option>)}</select>
        </div>
        {loading ? <p className="py-6 text-center text-sm text-stone-500">भजन संग्रह लोड होत आहे…</p>
          : filteredDocs.length === 0 ? <div className="rounded-xl border border-dashed border-gold-light bg-white p-8 text-center text-sm text-stone-600">सध्या प्रकाशित दस्तऐवज उपलब्ध नाहीत.</div>
          : <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">{filteredDocs.map((doc) => <article key={doc.id} className="flex flex-col justify-between space-y-3 rounded-xl border border-gold-light bg-white p-4 shadow-sm">
            <div><div className="flex items-start justify-between gap-2"><h4 className="font-bold text-maroon"><span data-no-translate>{doc.title}</span></h4><span className="rounded bg-cream px-2 py-1 text-xs">{doc.fileType}</span></div>
              <p className="mt-2 line-clamp-2 text-sm text-[#6B4E3B]">“<span data-no-translate>{doc.firstLine}</span>”</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="rounded bg-amber-50 px-2 py-1">{t(doc.language)}</span><span className="rounded bg-stone-100 px-2 py-1">{t(doc.category)}</span><span className="rounded bg-stone-50 px-2 py-1">{formatBhajanFileSize(doc.fileSizeBytes)}</span></div></div>
            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <button type="button" onClick={() => setActiveDoc(doc)} className="inline-flex items-center gap-1 rounded-lg bg-maroon px-3 py-2 text-xs text-white"><BookOpen className="h-4 w-4" />माहिती</button>
              {canManage && <button type="button" onClick={() => void download(doc)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs"><Download className="h-4 w-4" />डाउनलोड</button>}
              {canManage && <button type="button" onClick={() => void remove(doc)} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs text-red-700"><Trash2 className="h-4 w-4" />हटवा</button>}
            </div>
          </article>)}</div>}
      </section>

      <Modal isOpen={Boolean(activeDoc)} onClose={() => setActiveDoc(null)} title={activeDoc?.title ?? t('भजन माहिती')} titleNoTranslate={Boolean(activeDoc)}>
        {activeDoc && <div className="space-y-3"><p className="text-sm text-stone-600">{t(activeDoc.language)} · {t(activeDoc.category)} · <span data-no-translate>{activeDoc.fileName}</span></p><p className="whitespace-pre-line rounded-lg bg-cream p-4 text-sm leading-7">पहिली ओळ: <span data-no-translate>{activeDoc.firstLine}</span>{!activeDoc.firstLine && 'माहिती उपलब्ध नाही.'}</p>{canManage && <button type="button" onClick={() => void download(activeDoc)} className="rounded-lg bg-maroon px-4 py-2 text-sm text-white">पूर्ण दस्तऐवज डाउनलोड करा</button>}</div>}
      </Modal>

      {canManage && <Modal isOpen={uploadOpen} onClose={() => !uploading && setUploadOpen(false)} title="नवीन भजन / दस्तऐवज अपलोड">
        <form onSubmit={(e) => void upload(e)} className="space-y-3">
          {uploadError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{uploadError}</p>}
          <label className="block text-sm">शीर्षक *<input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="block text-sm">पहिली ओळ *<input required maxLength={500} value={firstLine} onChange={(e) => setFirstLine(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="text-sm">भाषा<select value={language} onChange={(e) => setLanguage(e.target.value as BhajanLanguage)} className="mt-1 w-full rounded-lg border p-2">{LANGUAGES.map((item) => <option key={item} value={item}>{t(item)}</option>)}</select></label><label className="text-sm">वर्ग<select value={category} onChange={(e) => setCategory(e.target.value as BhajanCategory)} className="mt-1 w-full rounded-lg border p-2">{CATEGORIES.map((item) => <option key={item} value={item}>{t(item)}</option>)}</select></label></div>
          <label className="block text-sm">PDF / DOC / DOCX (कमाल 50 MB)<input required type="file" accept=".pdf,.doc,.docx" onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>
          {selectedFile && <p className="text-xs text-stone-500"><span data-no-translate>{selectedFile.name}</span> · {formatBhajanFileSize(selectedFile.size)}</p>}
          <button disabled={uploading || !selectedFile} className="rounded-lg bg-maroon px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{uploading ? 'अपलोड सुरू आहे…' : 'सुरक्षितपणे अपलोड करा'}</button>
        </form>
      </Modal>}
    </div>
  );
};

export default BhajanCollection;
