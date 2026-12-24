import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Info, Music as MusicIcon, Play, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { musicPlaylistService } from '../services/musicPlaylistService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';
import {
  MUSIC_CATEGORY_LABELS,
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  filterMusicTracksByCategory,
  type MusicCategory,
  type MusicTrack,
} from '../utils/music';

const Music: React.FC = () => {
  const [canManage, setCanManage] = useState(false);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MusicCategory>('ALL');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add track modal (Admin / Co-Admin only)
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [category, setCategory] = useState<MusicCategory>('Bhajan');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ctx, res] = await Promise.all([
        getActiveMandalContext().catch(() => null),
        musicPlaylistService.listTracks(),
      ]);
      setCanManage(ctx ? getRolePermissions(ctx.role).canManageMusic : false);
      setTracks(res.items);
      setBackendConnected(res.backendConnected);
      if (res.items.length > 0 && !selectedTrackId) {
        setSelectedTrackId(res.items[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTrackId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredTracks = useMemo(
    () => filterMusicTracksByCategory(tracks, categoryFilter),
    [tracks, categoryFilter]
  );

  const activeTrack = useMemo(
    () =>
      filteredTracks.find((t) => t.id === selectedTrackId) ??
      filteredTracks[0] ??
      null,
    [filteredTracks, selectedTrackId]
  );

  const activeEmbedUrl = activeTrack ? buildYouTubeEmbedUrl(activeTrack.youtubeVideoId) : null;
  const activeWatchUrl = activeTrack ? buildYouTubeWatchUrl(activeTrack.youtubeVideoId) : null;

  const resetForm = () => {
    setTitle('');
    setArtist('');
    setCategory('Bhajan');
    setYoutubeUrl('');
    setDurationLabel('');
    setFormError('');
  };

  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError('');
    setSaving(true);
    try {
      const created = await musicPlaylistService.addTrack({
        title,
        artist,
        category,
        youtubeUrl,
        durationLabel,
      });
      setSelectedTrackId(created.id);
      setNotice({ type: 'ok', text: `"${created.title}" प्लेलिस्टमध्ये जोडले गेले.` });
      resetForm();
      setAddOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ट्रॅक जोडता आला नाही.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveTrack = async (track: MusicTrack) => {
    if (!canManage) return;
    setNotice(null);
    try {
      await musicPlaylistService.removeTrack(track.id);
      if (selectedTrackId === track.id) setSelectedTrackId(null);
      setNotice({ type: 'ok', text: `"${track.title}" प्लेलिस्टमधून काढले.` });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ट्रॅक काढता आला नाही.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <h2 className="page-title text-maroon flex items-center gap-2">
            <MusicIcon className="h-5 w-5 sm:h-6 sm:w-6 text-forest shrink-0" />
            <span>संगीत</span>
          </h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">
            भजन, सुंदरकांड आणि कीर्तन प्लेलिस्ट. YouTube वर आधारित सुरक्षित (privacy-enhanced) प्लेअर.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setAddOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] shadow-sm hover:bg-[#5c1618] transition"
          >
            <Plus className="h-4 w-4" />
            <span>YouTube ट्रॅक जोडा</span>
          </button>
        )}
      </div>

      {!backendConnected && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Frontend Preview:</strong> संगीत प्लेलिस्टसाठी backend API जोडणी प्रलंबित आहे. लाईव्ह YouTube iframe प्लेबॅकसाठी डिप्लॉयमेंट CSP मध्ये <code>frame-src https://www.youtube-nocookie.com https://www.youtube.com</code> परवानगी आवश्यक आहे; अडथळा आल्यास &ldquo;YouTube वर उघडा&rdquo; दुवा वापरा.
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

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {(['ALL', 'Bhajan', 'Sundarkand', 'Kirtan'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            aria-pressed={categoryFilter === cat}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              categoryFilter === cat
                ? 'bg-maroon text-[#FFF9EC]'
                : 'border border-gold-light bg-white text-maroon hover:bg-cream-deep'
            }`}
          >
            {cat === 'ALL' ? 'सर्व प्लेलिस्ट' : MUSIC_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Player + Playlist */}
      {loading ? (
        <p className="py-6 text-center text-sm text-stone-500">संगीत प्लेलिस्ट लोड होत आहे…</p>
      ) : filteredTracks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gold-light bg-white px-4 py-12 text-center space-y-2">
          <MusicIcon className="mx-auto h-9 w-9 text-stone-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-stone-700">
            सध्या या प्लेलिस्टमध्ये कोणताही भजन किंवा कीर्तन ट्रॅक नाही.
          </p>
          <p className="text-xs text-stone-500">
            {canManage
              ? 'वरील "YouTube ट्रॅक जोडा" बटण वापरून अधिकृत भजन, सुंदरकांड किंवा कीर्तन लिंक जोडा.'
              : 'मंडळ प्रशासकांनी ट्रॅक जोडल्यानंतर येथे ऐकण्यासाठी उपलब्ध होतील.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Embedded Player */}
          <div className="lg:col-span-7 space-y-3">
            {activeTrack && activeEmbedUrl && (
              <div className="overflow-hidden rounded-2xl border border-gold-light bg-white shadow-sm">
                <div className="aspect-video w-full bg-stone-900">
                  <iframe
                    src={activeEmbedUrl}
                    title={activeTrack.title}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <h3 className="font-bold text-maroon break-words">{activeTrack.title}</h3>
                    <p className="text-xs text-[#6B4E3B]">
                      {MUSIC_CATEGORY_LABELS[activeTrack.category]}
                      {activeTrack.artist ? ` · ${activeTrack.artist}` : ''}
                      {activeTrack.durationLabel ? ` · ${activeTrack.durationLabel}` : ''}
                    </p>
                  </div>
                  {activeWatchUrl && (
                    <a
                      href={activeWatchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gold-light bg-cream px-3 py-1.5 text-xs font-medium text-maroon hover:bg-cream-deep transition"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>YouTube वर उघडा</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Track List */}
          <div className="lg:col-span-5 space-y-2.5">
            {filteredTracks.map((track) => {
              const isSelected = activeTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                    isSelected
                      ? 'border-maroon bg-[#FFF8EA] shadow-sm'
                      : 'border-gold-light/70 bg-white hover:bg-cream/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTrackId(track.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isSelected ? 'bg-maroon text-[#FFF9EC]' : 'bg-cream text-maroon'
                      }`}
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate">{track.title}</p>
                      <p className="text-xs text-stone-600 truncate">
                        {MUSIC_CATEGORY_LABELS[track.category]}
                        {track.artist ? ` · ${track.artist}` : ''}
                      </p>
                    </div>
                  </button>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveTrack(track)}
                      aria-label={`${track.title} हटवा`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin / Co-Admin Add Track Modal */}
      {canManage && (
        <Modal
          isOpen={addOpen}
          onClose={() => !saving && setAddOpen(false)}
          title="नवीन YouTube ट्रॅक जोडा"
        >
          <form onSubmit={(e) => void handleAddTrack(e)} className="space-y-3.5">
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs sm:text-sm text-red-700">
                {formError}
              </p>
            )}

            <div>
              <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                शीर्षक *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="उदा. संपूर्ण सुंदरकांड पाठ"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  वर्ग
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MusicCategory)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="Bhajan">भजन</option>
                  <option value="Sundarkand">सुंदरकांड</option>
                  <option value="Kirtan">कीर्तन</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                  गायक / मंडळ (ऐच्छिक)
                </label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="उदा. मंडळ भजनी मंडळी"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                YouTube लिंक किंवा व्हिडिओ ID *
              </label>
              <input
                type="text"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs sm:text-sm font-medium text-stone-700">
                कालावधी (ऐच्छिक)
              </label>
              <input
                type="text"
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                placeholder="उदा. 42:15"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                {saving ? 'जोडत आहे…' : 'प्लेलिस्टमध्ये जोडा'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default Music;
