import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import {
  BHAJAN_COVER_THEMES,
  getBhajanCoverThemeMeta,
  isSafeCoverImageUrl,
  validateCoverImageFile,
  type BhajanCoverTheme,
} from '../../utils/bhajan';

interface BhajanCoverEditorProps {
  previewTitle: string;
  previewSubtitle?: string;
  theme: BhajanCoverTheme;
  imageUrl?: string;
  onThemeChange: (next: BhajanCoverTheme) => void;
  onImageUrlChange: (next: string | undefined) => void;
  onResetAll?: () => void;
}

export const BhajanCoverEditor: React.FC<BhajanCoverEditorProps> = ({
  previewTitle,
  previewSubtitle,
  theme,
  imageUrl,
  onThemeChange,
  onImageUrlChange,
  onResetAll,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlDraft, setUrlDraft] = useState(
    imageUrl && !imageUrl.startsWith('data:') ? imageUrl : '',
  );
  const [imgError, setImgError] = useState('');

  const themeMeta = getBhajanCoverThemeMeta(theme);
  const hasSafeImage = isSafeCoverImageUrl(imageUrl);

  const handleImageFile = (file: File | null) => {
    if (!file) return;
    setImgError('');
    const check = validateCoverImageFile(file);
    if (!check.valid) {
      setImgError(check.error ?? 'अवैध इमेज फाइल.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (isSafeCoverImageUrl(result)) {
        setUrlDraft('');
        onImageUrlChange(result);
      } else {
        setImgError('इमेज वाचताना त्रुटी आली.');
      }
    };
    reader.onerror = () => {
      setImgError('इमेज वाचताना त्रुटी आली.');
    };
    reader.readAsDataURL(file);
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      onImageUrlChange(undefined);
      setImgError('');
      return;
    }
    if (!isSafeCoverImageUrl(trimmed)) {
      setImgError('कृपया वैध https:// किंवा http:// इमेज लिंक द्या.');
      return;
    }
    setImgError('');
    onImageUrlChange(trimmed);
  };

  return (
    <div className="space-y-3 rounded-xl border border-gold-light/90 bg-[#FFFCF5] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-maroon">मुखपृष्ठ / कव्हर पेज पूर्वावलोकन</span>
        <div className="flex items-center gap-1.5">
          {hasSafeImage && (
            <button
              type="button"
              onClick={() => {
                setUrlDraft('');
                setImgError('');
                if (fileInputRef.current) fileInputRef.current.value = '';
                onImageUrlChange(undefined);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>इमेज काढा</span>
            </button>
          )}
          {onResetAll && (
            <button
              type="button"
              onClick={() => {
                setUrlDraft('');
                setImgError('');
                if (fileInputRef.current) fileInputRef.current.value = '';
                onResetAll();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>डीफॉल्ट</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Preview */}
      <div
        className={`relative overflow-hidden rounded-xl border px-4 py-4 ${
          hasSafeImage ? 'border-[#D7AD52] bg-[#3B1810]' : themeMeta.bannerClass
        }`}
      >
        {hasSafeImage && (
          <>
            <img
              src={imageUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#2D0E0E]/85 via-[#4A1A13]/65 to-[#2D0E0E]/45"
            />
          </>
        )}
        <div className="relative z-10 min-w-0">
          <p
            className={`truncate text-base font-bold ${
              hasSafeImage ? 'text-[#FFF9EC]' : themeMeta.textClass
            }`}
          >
            {previewTitle.trim() || 'भजन संग्रह'}
          </p>
          {previewSubtitle && (
            <p
              className={`mt-0.5 line-clamp-2 text-xs ${
                hasSafeImage ? 'text-[#FDECC8]' : themeMeta.subTextClass
              }`}
            >
              {previewSubtitle}
            </p>
          )}
        </div>
      </div>

      {/* Theme Swatches */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-[#5E4431]">कव्हर रंग / थीम निवडा</span>
        <div className="flex flex-wrap gap-1.5">
          {BHAJAN_COVER_THEMES.map((item) => {
            const active = item.id === theme;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onThemeChange(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-maroon bg-[#FFF4D8] text-maroon ring-1 ring-maroon/30'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-3 w-3 rounded-full border border-black/15 bg-gradient-to-r ${item.cardStripClass}`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Image Upload or HTTPS URL */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#5E4431]">
            <ImagePlus className="h-3.5 w-3.5 text-maroon" aria-hidden="true" />
            <span>इमेज अपलोड (JPG/PNG/WebP ≤ 3 MB)</span>
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
            onChange={(e) => handleImageFile(e.target.files?.[0] ?? null)}
            className="block w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#5E4431]">
            किंवा इमेज HTTPS लिंक
          </label>
          <div className="flex gap-1.5">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://example.com/cover.jpg"
              className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={handleApplyUrl}
              className="shrink-0 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-2.5 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-100"
            >
              लावा
            </button>
          </div>
        </div>
      </div>

      {imgError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
          {imgError}
        </p>
      )}
    </div>
  );
};
