import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import notoFontUrl from '../assets/fonts/NotoSansDevanagari-Regular.ttf?url';
import type { Program } from '../types/Transaction';
import {
  DEFAULT_PANCHANG_LOCATION,
  PANCHANG_CATEGORY_META,
  formatMarathiDisplayDate,
  type PanchangEntry,
} from '../utils/marathiCalendar';
import {
  UNIFIED_CATEGORY_META_MAP,
  formatEventDateRangeMarathi,
  resolveProgramCategory,
} from '../utils/eventCalendarSync';

let cachedFontBase64: string | null = null;

async function ensureDevanagariFont(doc: jsPDF): Promise<boolean> {
  try {
    if (!cachedFontBase64) {
      const res = await fetch(notoFontUrl);
      if (!res.ok) return false;
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      cachedFontBase64 = btoa(binary);
    }
    doc.addFileToVFS('NotoSansDevanagari-Regular.ttf', cachedFontBase64);
    doc.addFont('NotoSansDevanagari-Regular.ttf', 'NotoDevanagari', 'normal');
    doc.setFont('NotoDevanagari', 'normal');
    return true;
  } catch {
    return false;
  }
}

export interface CalendarPdfExportOptions {
  monthLabel: string;
  year: number;
  marathiMonthsLabel: string;
  programs: Program[];
  panchangEntries: PanchangEntry[];
}

export async function exportMandalCalendarPdf(
  options: CalendarPdfExportOptions
): Promise<{ fileName: string; rowCount: number }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hasFont = await ensureDevanagariFont(doc);
  const fontFamily = hasFont ? 'NotoDevanagari' : 'helvetica';

  // Header band
  doc.setFillColor(122, 35, 29);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 249, 236);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(15);
  doc.text('Shri Sundarkand Mandal, Urjanagar', 14, 11);
  doc.setFontSize(10.5);
  doc.text(
    `${options.monthLabel} ${options.year}  |  ${options.marathiMonthsLabel || 'Marathi Panchang'}  |  ${DEFAULT_PANCHANG_LOCATION}`,
    14,
    19
  );

  doc.setTextColor(80, 50, 30);
  doc.setFontSize(9.5);
  doc.text(`Mandal Events: ${options.programs.length}  |  Panchang & Festivals: ${options.panchangEntries.length}`, 14, 33);

  const eventRows = options.programs
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => [
      formatEventDateRangeMarathi(p.date, p.endDate),
      UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(p)].label,
      p.titleEn ? `${p.name} (${p.titleEn})` : p.name,
      [p.eventTime, p.location].filter(Boolean).join(' · ') || '-',
    ]);

  const panchangRows = options.panchangEntries
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [
      formatMarathiDisplayDate(e.date),
      PANCHANG_CATEGORY_META[e.category].label,
      e.title,
      [e.marathiMonth, e.tithi, e.moonriseIst ? `Moonrise: ${e.moonriseIst}` : '']
        .filter(Boolean)
        .join(' · ') || '-',
    ]);

  const combinedRows = [...eventRows, ...panchangRows];
  if (combinedRows.length === 0) {
    combinedRows.push(['-', '-', 'No events or panchang records for this month.', '-']);
  }

  autoTable(doc, {
    startY: 37,
    head: [['Date', 'Category', 'Title', 'Details / Time / Venue']],
    body: combinedRows,
    styles: {
      font: fontFamily,
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [45, 35, 25],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [200, 90, 23],
      textColor: [255, 255, 255],
      font: fontFamily,
      fontStyle: 'normal',
    },
    alternateRowStyles: {
      fillColor: [255, 250, 240],
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 34 },
      2: { cellWidth: 56 },
      3: { cellWidth: 58 },
    },
  });

  const fileName = `mandal-calendar-${options.year}-${options.monthLabel.replace(/\s+/g, '-')}.pdf`;
  doc.save(fileName);
  return { fileName, rowCount: combinedRows.length };
}
