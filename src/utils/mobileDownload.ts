export async function downloadBlobFile(blob: Blob, fileName: string): Promise<void> {
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };

  // Android Chrome and iOS Safari can hand the generated file to the native
  // share sheet, where the user can choose Save to Files / Downloads.
  if (typeof File !== 'undefined' && typeof nav.share === 'function') {
    const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
    const shareData: ShareData = { files: [file], title: fileName };
    try {
      if (!nav.canShare || nav.canShare(shareData)) {
        await nav.share(shareData);
        return;
      }
    } catch (error) {
      // A user-cancelled share is not a failed export; do not trigger a second
      // unexpected download after the user closes the native share sheet.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.warn('Native file sharing unavailable; falling back to browser download.', error);
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Mobile browsers may not finish consuming the Blob URL immediately.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
