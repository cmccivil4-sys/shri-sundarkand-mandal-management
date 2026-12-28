import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { getActiveMandalContext } from '../../services/supabaseLedgerService';
import { useLanguage } from '../../contexts/LanguageContext';

type ReaderSection = {
  id: string; section_key: string; title: string; language: string; content: string;
  source_name: string | null; source_reference: string | null; is_approved: boolean;
  sort_order: number; updated_at: string;
};
type Props = { canManageSource: boolean };

export const SundarkandReader: React.FC<Props> = ({ canManageSource }) => {
  const { t } = useLanguage();
  const [sections, setSections] = useState<ReaderSection[]>([]);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState<ReaderSection | null>(null);
  const [title, setTitle] = useState('');
  const [sectionKey, setSectionKey] = useState('');
  const [language, setLanguage] = useState('अवधी');
  const [content, setContent] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setNotice('Supabase configuration missing.'); setLoading(false); return; }
    setLoading(true);
    try {
      const { mandalId } = await getActiveMandalContext();
      const { data, error } = await supabase.from('sundarkand_reader_sections')
        .select('id,section_key,title,language,content,source_name,source_reference,is_approved,sort_order,updated_at')
        .eq('mandal_id', mandalId).order('sort_order').order('title');
      if (error) throw error;
      setSections((data ?? []) as ReaderSection[]);
      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { data: marks, error: markError } = await supabase.from('sundarkand_reader_bookmarks')
          .select('section_id').eq('mandal_id', mandalId).eq('user_id', userData.user.id);
        if (markError) throw markError;
        setBookmarks((marks ?? []).map((item) => item.section_id));
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'सुंदरकांड वाचक लोड करता आला नाही.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return sections;
    return sections.filter((item) => [item.title, item.section_key, item.content, item.language]
      .join(' ').toLocaleLowerCase().includes(q));
  }, [sections, query]);

  const resetForm = () => {
    setTitle(''); setSectionKey(''); setLanguage('अवधी'); setContent('');
    setSourceName(''); setSourceReference(''); setApproved(false);
  };

  const saveSection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !canManageSource) return;
    setSaving(true); setNotice('');
    try {
      const { mandalId } = await getActiveMandalContext();
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await supabase.from('sundarkand_reader_sections').upsert({
        mandal_id: mandalId, section_key: sectionKey.trim(), title: title.trim(),
        language: language.trim(), content: content.trim(), source_name: sourceName.trim() || null,
        source_reference: sourceReference.trim() || null, is_approved: approved,
        updated_by: userData.user?.id ?? null,
      }, { onConflict: 'mandal_id,section_key,language' });
      if (error) throw error;
      resetForm(); setNotice('सुंदरकांड विभाग जतन केला.'); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'विभाग जतन करता आला नाही.'); }
    finally { setSaving(false); }
  };

  const toggleBookmark = async (section: ReaderSection) => {
    if (!supabase) return;
    try {
      const { mandalId } = await getActiveMandalContext();
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Please sign in.');
      if (bookmarks.includes(section.id)) {
        const { error } = await supabase.from('sundarkand_reader_bookmarks').delete()
          .eq('mandal_id', mandalId).eq('section_id', section.id).eq('user_id', userData.user.id);
        if (error) throw error;
        setBookmarks((prev) => prev.filter((id) => id !== section.id));
      } else {
        const { error } = await supabase.from('sundarkand_reader_bookmarks').insert({
          mandal_id: mandalId, section_id: section.id, user_id: userData.user.id, position: 0,
        });
        if (error) throw error;
        setBookmarks((prev) => [...prev, section.id]);
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : 'बुकमार्क जतन करता आला नाही.'); }
  };

  const deleteSection = async (section: ReaderSection) => {
    if (!supabase || !canManageSource) return;
    if (!window.confirm('हा सुंदरकांड विभाग हटवायचा आहे का?')) return;
    try {
      const { mandalId } = await getActiveMandalContext();
      const { error } = await supabase.from('sundarkand_reader_sections').delete()
        .eq('mandal_id', mandalId).eq('id', section.id);
      if (error) throw error;
      setActive(null); setNotice('विभाग हटवला.'); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'विभाग हटवता आला नाही.'); }
  };

  return (
    <section className="rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-br from-[#FFF9EC] via-[#FFFDF7] to-[#F8EBD0] p-4 sm:p-5 shadow-md space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-lg font-bold text-maroon">सुंदरकांड वाचक</h3>
          <p className="mt-1 text-xs sm:text-sm text-[#6B4E3B]">मंडळाने मंजूर केलेली संहिता, विभागनिहाय वाचन आणि वैयक्तिक बुकमार्क.</p></div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="दोहा, चौपाई किंवा शब्द शोधा…" aria-label="सुंदरकांड शोधा" className="w-full sm:max-w-xs rounded-lg border border-gold-light bg-white px-3 py-2 text-sm" />
      </div>
      {notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>}
      {canManageSource && <details className="rounded-xl border border-gold-light bg-white p-3">
        <summary className="cursor-pointer font-semibold text-maroon">मंजूर संहिता विभाग जोडा / अद्ययावत करा</summary>
        <form onSubmit={(e) => void saveSection(e)} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-sm">विभाग शीर्षक<input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-sm">विभाग Key<input required maxLength={100} value={sectionKey} onChange={(e) => setSectionKey(e.target.value)} placeholder={t('उदा. doha-01')} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-sm">भाषा<input required maxLength={40} value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-sm">स्रोत / आवृत्ती<input maxLength={200} value={sourceName} onChange={(e) => setSourceName(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-sm sm:col-span-2">स्रोत संदर्भ<input maxLength={500} value={sourceReference} onChange={(e) => setSourceReference(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="text-sm sm:col-span-2">मूळ संहिता<textarea required rows={7} value={content} onChange={(e) => setContent(e.target.value)} className="mt-1 w-full rounded-lg border p-2" /></label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> मंडळ-मंजूर म्हणून प्रकाशित करा</label>
          <div className="sm:col-span-2"><button disabled={saving} className="rounded-lg bg-maroon px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'जतन होत आहे…' : 'विभाग जतन करा'}</button></div>
        </form>
      </details>}
      {loading ? <p className="py-6 text-center text-sm text-stone-500">संहिता लोड होत आहे…</p>
        : filtered.length === 0 ? <div className="rounded-xl border border-dashed border-gold-light bg-white p-6 text-center text-sm text-stone-600">
          {sections.length ? 'शोधाशी जुळणारा विभाग नाही.' : 'मंडळ-मंजूर सुंदरकांड संहिता अद्याप उपलब्ध नाही. धार्मिक अचूकतेसाठी कोणताही मजकूर आपोआप तयार केलेला नाही.'}
        </div>
        : <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{filtered.map((section) => <article key={section.id} className="rounded-xl border border-gold-light bg-white p-4 space-y-3">
          <div className="flex items-start justify-between gap-2"><div><h4 className="font-bold text-maroon"><span data-no-translate>{section.title}</span></h4><p className="text-xs text-stone-500"><span data-no-translate>{section.language}</span> · {section.source_name ? <span data-no-translate>{section.source_name}</span> : 'मंडळ संहिता'}</p></div>
            <span className={section.is_approved ? 'rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800' : 'rounded bg-amber-50 px-2 py-1 text-xs text-amber-800'}>{section.is_approved ? 'मंजूर' : 'मसुदा'}</span></div>
          <p className="whitespace-pre-line text-sm leading-7 text-[#3B2111] line-clamp-4"><span data-no-translate>{section.content}</span></p>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setActive(section)} className="rounded-lg bg-maroon px-3 py-2 text-xs font-semibold text-white">वाचा</button>
            <button type="button" onClick={() => void toggleBookmark(section)} className="rounded-lg border px-3 py-2 text-xs">{bookmarks.includes(section.id) ? 'बुकमार्क काढा' : 'बुकमार्क'}</button>
            {canManageSource && <button type="button" onClick={() => void deleteSection(section)} className="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-700">हटवा</button>}</div>
        </article>)}</div>}
      {active && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={() => setActive(null)}>
        <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#FFFCF5] p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-3"><div><h3 className="text-xl font-bold text-maroon"><span data-no-translate>{active.title}</span></h3>
            <p className="text-xs text-stone-500"><span data-no-translate>{active.language}</span> · {active.source_name || active.source_reference ? <span data-no-translate>{active.source_name || ''}{active.source_reference ? ' · ' + active.source_reference : ''}</span> : 'मंडळ संहिता'}</p></div>
            <button type="button" onClick={() => setActive(null)} aria-label="बंद करा" className="rounded-lg border px-3 py-1">✕</button></div>
          <div className="mt-4 whitespace-pre-wrap text-base leading-8 text-[#3B2111]" data-no-translate>{active.content}</div>
          <div className="mt-4"><button type="button" onClick={() => void toggleBookmark(active)} className="rounded-lg border px-3 py-2 text-sm">{bookmarks.includes(active.id) ? 'बुकमार्क काढा' : 'बुकमार्क करा'}</button></div>
        </div>
      </div>}
    </section>
  );
};
