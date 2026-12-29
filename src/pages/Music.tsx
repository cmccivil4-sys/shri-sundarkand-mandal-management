import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Info, Music as MusicIcon, Play, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { musicPlaylistService } from '../services/musicPlaylistService';
import { useLanguage } from '../contexts/LanguageContext';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import {
  MUSIC_CATEGORY_LABELS,
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  filterMusicTracksByCategory,
  type MusicCategory,
  type MusicTrack,
} from '../utils/music';

const Music: React.FC = () => {
  const { t } = useLanguage();
  const [canManage, setCanManage] = useState(false);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MusicCategory>('ALL');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MusicCategory>('Bhajan');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [context, result] = await Promise.all([
        getActiveMandalContext(),
        musicPlaylistService.listTracks(),
      ]);
      setCanManage(context.role === 'admin' || context.role === 'sub_admin');
      setTracks(result.items);
    } catch (error) {
      setNotice({ type: 'err', text: error instanceof Error ? error.message : 'संगीत प्लेलिस्ट लोड करता आली नाही.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const filteredTracks = useMemo(
    () => filterMusicTracksByCategory(tracks, categoryFilter),
    [tracks, categoryFilter]
  );
  const activeTrack = filteredTracks.find((track) => track.id === selectedTrackId) ?? filteredTracks[0] ?? null;
  const embedUrl = activeTrack ? buildYouTubeEmbedUrl(activeTrack.youtubeVideoId) : null;
  const watchUrl = activeTrack ? buildYouTubeWatchUrl(activeTrack.youtubeVideoId) : null;

  const resetForm = () => {
    setTitle('');
    setCategory('Bhajan');
    setYoutubeUrl('');
    setFormError('');
  };

  const addTrack = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || saving) return;
    setSaving(true);
    setFormError('');
    try {
      const created = await musicPlaylistService.addTrack({ title, category, youtubeUrl });
      setSelectedTrackId(created.id);
      setNotice({ type: 'ok', text: `“${created.title}” प्लेलिस्टमध्ये जोडले गेले.` });
      resetForm();
      setAddOpen(false);
      await loadAll();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'ट्रॅक जोडता आला नाही.');
    } finally {
      setSaving(false);
    }
  };

  const removeTrack = async (track: MusicTrack) => {
    if (!canManage || saving) return;
    if (!window.confirm(t('“{title}” प्लेलिस्टमधून हटवायचा आहे का?').replace('{title}', track.title))) return;
    setSaving(true);
    setNotice(null);
    try {
      await musicPlaylistService.removeTrack(track.id);
      if (selectedTrackId === track.id) setSelectedTrackId(null);
      setNotice({ type: 'ok', text: `“${track.title}” प्लेलिस्टमधून हटवला.` });
      await loadAll();
    } catch (error) {
      setNotice({ type: 'err', text: error instanceof Error ? error.message : 'ट्रॅक हटवता आला नाही.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <h2 className="page-title text-maroon flex items-center gap-2">
            <MusicIcon className="h-5 w-5 sm:h-6 sm:w-6 text-forest shrink-0" />
            <span>संगीत</span>
          </h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">भजन, सुंदरकांड आणि कीर्तन प्लेलिस्ट. YouTube privacy-enhanced प्लेअर.</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => { resetForm(); setAddOpen(true); }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] shadow-sm hover:bg-[#5c1618] transition">
            <Plus className="h-4 w-4" /><span>YouTube ट्रॅक जोडा</span>
          </button>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">ट्रॅक आणि प्लेलिस्ट Staging Supabase मध्ये जतन होतात. YouTube प्लेअर दिसण्यासाठी होस्टिंग CSP मध्ये <code>frame-src https://www.youtube-nocookie.com</code> परवानगी आवश्यक आहे. अडथळा आल्यास “YouTube वर उघडा” वापरा.</p>
      </div>

      {notice && <div role={notice.type === 'err' ? 'alert' : 'status'}
        className={`rounded-lg border px-3.5 py-2.5 text-sm ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>
        {notice.text}
      </div>}

      <div className="flex flex-wrap gap-2">
        {(['ALL', 'Bhajan', 'Sundarkand', 'Kirtan'] as const).map((item) => (
          <button key={item} type="button" onClick={() => setCategoryFilter(item)} aria-pressed={categoryFilter === item}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${categoryFilter === item ? 'bg-maroon text-[#FFF9EC]' : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'}`}>
            {item === 'ALL' ? 'सर्व प्लेलिस्ट' : MUSIC_CATEGORY_LABELS[item]}
          </button>
        ))}
      </div>

      {loading ? <p className="py-6 text-center text-sm text-stone-500">संगीत प्लेलिस्ट लोड होत आहे…</p>
        : filteredTracks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-12 text-center space-y-2">
            <MusicIcon className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-stone-700">सध्या या प्लेलिस्टमध्ये कोणताही भजन किंवा कीर्तन ट्रॅक नाही.</p>
            <p className="text-xs text-stone-500">{canManage ? 'वरील “YouTube ट्रॅक जोडा” बटण वापरून अधिकृत लिंक जोडा.' : 'मंडळ प्रशासकांनी ट्रॅक जोडल्यानंतर येथे ऐकण्यासाठी उपलब्ध होतील.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              {activeTrack && embedUrl && (
                <div className="overflow-hidden rounded-2xl border border-gold-light bg-white shadow-sm">
                  <div className="aspect-video w-full bg-stone-900">
                    <iframe data-no-translate src={embedUrl} title={activeTrack.title} className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="min-w-0">
                      <h3 className="font-bold text-maroon break-words"><span data-no-translate>{activeTrack.title}</span></h3>
                      <p className="text-xs text-[#6B4E3B]">{t(MUSIC_CATEGORY_LABELS[activeTrack.category])}</p>
                    </div>
                    {watchUrl && <a href={watchUrl} target="_blank" rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gold-light bg-cream px-3 py-1.5 text-xs font-medium text-maroon hover:bg-cream-deep transition">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span>YouTube वर उघडा</span>
                    </a>}
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-5 space-y-2.5">
              {filteredTracks.map((track) => {
                const selected = activeTrack?.id === track.id;
                return <div key={track.id} className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${selected ? 'border-maroon bg-[#FFF8EA] shadow-sm' : 'border-gold-light/70 bg-white hover:bg-cream/50'}`}>
                  <button type="button" onClick={() => setSelectedTrackId(track.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-maroon text-[#FFF9EC]' : 'bg-cream text-maroon'}`}>
                      <Play className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate"><span data-no-translate>{track.title}</span></p>
                      <p className="text-xs text-stone-600 truncate">{t(MUSIC_CATEGORY_LABELS[track.category])}</p>
                    </div>
                  </button>
                  {canManage && <button type="button" disabled={saving} onClick={() => void removeTrack(track)}
                    aria-label={`${track.title} हटवा`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>}
                </div>;
              })}
            </div>
          </div>
        )}

      {canManage && <Modal isOpen={addOpen} onClose={() => !saving && setAddOpen(false)} title="नवीन YouTube ट्रॅक जोडा">
        <form onSubmit={(event) => void addTrack(event)} className="space-y-3.5">
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>}
          <label className="block text-sm font-medium text-stone-700">शीर्षक *
            <input type="text" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="उदा. संपूर्ण सुंदरकांड पाठ" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm font-medium text-stone-700">वर्ग
            <select value={category} onChange={(e) => setCategory(e.target.value as MusicCategory)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm">
              <option value="Bhajan">भजन</option><option value="Sundarkand">सुंदरकांड</option><option value="Kirtan">कीर्तन</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-stone-700">YouTube लिंक किंवा व्हिडिओ ID *
            <input type="text" required value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" disabled={saving} onClick={() => setAddOpen(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700">रद्द करा</button>
            <button type="submit" disabled={saving} className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50">{saving ? 'जोडत आहे…' : 'प्लेलिस्टमध्ये जोडा'}</button>
          </div>
        </form>
      </Modal>}
    </div>
  );
};

export default Music;
