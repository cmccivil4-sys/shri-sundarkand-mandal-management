import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { useLanguage } from '../../contexts/LanguageContext';
import { useMandalRole } from '../../hooks/useMandalRole';
import {
  PATH_BOOKING_STATUS_LABELS,
  type PathBookingRequest,
  type PathBookingStatus,
  type PathBookingType,
} from '../../utils/pathBooking';
import {
  ALL_PATH_BOOKING_STATUSES,
  DEFAULT_PATH_BOOKING_PDF_OPTIONS,
  PATH_BOOKING_PDF_COLUMNS,
  PATH_BOOKING_PDF_THEMES,
  canExportPathBookings,
  computePathBookingPdfSummary,
  filterAndSortBookingsForPdf,
  formatBookingCellValue,
  getPathBookingPdfCopy,
  getSelectedPdfColumns,
  type PathBookingPdfColumnKey,
  type PathBookingPdfDatePreset,
  type PathBookingPdfOptions,
  type PathBookingPdfSortOrder,
  type PathBookingPdfThemeKey,
} from '../../utils/pathBookingPdf';
import { exportPathBookingsCustomPdf } from '../../services/pathBookingPdfService';

interface PathBookingPdfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookings: PathBookingRequest[];
  todayKey: string;
  onExported?: (message: string) => void;
}

export const PathBookingPdfExportModal: React.FC<PathBookingPdfExportModalProps> = ({
  isOpen,
  onClose,
  bookings,
  todayKey,
  onExported,
}) => {
  const { language } = useLanguage();
  const { role } = useMandalRole();
  const isAuthorized = canExportPathBookings(role);
  const copy = getPathBookingPdfCopy(language);

  const [options, setOptions] = useState<PathBookingPdfOptions>(DEFAULT_PATH_BOOKING_PDF_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const matchingBookings = useMemo(
    () => filterAndSortBookingsForPdf(bookings, options, todayKey),
    [bookings, options, todayKey]
  );

  const summary = useMemo(
    () => computePathBookingPdfSummary(matchingBookings),
    [matchingBookings]
  );

  const selectedColumns = useMemo(
    () => getSelectedPdfColumns(options.columns),
    [options.columns]
  );

  const previewRows = useMemo(
    () => matchingBookings.slice(0, 4),
    [matchingBookings]
  );

  const toggleStatus = (status: PathBookingStatus) => {
    setError('');
    setOptions((prev) => {
      const exists = prev.statuses.includes(status);
      const next = exists
        ? prev.statuses.filter((s) => s !== status)
        : [...prev.statuses, status];
      return { ...prev, statuses: next };
    });
  };

  const toggleColumn = (key: PathBookingPdfColumnKey) => {
    setError('');
    setOptions((prev) => {
      const exists = prev.columns.includes(key);
      const next = exists
        ? prev.columns.filter((c) => c !== key)
        : [...prev.columns, key];
      return { ...prev, columns: next };
    });
  };

  const handleReset = () => {
    setError('');
    setOptions(DEFAULT_PATH_BOOKING_PDF_OPTIONS);
  };

  const handleExport = async () => {
    setError('');
    if (!isAuthorized) {
      setError(copy.unauthorizedError);
      return;
    }
    if (selectedColumns.length === 0) {
      setError(copy.noColsWarning);
      return;
    }
    if (matchingBookings.length === 0) {
      setError(copy.emptyPreview);
      return;
    }

    setBusy(true);
    try {
      const res = await exportPathBookingsCustomPdf(bookings, options, todayKey);
      if (res.success && res.fileName) {
        onExported?.(`PDF तयार झाला: ${res.fileName} (${res.rowCount ?? matchingBookings.length} नोंदी)`);
        onClose();
      } else {
        setError(res.error || 'PDF तयार करता आला नाही.');
      }
    } finally {
      setBusy(false);
    }
  };

  const presetItems: Array<{ key: PathBookingPdfDatePreset; label: string }> = [
    { key: 'UPCOMING', label: copy.presetUpcoming },
    { key: 'THIS_MONTH', label: copy.presetThisMonth },
    { key: 'NEXT_MONTH', label: copy.presetNextMonth },
    { key: 'ALL', label: copy.presetAll },
    { key: 'CUSTOM', label: copy.presetCustom },
  ];

  const typeItems: Array<{ key: 'ALL' | PathBookingType; label: string }> = [
    { key: 'ALL', label: copy.allTypes },
    { key: 'SATURDAY_MANDIR', label: copy.satMandir },
    { key: 'OTHER_DAY', label: copy.otherDay },
  ];

  const canDownload = isAuthorized && !busy && selectedColumns.length > 0 && matchingBookings.length > 0;

  if (!isAuthorized) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={copy.modalTitle}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5 text-xs text-stone-800 sm:text-[13px]">
        {/* 1. Title & Subtitle */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="font-semibold text-[#231A15]">{copy.titleField}</span>
            <input
              type="text"
              value={options.reportTitle}
              onChange={(e) => setOptions((p) => ({ ...p, reportTitle: e.target.value }))}
              placeholder="सुंदरकांड पाठ बुकिंग यादी"
              className="w-full rounded-xl border border-[#DFD0B2] bg-white px-3 py-2 text-sm text-[#231A15] focus:border-maroon focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-[#231A15]">{copy.subtitleField}</span>
            <input
              type="text"
              value={options.reportSubtitle}
              onChange={(e) => setOptions((p) => ({ ...p, reportSubtitle: e.target.value }))}
              placeholder="श्री सुंदरकांड मंडळ, ऊर्जानगर"
              className="w-full rounded-xl border border-[#DFD0B2] bg-white px-3 py-2 text-sm text-[#231A15] focus:border-maroon focus:outline-none"
            />
          </label>
        </div>

        {/* 2. Booking Type & Date Range */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#EAE2D3] bg-[#FAF6EE] p-3.5 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="font-semibold text-[#231A15]">{copy.bookingTypeLabel}</p>
            <div className="flex flex-wrap gap-1.5">
              {typeItems.map((item) => {
                const active = options.bookingType === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setOptions((p) => ({ ...p, bookingType: item.key }))}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-maroon bg-maroon text-[#FFF9EC]'
                        : 'border-[#DFD0B2] bg-white text-[#473B31] hover:border-maroon/40'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-[#231A15]">{copy.sortLabel}</p>
            <select
              value={options.sortOrder}
              onChange={(e) =>
                setOptions((p) => ({ ...p, sortOrder: e.target.value as PathBookingPdfSortOrder }))
              }
              className="w-full rounded-xl border border-[#DFD0B2] bg-white px-3 py-1.5 text-xs font-medium text-[#231A15] focus:border-maroon focus:outline-none sm:text-sm"
            >
              <option value="date_asc">{copy.sortDateAsc}</option>
              <option value="date_desc">{copy.sortDateDesc}</option>
              <option value="status">{copy.sortStatus}</option>
            </select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <p className="font-semibold text-[#231A15]">{copy.dateRangeLabel}</p>
            <div className="flex flex-wrap gap-1.5">
              {presetItems.map((preset) => {
                const active = options.datePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setOptions((p) => ({ ...p, datePreset: preset.key }))}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-forest bg-forest text-[#FFF9EC]'
                        : 'border-[#DFD0B2] bg-white text-[#473B31] hover:border-forest/50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {options.datePreset === 'CUSTOM' && (
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#6E5A4C]">{copy.fromDate}</span>
                  <input
                    type="date"
                    value={options.dateFrom}
                    onChange={(e) => setOptions((p) => ({ ...p, dateFrom: e.target.value }))}
                    className="w-full rounded-lg border border-[#DFD0B2] bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#6E5A4C]">{copy.toDate}</span>
                  <input
                    type="date"
                    value={options.dateTo}
                    onChange={(e) => setOptions((p) => ({ ...p, dateTo: e.target.value }))}
                    className="w-full rounded-lg border border-[#DFD0B2] bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* 3. Status Filter */}
        <div className="space-y-2">
          <p className="font-semibold text-[#231A15]">{copy.statusLabel}</p>
          <div className="flex flex-wrap gap-2">
            {ALL_PATH_BOOKING_STATUSES.map((status) => {
              const checked = options.statuses.includes(status);
              return (
                <label
                  key={status}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    checked
                      ? 'border-maroon/50 bg-[#FAF5EA] text-maroon'
                      : 'border-[#E6DED2] bg-white text-[#6E5A4C] hover:border-[#C8B69E]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleStatus(status)}
                    className="h-3.5 w-3.5 accent-[#6E1E24]"
                  />
                  <span>{PATH_BOOKING_STATUS_LABELS[status]}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* 4. Customizable Columns */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#231A15]">
              {copy.columnsLabel} ({selectedColumns.length}/{PATH_BOOKING_PDF_COLUMNS.length})
            </p>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() =>
                  setOptions((p) => ({
                    ...p,
                    columns: PATH_BOOKING_PDF_COLUMNS.map((c) => c.key),
                  }))
                }
                className="text-maroon hover:underline"
              >
                {copy.selectAllCols}
              </button>
              <span aria-hidden="true" className="text-stone-300">·</span>
              <button
                type="button"
                onClick={() =>
                  setOptions((p) => ({
                    ...p,
                    columns: ['date', 'time', 'familyName', 'mobile', 'status'],
                  }))
                }
                className="text-[#6E5A4C] hover:text-maroon hover:underline"
              >
                {copy.minCols}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {PATH_BOOKING_PDF_COLUMNS.map((col) => {
              const checked = options.columns.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggleColumn(col.key)}
                  aria-pressed={checked}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                    checked
                      ? 'border-maroon/50 bg-[#FAF5EA] text-[#231A15]'
                      : 'border-[#E6DED2] bg-white text-[#6E5A4C] hover:border-[#C8B69E]'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-maroon bg-maroon text-[#FFF9EC]'
                        : 'border-stone-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                  </span>
                  <span className="truncate">{col.label[language]}</span>
                </button>
              );
            })}
          </div>
          {selectedColumns.length === 0 && (
            <p className="text-xs font-medium text-red-700">{copy.noColsWarning}</p>
          )}
        </div>

        {/* 5. Layout Orientation, Theme & Toggles */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#EAE2D3] bg-[#FAF6EE] p-3.5 sm:grid-cols-2">
          <div className="space-y-2.5">
            <p className="font-semibold text-[#231A15]">{copy.layoutLabel}</p>
            <div className="flex gap-2">
              {(['landscape', 'portrait'] as const).map((orient) => {
                const active = options.orientation === orient;
                return (
                  <button
                    key={orient}
                    type="button"
                    onClick={() => setOptions((p) => ({ ...p, orientation: orient }))}
                    className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-maroon bg-maroon text-[#FFF9EC]'
                        : 'border-[#DFD0B2] bg-white text-[#473B31]'
                    }`}
                  >
                    {orient === 'landscape' ? copy.landscape : copy.portrait}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(PATH_BOOKING_PDF_THEMES) as PathBookingPdfThemeKey[]).map((key) => {
                const t = PATH_BOOKING_PDF_THEMES[key];
                const active = options.theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOptions((p) => ({ ...p, theme: key }))}
                    data-testid={`pdf-theme-${key}`}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'border-maroon bg-white text-[#231A15] shadow-sm'
                        : 'border-[#DFD0B2] bg-white/70 text-[#5E5044] hover:bg-white'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: t.primaryHex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t.label[language]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-[#231A15]">{copy.optionsLabel}</p>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#473B31]">
              <input
                type="checkbox"
                checked={options.includeSummary}
                onChange={(e) => setOptions((p) => ({ ...p, includeSummary: e.target.checked }))}
                className="h-4 w-4 accent-[#6E1E24]"
              />
              <span>{copy.includeSummary}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#473B31]">
              <input
                type="checkbox"
                checked={options.includeFilterMeta}
                onChange={(e) => setOptions((p) => ({ ...p, includeFilterMeta: e.target.checked }))}
                className="h-4 w-4 accent-[#6E1E24]"
              />
              <span>{copy.includeFilterMeta}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#473B31]">
              <input
                type="checkbox"
                checked={options.includeDisclaimer}
                onChange={(e) => setOptions((p) => ({ ...p, includeDisclaimer: e.target.checked }))}
                className="h-4 w-4 accent-[#6E1E24]"
              />
              <span>{copy.includeDisclaimer}</span>
            </label>
          </div>
        </div>

        {/* 6. Live Preview */}
        <div className="space-y-2 rounded-xl border border-[#E5DDD1] bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 font-semibold text-[#231A15]">
              <FileText className="h-4 w-4 text-maroon" aria-hidden="true" />
              <span>{copy.previewHeading}</span>
            </p>
            <p
              data-testid="pdf-export-match-count"
              className="text-xs font-semibold text-[#6E5A4C] tabular-nums"
            >
              {matchingBookings.length} {copy.matchingLabel} · {summary.totalParticipants}{' '}
              {copy.participantsLabel}
            </p>
          </div>

          {matchingBookings.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#DFD0B2] bg-[#FAF6EE] px-3 py-4 text-center text-xs text-[#6E5A4C]">
              {copy.emptyPreview}
            </p>
          ) : selectedColumns.length === 0 ? (
            <p className="rounded-lg border border-dashed border-red-200 bg-red-50 px-3 py-4 text-center text-xs text-red-800">
              {copy.noColsWarning}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#EAE2D3]">
              <table className="w-full min-w-[420px] border-collapse text-left text-[11px]">
                <thead
                  className="text-[#FFF9EC]"
                  style={{ backgroundColor: PATH_BOOKING_PDF_THEMES[options.theme].primaryHex }}
                >
                  <tr>
                    {selectedColumns.map((col) => (
                      <th key={col.key} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                        {col.pdfHeader}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((booking, idx) => (
                    <tr
                      key={booking.id}
                      className={idx % 2 === 1 ? 'bg-[#FAF6EE]' : 'bg-white'}
                    >
                      {selectedColumns.map((col) => (
                        <td
                          key={col.key}
                          className="max-w-[160px] truncate border-t border-[#EAE2D3] px-2 py-1.5 text-[#231A15]"
                        >
                          {formatBookingCellValue(booking, col.key)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {matchingBookings.length > previewRows.length && (
                <p className="border-t border-[#EAE2D3] bg-[#FAF6EE] px-2.5 py-1 text-center text-[10.5px] text-[#6E5A4C]">
                  + आणखी {matchingBookings.length - previewRows.length} नोंदी PDF मध्ये समाविष्ट असतील
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {error}
          </p>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE2D3] pt-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DFD0B2] bg-white px-3 py-2 text-xs font-semibold text-[#5E5044] hover:bg-[#FAF6EE]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.resetLabel}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center rounded-xl border border-[#DFD0B2] bg-white px-4 py-2 text-xs font-semibold text-[#473B31] hover:bg-[#FAF6EE]"
            >
              {copy.cancelLabel}
            </button>
            <button
              type="button"
              disabled={!canDownload}
              data-testid="pdf-export-download-btn"
              onClick={() => void handleExport()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-maroon px-4 py-2 text-xs font-bold text-[#FFF9EC] shadow-sm transition hover:bg-maroon-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? copy.generatingLabel : copy.downloadLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
