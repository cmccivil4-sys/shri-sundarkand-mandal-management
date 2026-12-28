// src/services/exportService.ts
import type { ExcelWorksheetInput } from '../utils/xlsxExport';
import { downloadBlobFile } from '../utils/mobileDownload';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import notoFontUrl from '../assets/fonts/NotoSansDevanagari-Regular.ttf?url';
import { formatMonthName } from '../utils/date';
import {
  getAllHistoricalMonthlyRecords,
  getAllProgramSummaries,
  getConsolidatedSummary,
  getRegularSummary,
  MonthScopedSummary,
} from './calculationService';
import { getPrograms } from './programService';
import { getMembers } from './memberService';
import { getSettings } from './settingsService';
import { getItem } from './storage';
import { ExpenseTransaction, IncomeTransaction, MandalSettings, Program, Summary } from '../types/Transaction';
import {
  ACCOUNTING_DEPARTMENTS,
  getDepartmentLabel,
  getDepartmentShortLabel,
  resolveTransactionDepartment,
  summarizeByDepartment,
} from '../utils/departments';
import type { MemberContributionReport } from '../utils/memberContributions';

export interface PdfExportResult {
  success: boolean;
  fileName?: string;
  pageCount?: number;
  error?: string;
}

const DEVANAGARI_OR_RUPEE_RE = /[\u0900-\u097F₹]/;
const PT_TO_MM = 25.4 / 72;
const MM_TO_PX_96 = 96 / 25.4;
const CANVAS_SCALE = 4; // 384 DPI crisp rendering for Devanagari text

let cachedFontBase64: string | null = null;
let browserFontLoaded = false;

export function containsComplexScript(text: string): boolean {
  return DEVANAGARI_OR_RUPEE_RE.test(text);
}

export function formatCurrencyINR(amount: number, symbol = '₹'): string {
  const absFormatted = Math.abs(amount).toLocaleString('mr-IN');
  return amount < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

function formatDateMarathi(dateInput?: string | Date): string {
  if (!dateInput) return new Date().toLocaleDateString('mr-IN');
  if (dateInput instanceof Date) return dateInput.toLocaleDateString('mr-IN');
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const parsed = new Date(dateInput);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('mr-IN', { timeZone: 'UTC' });
    }
  }
  return dateInput;
}

function getPaymentModeLabel(mode: string): string {
  if (mode === 'CASH') return 'रोख (CASH)';
  if (mode === 'BANK') return 'बँक (BANK)';
  if (mode === 'UPI') return 'UPI';
  return mode;
}

function getProgramStatusLabel(status: string): string {
  if (status === 'PLANNED') return 'योजनाबद्ध';
  if (status === 'ONGOING') return 'सध्या चालू';
  if (status === 'COMPLETED') return 'पूर्ण';
  return status;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function ensurePdfFontsLoaded(doc: jsPDF, fontBase64Override?: string): Promise<void> {
  if (fontBase64Override) {
    cachedFontBase64 = fontBase64Override;
  }

  // 1. Load font into browser FontFace registry for accurate HarfBuzz Devanagari shaping on Canvas
  if (typeof window !== 'undefined' && typeof FontFace !== 'undefined' && typeof document !== 'undefined' && !browserFontLoaded) {
    try {
      const face = new FontFace('NotoSansDevanagariPDF', `url(${notoFontUrl})`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      await document.fonts.ready;
      browserFontLoaded = true;
    } catch (e) {
      console.warn('Browser FontFace load warning (falling back to @fontsource CSS font):', e);
    }
  }

  // 2. Register NotoSansDevanagari TTF in jsPDF VFS (used for ASCII/fallback & font embedding)
  if (!cachedFontBase64 && typeof fetch !== 'undefined' && notoFontUrl) {
    try {
      const res = await fetch(notoFontUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        cachedFontBase64 = arrayBufferToBase64(buf);
      }
    } catch (e) {
      console.warn('Could not fetch NotoSansDevanagari TTF for jsPDF VFS:', e);
    }
  }

  if (cachedFontBase64) {
    doc.addFileToVFS('NotoSansDevanagari-Regular.ttf', cachedFontBase64);
    doc.addFont('NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari', 'normal');
    doc.addFont('NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari', 'bold');
    doc.setFont('NotoSansDevanagari', 'normal');
  }
}

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  return canvas.getContext('2d');
}

function buildCanvasFontString(fontSizePt: number, bold: boolean): string {
  const px = fontSizePt * (96 / 72);
  return `${bold ? '700' : '400'} ${px}px "NotoSansDevanagariPDF", "Noto Sans Devanagari", sans-serif`;
}

function wrapTextForPdf(
  text: string,
  maxWidthMm: number,
  fontSizePt: number,
  bold = false
): string[] {
  const clean = String(text ?? '');
  if (!clean) return [''];
  const ctx = getMeasureContext();
  if (!ctx) {
    // Simple character-based fallback when DOM canvas is unavailable
    const approxCharPerMm = 2.6 / (fontSizePt / 9);
    const maxChars = Math.max(8, Math.floor(maxWidthMm * approxCharPerMm));
    const lines: string[] = [];
    for (const para of clean.split('\n')) {
      const words = para.split(/\s+/);
      let line = '';
      for (const w of words) {
        const candidate = line ? `${line} ${w}` : w;
        if (candidate.length > maxChars && line) {
          lines.push(line);
          line = w;
        } else {
          line = candidate;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  ctx.font = buildCanvasFontString(fontSizePt, bold);
  const maxWidthPx = Math.max(12, maxWidthMm * MM_TO_PX_96);
  const lines: string[] = [];

  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidthPx || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
}

function renderTextCanvas(
  text: string,
  fontSizePt: number,
  options?: { bold?: boolean; color?: string }
): { dataUrl: string; widthMm: number; heightMm: number } | null {
  if (typeof document === 'undefined') return null;
  const str = String(text ?? '');
  if (!str) return null;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bold = options?.bold ?? false;
  const color = options?.color ?? '#111827';
  const fontPx = fontSizePt * (96 / 72);
  const fontStr = `${bold ? '700' : '400'} ${fontPx}px "NotoSansDevanagariPDF", "Noto Sans Devanagari", sans-serif`;

  ctx.font = fontStr;
  const metrics = ctx.measureText(str);
  const textWidthPx = Math.max(1, Math.ceil(metrics.width));
  const ascentPx = metrics.actualBoundingBoxAscent || fontPx * 0.85;
  const descentPx = metrics.actualBoundingBoxDescent || fontPx * 0.3;
  const padX = 2;
  const padY = 2;
  const logicalW = textWidthPx + padX * 2;
  const logicalH = Math.ceil(ascentPx + descentPx + padY * 2);

  canvas.width = Math.max(1, Math.ceil(logicalW * CANVAS_SCALE));
  canvas.height = Math.max(1, Math.ceil(logicalH * CANVAS_SCALE));

  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  ctx.font = fontStr;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, padX, padY + ascentPx);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: logicalW / MM_TO_PX_96,
    heightMm: logicalH / MM_TO_PX_96,
  };
}

function rgbToHex(color: unknown): string {
  if (Array.isArray(color) && color.length >= 3) {
    const [r, g, b] = color;
    const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }
  if (typeof color === 'number') {
    const hex = Math.max(0, Math.min(255, Math.round(color))).toString(16).padStart(2, '0');
    return `#${hex}${hex}${hex}`;
  }
  if (typeof color === 'string') return color;
  return '#111827';
}

function drawMixedFallbackLine(
  doc: jsPDF,
  line: string,
  xMm: number,
  baselineY: number,
  options: { fontSize: number; bold: boolean; color: string; align: 'left' | 'center' | 'right' }
): void {
  const { fontSize, bold, color, align } = options;
  doc.setFontSize(fontSize);
  doc.setTextColor(color);

  if (!cachedFontBase64) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.text(line, xMm, baselineY, { align });
    return;
  }

  // Split into Devanagari/Rupee runs vs ASCII/Latin runs so missing Latin glyphs in NotoSansDevanagari TTF use helvetica
  const segments = line.match(/[\u0900-\u097F₹]+|[^\u0900-\u097F₹]+/g) || [line];
  if (segments.length === 1) {
    const isComplex = containsComplexScript(segments[0]);
    doc.setFont(isComplex ? 'NotoSansDevanagari' : 'helvetica', isComplex ? 'normal' : (bold ? 'bold' : 'normal'));
    doc.text(line, xMm, baselineY, { align });
    return;
  }

  const widths = segments.map((seg) => {
    const isComplex = containsComplexScript(seg);
    doc.setFont(isComplex ? 'NotoSansDevanagari' : 'helvetica', isComplex ? 'normal' : (bold ? 'bold' : 'normal'));
    return doc.getTextWidth(seg);
  });
  const totalW = widths.reduce((a, b) => a + b, 0);

  let cursorX = xMm;
  if (align === 'center') cursorX = xMm - totalW / 2;
  else if (align === 'right') cursorX = xMm - totalW;

  segments.forEach((seg, i) => {
    const isComplex = containsComplexScript(seg);
    doc.setFont(isComplex ? 'NotoSansDevanagari' : 'helvetica', isComplex ? 'normal' : (bold ? 'bold' : 'normal'));
    doc.text(seg, cursorX, baselineY);
    cursorX += widths[i];
  });
}

/**
 * Draws text onto jsPDF. Uses high-DPI shaped Canvas rendering in browser for
 * Devanagari / Rupee symbols so OpenType conjuncts and matras render accurately.
 */
function drawPdfText(
  doc: jsPDF,
  text: string,
  xMm: number,
  yMm: number,
  options?: {
    fontSize?: number;
    bold?: boolean;
    color?: string;
    align?: 'left' | 'center' | 'right';
    maxWidthMm?: number;
  }
): number {
  const fontSize = options?.fontSize ?? 10;
  const bold = options?.bold ?? false;
  const color = options?.color ?? '#111827';
  const align = options?.align ?? 'left';
  const lineHeightMm = fontSize * PT_TO_MM * 1.35;

  const lines = options?.maxWidthMm
    ? wrapTextForPdf(text, options.maxWidthMm, fontSize, bold)
    : String(text).split('\n');

  let cursorY = yMm;
  for (const line of lines) {
    const rendered =
      containsComplexScript(line) && typeof document !== 'undefined'
        ? renderTextCanvas(line, fontSize, { bold, color })
        : null;

    if (rendered) {
      let drawX = xMm;
      if (align === 'center') drawX = xMm - rendered.widthMm / 2;
      else if (align === 'right') drawX = xMm - rendered.widthMm;
      // Offset upward from baseline so yMm aligns cleanly like doc.text()
      const drawY = cursorY - rendered.heightMm * 0.78;
      doc.addImage(rendered.dataUrl, 'PNG', drawX, drawY, rendered.widthMm, rendered.heightMm);
    } else {
      drawMixedFallbackLine(doc, line, xMm, cursorY, { fontSize, bold, color, align });
    }
    cursorY += lineHeightMm;
  }

  return cursorY;
}

function addAutoTableWithMarathi(
  doc: jsPDF,
  config: {
    startY: number;
    head: string[][];
    body: string[][];
    columnWidths?: Record<number, number>;
    columnAligns?: Record<number, 'left' | 'center' | 'right'>;
    headFillColor?: [number, number, number];
    fontSize?: number;
  }
): number {
  const fontSize = config.fontSize ?? 8.5;
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;
  const colCount = config.head[0]?.length || 1;

  const columnStyles: Record<number, any> = {};
  for (let i = 0; i < colCount; i++) {
    columnStyles[i] = {
      ...(config.columnWidths?.[i] ? { cellWidth: config.columnWidths[i] } : {}),
      ...(config.columnAligns?.[i] ? { halign: config.columnAligns[i] } : {}),
    };
  }

  // Pre-wrap Devanagari cell text using Canvas metrics so autoTable allocates accurate heights
  const defaultColW = usableWidth / colCount;
  const wrappedBody = config.body.map((row) =>
    row.map((cell, colIdx) => {
      const str = String(cell ?? '');
      if (!containsComplexScript(str)) return str;
      const colW = (config.columnWidths?.[colIdx] ?? defaultColW) - 4;
      return wrapTextForPdf(str, colW, fontSize, false).join('\n');
    })
  );

  const wrappedHead = config.head.map((row) =>
    row.map((cell, colIdx) => {
      const str = String(cell ?? '');
      if (!containsComplexScript(str)) return str;
      const colW = (config.columnWidths?.[colIdx] ?? defaultColW) - 4;
      return wrapTextForPdf(str, colW, fontSize, true).join('\n');
    })
  );

  autoTable(doc, {
    startY: config.startY,
    margin: { left: marginX, right: marginX, top: 14, bottom: 16 },
    head: wrappedHead,
    body: wrappedBody,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontStyle: 'normal',
      fontSize,
      cellPadding: 2.2,
      lineColor: [209, 213, 219],
      lineWidth: 0.2,
      textColor: [31, 41, 55],
      valign: 'middle',
    },
    headStyles: {
      font: 'helvetica',
      fontStyle: 'bold',
      fillColor: config.headFillColor ?? [11, 102, 35], // #0B6623 forest
      textColor: [255, 255, 255],
      fontSize,
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    columnStyles,
    willDrawCell: (data) => {
      const lines = Array.isArray(data.cell.text) ? data.cell.text : [String(data.cell.text ?? '')];
      if (lines.some((l) => containsComplexScript(String(l)))) {
        (data.cell as any).__marathiLines = [...lines];
        data.cell.text = [];
      }
    },
    didDrawCell: (data) => {
      const marathiLines: string[] | undefined = (data.cell as any).__marathiLines;
      if (!marathiLines || marathiLines.length === 0) return;

      const cellFontSize = data.cell.styles.fontSize || fontSize;
      const isBold = data.cell.styles.fontStyle === 'bold' || data.section === 'head';
      const color = rgbToHex(data.cell.styles.textColor);
      const halign = (data.cell.styles.halign || 'left') as 'left' | 'center' | 'right';
      const padLeft = data.cell.padding('left');
      const padRight = data.cell.padding('right');
      const lineStepMm = cellFontSize * PT_TO_MM * 1.25;
      const totalBlockH = marathiLines.length * lineStepMm;

      let startY = data.cell.y + Math.max(data.cell.padding('top'), (data.cell.height - totalBlockH) / 2);

      for (const line of marathiLines) {
        if (!line) {
          startY += lineStepMm;
          continue;
        }
        const rendered = renderTextCanvas(line, cellFontSize, { bold: isBold, color });
        if (rendered) {
          const maxAllowedW = Math.max(2, data.cell.width - padLeft - padRight);
          const scaleRatio = rendered.widthMm > maxAllowedW ? maxAllowedW / rendered.widthMm : 1;
          const w = rendered.widthMm * scaleRatio;
          const h = rendered.heightMm * scaleRatio;

          let drawX = data.cell.x + padLeft;
          if (halign === 'right') {
            drawX = data.cell.x + data.cell.width - padRight - w;
          } else if (halign === 'center') {
            drawX = data.cell.x + (data.cell.width - w) / 2;
          }

          doc.addImage(rendered.dataUrl, 'PNG', drawX, startY, w, h);
        } else {
          // Non-DOM fallback with mixed-script segment font switching
          const textX =
            halign === 'right'
              ? data.cell.x + data.cell.width - padRight
              : halign === 'center'
                ? data.cell.x + data.cell.width / 2
                : data.cell.x + padLeft;
          drawMixedFallbackLine(doc, line, textX, startY + cellFontSize * PT_TO_MM, {
            fontSize: cellFontSize,
            bold: isBold,
            color,
            align: halign,
          });
        }
        startY += lineStepMm;
      }
    },
  });

  return ((doc as any).lastAutoTable?.finalY as number) ?? config.startY + 10;
}

function addPageFooters(doc: jsPDF, mandalName: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(229, 231, 235);
    doc.line(12, pageHeight - 11, pageWidth - 12, pageHeight - 11);
    drawPdfText(doc, mandalName, 12, pageHeight - 6, {
      fontSize: 8,
      color: '#6B7280',
      align: 'left',
    });
    drawPdfText(
      doc,
      `पृष्ठ ${i.toLocaleString('mr-IN')} / ${totalPages.toLocaleString('mr-IN')}`,
      pageWidth - 12,
      pageHeight - 6,
      { fontSize: 8, color: '#6B7280', align: 'right' }
    );
  }
}

function ensureSpace(doc: jsPDF, cursorY: number, neededMm: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (cursorY + neededMm > pageHeight - 18) {
    doc.addPage();
    return 16;
  }
  return cursorY;
}

function drawExecutiveHeader(
  doc: jsPDF,
  settings: MandalSettings,
  reportTitle: string,
  periodSubtitle: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;

  // Top devotional maroon accent band + subtle gold line
  doc.setFillColor(107, 29, 29);
  doc.rect(0, 0, pageWidth, 4, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 4, pageWidth, 1.2, 'F');

  let y = 12;
  y = drawPdfText(doc, settings.mandalName || 'श्री सुंदरकांड मंडळ', marginX, y, {
    fontSize: 16.5,
    bold: true,
    color: '#6B1D1D',
    maxWidthMm: pageWidth - marginX * 2,
  });

  const subMetaParts: string[] = [];
  if (settings.registrationNumber) subMetaParts.push(`नोंदणी क्र.: ${settings.registrationNumber}`);
  if (settings.address) subMetaParts.push(settings.address);
  if (subMetaParts.length > 0) {
    y = drawPdfText(doc, subMetaParts.join(' | '), marginX, y, {
      fontSize: 8.5,
      color: '#4B5563',
      maxWidthMm: pageWidth - marginX * 2,
    });
  }

  y = drawPdfText(doc, reportTitle, marginX, y + 1.5, {
    fontSize: 12.5,
    bold: true,
    color: '#0B6623',
    maxWidthMm: pageWidth - marginX * 2,
  });

  y = drawPdfText(
    doc,
    `${periodSubtitle}   |   निर्मिती दिनांक: ${formatDateMarathi(new Date())}`,
    marginX,
    y,
    { fontSize: 8.5, color: '#6B7280', maxWidthMm: pageWidth - marginX * 2 }
  );

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.6);
  doc.line(marginX, y + 1.5, pageWidth - marginX, y + 1.5);
  return y + 7;
}

function drawKpiCards(
  doc: jsPDF,
  startY: number,
  cards: ReadonlyArray<{ label: string; value: string; accentRgb: [number, number, number]; valueColor: string }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const gap = 3.5;
  const totalWidth = pageWidth - marginX * 2;
  const cardWidth = (totalWidth - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 16;

  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardWidth + gap);
    doc.setFillColor(253, 250, 243);
    doc.setDrawColor(229, 217, 189);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFillColor(card.accentRgb[0], card.accentRgb[1], card.accentRgb[2]);
    doc.rect(x, startY + 1.5, 1.6, cardHeight - 3, 'F');

    drawPdfText(doc, card.label, x + 3.5, startY + 5.2, {
      fontSize: 7.5,
      color: '#57534E',
      maxWidthMm: cardWidth - 5,
    });
    drawPdfText(doc, card.value, x + 3.5, startY + 11.8, {
      fontSize: 10.5,
      bold: true,
      color: card.valueColor,
      maxWidthMm: cardWidth - 5,
    });
  });

  return startY + cardHeight + 6;
}

/**
 * Build Monthly Report PDF (KPI Cards, Scope Split incl. Closed Programs,
 * Five-Department Summary, Payment Modes, Program-wise & Transaction Details).
 */
export async function buildMonthlyReportPdfDoc(
  selectedMonthKey: string,
  monthData: MonthScopedSummary,
  programs: Program[],
  options?: { fontBase64Override?: string; settingsOverride?: MandalSettings }
): Promise<jsPDF> {
  const settings = options?.settingsOverride ?? getSettings();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await ensurePdfFontsLoaded(doc, options?.fontBase64Override);

  const marginX = 12;
  const sym = settings.currencySymbol;
  let y = drawExecutiveHeader(
    doc,
    settings,
    `मासिक आर्थिक सारांश अहवाल`,
    `कालावधी: ${formatMonthName(selectedMonthKey)} (${selectedMonthKey})`
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'एकूण जमा (Approved Income)',
      value: formatCurrencyINR(monthData.consolidated.totalIncome, sym),
      accentRgb: [11, 102, 35],
      valueColor: '#0B6623',
    },
    {
      label: 'एकूण खर्च (Approved Expense)',
      value: formatCurrencyINR(monthData.consolidated.totalExpense, sym),
      accentRgb: [185, 28, 28],
      valueColor: '#B91C1C',
    },
    {
      label: 'निव्वळ शिल्लक (Net Balance)',
      value: formatCurrencyINR(monthData.consolidated.balance, sym),
      accentRgb: [30, 64, 175],
      valueColor: '#1E40AF',
    },
  ]);

  // Section 1: Monthly Summary Table (Regular + Active Programs + Closed Programs + Consolidated)
  y = drawPdfText(doc, '१. मासिक जमा-खर्च व एकत्रित सारांश', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  const closedProgram = (monthData as any).closedProgram as
    | { totalIncome: number; totalExpense: number; balance: number; activeCount: number; pendingCount?: number; rejectedCount?: number; cancelledCount: number }
    | undefined;

  const fmtCounts = (s: { activeCount: number; pendingCount?: number; rejectedCount?: number; cancelledCount: number }) =>
    `${s.activeCount.toLocaleString('mr-IN')} मंजूर / ${Number(s.pendingCount ?? 0).toLocaleString('mr-IN')} प्रलंबित / ${Number(s.rejectedCount ?? 0).toLocaleString('mr-IN')} नामंजूर / ${s.cancelledCount.toLocaleString('mr-IN')} रद्द`;

  const summaryRows: string[][] = [
    [
      'नियमित मंडळ हिशोब',
      formatCurrencyINR(monthData.regular.totalIncome, sym),
      formatCurrencyINR(monthData.regular.totalExpense, sym),
      formatCurrencyINR(monthData.regular.balance, sym),
      fmtCounts(monthData.regular as any),
    ],
    [
      closedProgram ? 'कार्यक्रम (नवीन / सक्रिय)' : 'कार्यक्रम / सण विभाग',
      formatCurrencyINR(monthData.program.totalIncome, sym),
      formatCurrencyINR(monthData.program.totalExpense, sym),
      formatCurrencyINR(monthData.program.balance, sym),
      fmtCounts(monthData.program as any),
    ],
  ];

  if (closedProgram) {
    summaryRows.push([
      'बंद कार्यक्रम (ऐतिहासिक)',
      formatCurrencyINR(closedProgram.totalIncome, sym),
      formatCurrencyINR(closedProgram.totalExpense, sym),
      formatCurrencyINR(closedProgram.balance, sym),
      fmtCounts(closedProgram),
    ]);
  }

  summaryRows.push([
    'एकूण एकत्रित सारांश (संघटित)',
    formatCurrencyINR(monthData.consolidated.totalIncome, sym),
    formatCurrencyINR(monthData.consolidated.totalExpense, sym),
    formatCurrencyINR(monthData.consolidated.balance, sym),
    fmtCounts(monthData.consolidated as any),
  ]);

  y = addAutoTableWithMarathi(doc, {
    startY: y,
    head: [['विभाग', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक', 'व्यवहार संख्या']],
    body: summaryRows,
    columnWidths: { 0: 54, 1: 32, 2: 32, 3: 32, 4: 36 },
    columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right', 4: 'center' },
    headFillColor: [107, 29, 29],
  });
  y += 6;

  // Section 2: Five-Department Breakdown
  const deptSummary =
    (monthData as any).byDepartment ??
    summarizeByDepartment(
      monthData.transactions.map((tx) => ({
        txType: (tx as any).txType ?? ((tx as IncomeTransaction).receiptRequired !== undefined ? 'INCOME' : 'EXPENSE'),
        amount: tx.amount,
        paymentMode: tx.paymentMode,
        scope: tx.scope,
        category: tx.category,
        department: tx.department,
        cancelled: tx.cancelled,
        approvalStatus: ((tx as any).approvalStatus ?? 'APPROVED') as 'PENDING' | 'APPROVED' | 'REJECTED',
      }))
    );

  y = ensureSpace(doc, y, 42);
  y = drawPdfText(doc, '२. विभागवार आर्थिक सारांश (पाच विभाग)', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  const deptTableRows: string[][] = ACCOUNTING_DEPARTMENTS.map((dept) => {
    const ds = deptSummary[dept.code];
    return [
      dept.labels.mr,
      formatCurrencyINR(ds.totalIncome, sym),
      formatCurrencyINR(ds.totalExpense, sym),
      formatCurrencyINR(ds.balance, sym),
      `${ds.activeCount.toLocaleString('mr-IN')} / ${ds.pendingCount.toLocaleString('mr-IN')} प्रलंबित`,
    ];
  });

  y = addAutoTableWithMarathi(doc, {
    startY: y,
    head: [['विभाग', 'जमा', 'खर्च', 'शिल्लक', 'सक्रिय / प्रलंबित']],
    body: deptTableRows,
    columnWidths: { 0: 58, 1: 32, 2: 32, 3: 32, 4: 32 },
    columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right', 4: 'center' },
    headFillColor: [11, 102, 35],
  });
  y += 6;

  // Payment Mode Breakdown (if enabled in settings)
  if (settings.includePaymentBreakdownInExport) {
    y = ensureSpace(doc, y, 36);
    y = drawPdfText(doc, 'पेमेंट मोडनुसार सारांश (एकत्रित)', marginX, y, {
      fontSize: 10.5,
      bold: true,
      color: '#111827',
    });
    const pm = monthData.consolidated.byPaymentMode;
    const pmRows: string[][] = (['CASH', 'BANK', 'UPI'] as const).map((mode) => [
      getPaymentModeLabel(mode),
      formatCurrencyINR(pm[mode].income, sym),
      formatCurrencyINR(pm[mode].expense, sym),
      formatCurrencyINR(pm[mode].income - pm[mode].expense, sym),
    ]);
    y = addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['पेमेंट मोड', 'जमा', 'खर्च', 'निव्वळ शिल्लक']],
      body: pmRows,
      columnWidths: { 0: 58, 1: 42, 2: 42, 3: 44 },
      columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right' },
      headFillColor: [55, 65, 81],
    });
    y += 6;
  }

  // Section 2: Program-wise Breakdown for this Month
  const programMap = new Map<string, { name: string; income: number; expense: number; count: number }>();
  monthData.transactions.forEach((tx) => {
    const approvalStatus = (tx as any).approvalStatus ?? 'APPROVED';
    if (tx.scope === 'PROGRAM' && !tx.cancelled && approvalStatus === 'APPROVED') {
      const prog = programs.find((p) => p.id === tx.programId);
      const key = tx.programId || 'unknown';
      const name = prog?.name ?? 'कार्यक्रम';
      const entry = programMap.get(key) ?? { name, income: 0, expense: 0, count: 0 };
      if ((tx as IncomeTransaction).receiptRequired !== undefined) {
        entry.income += tx.amount;
      } else {
        entry.expense += tx.amount;
      }
      entry.count += 1;
      programMap.set(key, entry);
    }
  });

  if (programMap.size > 0) {
    y = ensureSpace(doc, y, 40);
    y = drawPdfText(doc, '३. कार्यक्रमनिहाय जमा-खर्च तपशील', marginX, y, {
      fontSize: 11,
      bold: true,
      color: '#111827',
    });

    const progRows: string[][] = [];
    programMap.forEach((p) => {
      progRows.push([
        p.name,
        formatCurrencyINR(p.income, sym),
        formatCurrencyINR(p.expense, sym),
        formatCurrencyINR(p.income - p.expense, sym),
        p.count.toLocaleString('mr-IN'),
      ]);
    });
    progRows.push([
      'एकूण कार्यक्रम बेरीज',
      formatCurrencyINR(monthData.program.totalIncome + (closedProgram?.totalIncome ?? 0), sym),
      formatCurrencyINR(monthData.program.totalExpense + (closedProgram?.totalExpense ?? 0), sym),
      formatCurrencyINR(monthData.program.balance + (closedProgram?.balance ?? 0), sym),
      (monthData.program.activeCount + (closedProgram?.activeCount ?? 0)).toLocaleString('mr-IN'),
    ]);

    y = addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['कार्यक्रमाचे नाव', 'जमा', 'खर्च', 'शिल्लक', 'सक्रिय नोंदी']],
      body: progRows,
      columnWidths: { 0: 66, 1: 32, 2: 32, 3: 32, 4: 24 },
      columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right', 4: 'center' },
      headFillColor: [107, 33, 168],
    });
    y += 6;
  }

  // Section 4: Detailed Transactions Table
  y = ensureSpace(doc, y, 36);
  y = drawPdfText(doc, '४. व्यवहार तपशील सूची', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  const visibleTxs = settings.showCancelledInReports
    ? monthData.transactions
    : monthData.transactions.filter((t) => !t.cancelled);

  if (visibleTxs.length === 0) {
    drawPdfText(doc, 'या महिन्यासाठी कोणतेही व्यवहार नोंदवलेले नाहीत.', marginX, y + 2, {
      fontSize: 9.5,
      color: '#6B7280',
    });
  } else {
    const txRows: string[][] = visibleTxs.map((tx) => {
      const isIncome = (tx as any).txType
        ? (tx as any).txType === 'INCOME'
        : (tx as IncomeTransaction).receiptRequired !== undefined;
      const deptCode = resolveTransactionDepartment({
        department: tx.department,
        category: tx.category,
        scope: tx.scope,
      });
      const deptShort = getDepartmentShortLabel(deptCode, 'mr');
      const programName =
        tx.scope === 'PROGRAM'
          ? programs.find((p) => p.id === tx.programId)?.name ?? 'कार्यक्रम'
          : deptShort;
      const descWithNotes = tx.cancelled && tx.cancelReason
        ? `${tx.description} (रद्द कारण: ${tx.cancelReason})`
        : tx.description;
      const approvalStatus = (tx as any).approvalStatus ?? 'APPROVED';
      const statusLabel = tx.cancelled ? 'रद्द' : approvalStatus === 'PENDING' ? 'प्रलंबित' : approvalStatus === 'REJECTED' ? 'नामंजूर' : 'मंजूर';
      const refCode = isIncome
        ? (tx as IncomeTransaction).receiptNumber || '-'
        : (tx as ExpenseTransaction).voucherNumber || '-';

      return [
        tx.date,
        isIncome ? 'जमा' : 'खर्च',
        programName,
        tx.category,
        getPaymentModeLabel(tx.paymentMode),
        descWithNotes,
        formatCurrencyINR(tx.amount, sym),
        tx.cancelled ? 'रद्द' : `${statusLabel} (${refCode})`,
      ];
    });

    addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['तारीख', 'प्रकार', 'विभाग / कार्यक्रम', 'वर्ग', 'मोड', 'वर्णन', 'रक्कम', 'स्थिती']],
      body: txRows,
      fontSize: 7.8,
      columnWidths: { 0: 21, 1: 13, 2: 28, 3: 22, 4: 19, 5: 37, 6: 24, 7: 22 },
      columnAligns: { 0: 'left', 1: 'center', 2: 'left', 3: 'left', 4: 'left', 5: 'left', 6: 'right', 7: 'center' },
      headFillColor: [107, 29, 29],
    });
  }

  addPageFooters(doc, settings.mandalName);
  return doc;
}

export async function exportMonthlyReportPdf(
  selectedMonthKey: string,
  monthData: MonthScopedSummary,
  programs: Program[],
  settingsOverride?: MandalSettings
): Promise<PdfExportResult> {
  try {
    const doc = await buildMonthlyReportPdfDoc(selectedMonthKey, monthData, programs, { settingsOverride });
    const fileName = `Report_${selectedMonthKey}.pdf`;
    await downloadBlobFile(doc.output('blob'), fileName);
    return { success: true, fileName, pageCount: doc.getNumberOfPages() };
  } catch (err: any) {
    console.error('Monthly PDF export failed:', err);
    return { success: false, error: err?.message || 'PDF अहवाल तयार करताना त्रुटी आली.' };
  }
}

/**
 * Build All-Time Consolidated & Program-wise PDF Report.
 */
export async function buildConsolidatedReportPdfDoc(options?: {
  fontBase64Override?: string;
}): Promise<jsPDF> {
  const settings = getSettings();
  const regular = getRegularSummary();
  const programSummaries = getAllProgramSummaries();
  const consolidated = getConsolidatedSummary();
  const programs = getPrograms();
  const readyMeta = getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};
  const historicalMonths = getAllHistoricalMonthlyRecords(readyMeta);

  const progLifetime = (Object.values(programSummaries) as Summary[]).reduce(
    (acc, s) => ({
      totalIncome: acc.totalIncome + s.totalIncome,
      totalExpense: acc.totalExpense + s.totalExpense,
      balance: acc.balance + s.balance,
    }),
    { totalIncome: 0, totalExpense: 0, balance: 0 }
  );

  const progLifetimeTotal = {
    totalIncome: consolidated.totalIncome - regular.totalIncome,
    totalExpense: consolidated.totalExpense - regular.totalExpense,
    balance: consolidated.balance - regular.balance,
  };

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await ensurePdfFontsLoaded(doc, options?.fontBase64Override);

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  let y = 14;
  const sym = settings.currencySymbol;

  y = drawPdfText(doc, settings.mandalName, marginX, y, {
    fontSize: 16,
    bold: true,
    color: '#0B6623',
    maxWidthMm: pageWidth - marginX * 2,
  });
  const subMetaParts: string[] = [];
  if (settings.registrationNumber) subMetaParts.push(`नोंदणी क्र.: ${settings.registrationNumber}`);
  if (settings.address) subMetaParts.push(settings.address);
  if (subMetaParts.length > 0) {
    y = drawPdfText(doc, subMetaParts.join(' | '), marginX, y, {
      fontSize: 8.5,
      color: '#4B5563',
      maxWidthMm: pageWidth - marginX * 2,
    });
  }
  y = drawPdfText(doc, 'सर्वकालीन एकत्रित व कार्यक्रमनिहाय आर्थिक अहवाल', marginX, y + 1, {
    fontSize: 12,
    bold: true,
    color: '#1F2937',
  });
  y = drawPdfText(doc, `निर्मिती दिनांक: ${formatDateMarathi(new Date())}`, marginX, y, {
    fontSize: 9,
    color: '#6B7280',
  });

  doc.setDrawColor(11, 102, 35);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // 1. Consolidated Summary
  y = drawPdfText(doc, '१. सर्वकालीन आर्थिक सारांश', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  y = addAutoTableWithMarathi(doc, {
    startY: y,
    head: [['विभाग', 'एकूण जमा', 'एकूण खर्च', 'निव्वळ शिल्लक']],
    body: [
      [
        'नियमित मंडळ हिशोब (सर्वकालीन)',
        formatCurrencyINR(regular.totalIncome, sym),
        formatCurrencyINR(regular.totalExpense, sym),
        formatCurrencyINR(regular.balance, sym),
      ],
      [
        'सर्व कार्यक्रम एकत्रित (सर्वकालीन)',
        formatCurrencyINR(progLifetimeTotal.totalIncome, sym),
        formatCurrencyINR(progLifetimeTotal.totalExpense, sym),
        formatCurrencyINR(progLifetimeTotal.balance, sym),
      ],
      [
        'एकूण संघटित आर्थिक स्थिती',
        formatCurrencyINR(consolidated.totalIncome, sym),
        formatCurrencyINR(consolidated.totalExpense, sym),
        formatCurrencyINR(consolidated.balance, sym),
      ],
    ],
    columnWidths: { 0: 78, 1: 36, 2: 36, 3: 36 },
    columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right' },
  });
  y += 6;

  if (settings.includePaymentBreakdownInExport) {
    y = ensureSpace(doc, y, 36);
    y = drawPdfText(doc, 'पेमेंट मोडनुसार सर्वकालीन विभागणी', marginX, y, {
      fontSize: 10.5,
      bold: true,
      color: '#111827',
    });
    const pm = consolidated.byPaymentMode;
    y = addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['पेमेंट मोड', 'जमा', 'खर्च', 'निव्वळ शिल्लक']],
      body: (['CASH', 'BANK', 'UPI'] as const).map((mode) => [
        getPaymentModeLabel(mode),
        formatCurrencyINR(pm[mode].income, sym),
        formatCurrencyINR(pm[mode].expense, sym),
        formatCurrencyINR(pm[mode].income - pm[mode].expense, sym),
      ]),
      columnWidths: { 0: 78, 1: 36, 2: 36, 3: 36 },
      columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right' },
      headFillColor: [55, 65, 81],
    });
    y += 6;
  }

  // 2. Program-wise Table
  y = ensureSpace(doc, y, 36);
  y = drawPdfText(doc, '२. कार्यक्रमनिहाय सर्वकालीन अहवाल', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  if (programs.length === 0) {
    y = drawPdfText(doc, 'कोणतेही कार्यक्रम नोंदवलेले नाहीत.', marginX, y + 2, {
      fontSize: 9.5,
      color: '#6B7280',
    });
    y += 4;
  } else {
    const progRows = programs.map((p) => {
      const s = programSummaries[p.id] ?? { totalIncome: 0, totalExpense: 0, balance: 0 };
      return [
        p.name,
        p.date,
        getProgramStatusLabel(p.status),
        formatCurrencyINR(s.totalIncome, sym),
        formatCurrencyINR(s.totalExpense, sym),
        formatCurrencyINR(s.balance, sym),
      ];
    });
    progRows.push([
      'एकूण कार्यक्रम बेरीज',
      '-',
      '-',
      formatCurrencyINR(progLifetime.totalIncome, sym),
      formatCurrencyINR(progLifetime.totalExpense, sym),
      formatCurrencyINR(progLifetime.balance, sym),
    ]);

    y = addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['कार्यक्रम', 'तारीख', 'स्थिती', 'जमा', 'खर्च', 'शिल्लक']],
      body: progRows,
      columnWidths: { 0: 54, 1: 22, 2: 24, 3: 28, 4: 28, 5: 30 },
      columnAligns: { 0: 'left', 1: 'left', 2: 'center', 3: 'right', 4: 'right', 5: 'right' },
      headFillColor: [107, 33, 168],
    });
    y += 6;
  }

  // 3. Monthly History
  y = ensureSpace(doc, y, 36);
  y = drawPdfText(doc, '३. मासिक ऐतिहासिक सारांश', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  if (historicalMonths.length === 0) {
    drawPdfText(doc, 'कोणतेही मासिक व्यवहार नोंदवलेले नाहीत.', marginX, y + 2, {
      fontSize: 9.5,
      color: '#6B7280',
    });
  } else {
    const monthRows = historicalMonths.map((m) => [
      formatMonthName(m.monthKey),
      formatCurrencyINR(m.regularIncome, sym),
      formatCurrencyINR(m.regularExpense, sym),
      formatCurrencyINR(m.programIncome, sym),
      formatCurrencyINR(m.programExpense, sym),
      formatCurrencyINR(m.consolidatedBalance, sym),
      `${m.activeCount.toLocaleString('mr-IN')} / ${m.cancelledCount.toLocaleString('mr-IN')}`,
    ]);
    addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['महिना', 'नियमित जमा', 'नियमित खर्च', 'कार्यक्रम जमा', 'कार्यक्रम खर्च', 'एकूण शिल्लक', 'सक्रिय/रद्द']],
      body: monthRows,
      fontSize: 8,
      columnWidths: { 0: 34, 1: 25, 2: 25, 3: 25, 4: 25, 5: 28, 6: 24 },
      columnAligns: { 0: 'left', 1: 'right', 2: 'right', 3: 'right', 4: 'right', 5: 'right', 6: 'center' },
    });
  }

  addPageFooters(doc, settings.mandalName);
  return doc;
}

export async function exportConsolidatedReportPdf(): Promise<PdfExportResult> {
  try {
    const doc = await buildConsolidatedReportPdfDoc();
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `Consolidated_Report_${dateStr}.pdf`;
    await downloadBlobFile(doc.output('blob'), fileName);
    return { success: true, fileName, pageCount: doc.getNumberOfPages() };
  } catch (err: any) {
    console.error('Consolidated PDF export failed:', err);
    return { success: false, error: err?.message || 'एकत्रित PDF अहवाल तयार करताना त्रुटी आली.' };
  }
}

/**
 * Generate Excel (.xlsx) report for the selected month.
 * Preserves Summary, Programs, Transactions sheets with verified calculationService totals.
 */
export function buildMonthlyExcelWorkbook(
  selectedMonthKey: string,
  monthData: MonthScopedSummary,
  programs: Program[]
): ExcelWorksheetInput[] {
  const settings = getSettings();

  // Summary sheet
  const summaryData: any[][] = [
    ['मंडळाचे नाव', settings.mandalName],
    ...(settings.registrationNumber ? [['नोंदणी क्रमांक', settings.registrationNumber]] : []),
    ['महिना/वर्ष', formatMonthName(selectedMonthKey)],
    ['निर्मिती दिनांक', formatDateMarathi(new Date())],
    [],
    ['नियमित जमा-खर्च'],
    ['एकूण जमा', monthData.regular.totalIncome],
    ['एकूण खर्च', monthData.regular.totalExpense],
    ['शिल्लक', monthData.regular.balance],
    ['सक्रिय व्यवहार', monthData.regular.activeCount],
    ['रद्द व्यवहार', monthData.regular.cancelledCount],
  ];

  if (monthData.program.transactionCount > 0) {
    summaryData.push([], ['कार्यक्रम विभाग']);
    summaryData.push(['एकूण जमा', monthData.program.totalIncome]);
    summaryData.push(['एकूण खर्च', monthData.program.totalExpense]);
    summaryData.push(['शिल्लक', monthData.program.balance]);
    summaryData.push(['सक्रिय व्यवहार', monthData.program.activeCount]);
    summaryData.push(['रद्द व्यवहार', monthData.program.cancelledCount]);
  }

  summaryData.push(
    [],
    ['एकूण एकत्रित सारांश (संघटित)'],
    ['एकूण जमा', monthData.consolidated.totalIncome],
    ['एकूण खर्च', monthData.consolidated.totalExpense],
    ['एकूण शिल्लक', monthData.consolidated.balance]
  );

  if (settings.includePaymentBreakdownInExport) {
    const pm = monthData.consolidated.byPaymentMode;
    summaryData.push(
      [],
      ['पेमेंट मोडनुसार विभागणी (एकत्रित)'],
      ['पेमेंट मोड', 'जमा', 'खर्च', 'शिल्लक'],
      ['रोख (CASH)', pm.CASH.income, pm.CASH.expense, pm.CASH.income - pm.CASH.expense],
      ['बँक (BANK)', pm.BANK.income, pm.BANK.expense, pm.BANK.income - pm.BANK.expense],
      ['UPI', pm.UPI.income, pm.UPI.expense, pm.UPI.income - pm.UPI.expense]
    );
  }

  // Programs sheet (per program totals for the month)
  const programRows: any[][] = [];
  const programMap = new Map<string, { name: string; income: number; expense: number; count: number }>();
  monthData.transactions.forEach((tx) => {
    if (tx.scope === 'PROGRAM' && !tx.cancelled) {
      const prog = programs.find((p) => p.id === tx.programId);
      const key = tx.programId || 'unknown';
      const name = prog?.name ?? 'कार्यक्रम';
      const entry = programMap.get(key) ?? { name, income: 0, expense: 0, count: 0 };
      if ((tx as IncomeTransaction).receiptRequired !== undefined) {
        entry.income += tx.amount;
      } else {
        entry.expense += tx.amount;
      }
      entry.count += 1;
      programMap.set(key, entry);
    }
  });
  programRows.push(['कार्यक्रम', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक', 'सक्रिय नोंदी']);
  programMap.forEach((v) => {
    programRows.push([v.name, v.income, v.expense, v.income - v.expense, v.count]);
  });
  if (programMap.size > 0) {
    programRows.push([
      'एकूण कार्यक्रम बेरीज',
      monthData.program.totalIncome,
      monthData.program.totalExpense,
      monthData.program.balance,
      monthData.program.activeCount,
    ]);
  }
  // Transactions sheet
  const visibleTxs = settings.showCancelledInReports
    ? monthData.transactions
    : monthData.transactions.filter((t) => !t.cancelled);

  const txRows: any[][] = [
    ['तारीख', 'प्रकार', 'विभाग', 'कार्यक्रम', 'वर्ग', 'पेमेंट मोड', 'वर्णन', 'रक्कम', 'स्थिती', 'पावती / व्हाउचर क्र.'],
  ];
  visibleTxs.forEach((tx) => {
    const isIncome = (tx as IncomeTransaction).receiptRequired !== undefined;
    const programName =
      tx.scope === 'PROGRAM'
        ? programs.find((p) => p.id === tx.programId)?.name ?? 'कार्यक्रम'
        : 'नियमित';
    const status = tx.cancelled ? `रद्द (${tx.cancelReason || ''})` : 'सक्रिय';
    const refNo = isIncome
      ? (tx as IncomeTransaction).receiptNumber || ''
      : (tx as ExpenseTransaction).voucherNumber || '';
    txRows.push([
      tx.date,
      isIncome ? 'जमा' : 'खर्च',
      tx.scope === 'PROGRAM' ? 'कार्यक्रम' : 'नियमित',
      programName,
      tx.category,
      tx.paymentMode,
      tx.description,
      tx.amount,
      status,
      refNo,
    ]);
  });
  return [
    { name: 'Summary', rows: summaryData },
    { name: 'Programs', rows: programRows },
    { name: 'Transactions', rows: txRows },
  ];
}

export async function exportReportExcel(
  selectedMonthKey: string,
  monthData: MonthScopedSummary,
  programs: Program[]
): Promise<void> {
  const { downloadXlsxWorkbook } = await import('../utils/xlsxExport');
  const sheets = buildMonthlyExcelWorkbook(selectedMonthKey, monthData, programs);
  await downloadXlsxWorkbook(sheets, `Report_${selectedMonthKey}.xlsx`);
}

/**
 * Build & download All-Time Consolidated + Program-wise + Monthly History Excel workbook.
 */
export function buildConsolidatedExcelWorkbook(): ExcelWorksheetInput[] {
  const settings = getSettings();
  const regular = getRegularSummary();
  const programSummaries = getAllProgramSummaries();
  const consolidated = getConsolidatedSummary();
  const programs = getPrograms();
  const readyMeta = getItem<Record<string, boolean>>('regularArchivesMeta') ?? {};
  const historicalMonths = getAllHistoricalMonthlyRecords(readyMeta);

  const progLifetime = (Object.values(programSummaries) as Summary[]).reduce(
    (acc, s) => ({
      totalIncome: acc.totalIncome + s.totalIncome,
      totalExpense: acc.totalExpense + s.totalExpense,
      balance: acc.balance + s.balance,
    }),
    { totalIncome: 0, totalExpense: 0, balance: 0 }
  );

  const progLifetimeTotal = {
    totalIncome: consolidated.totalIncome - regular.totalIncome,
    totalExpense: consolidated.totalExpense - regular.totalExpense,
    balance: consolidated.balance - regular.balance,
  };

  // Sheet 1: Consolidated Summary
  const summaryRows: any[][] = [
    ['मंडळाचे नाव', settings.mandalName],
    ...(settings.registrationNumber ? [['नोंदणी क्रमांक', settings.registrationNumber]] : []),
    ...(settings.address ? [['पत्ता', settings.address]] : []),
    ['अहवाल प्रकार', 'सर्वकालीन एकत्रित व कार्यक्रमनिहाय आर्थिक अहवाल'],
    ['निर्मिती दिनांक', formatDateMarathi(new Date())],
    [],
    ['विभाग', 'एकूण जमा', 'एकूण खर्च', 'निव्वळ शिल्लक'],
    ['नियमित मंडळ हिशोब (सर्वकालीन)', regular.totalIncome, regular.totalExpense, regular.balance],
    ['कार्यक्रम विभाग (सर्वकालीन)', progLifetimeTotal.totalIncome, progLifetimeTotal.totalExpense, progLifetimeTotal.balance],
    ['एकूण संघटित आर्थिक स्थिती', consolidated.totalIncome, consolidated.totalExpense, consolidated.balance],
  ];
  if (settings.includePaymentBreakdownInExport) {
    const pm = consolidated.byPaymentMode;
    summaryRows.push(
      [],
      ['पेमेंट मोडनुसार विभागणी (सर्वकालीन एकत्रित)'],
      ['पेमेंट मोड', 'जमा', 'खर्च', 'निव्वळ शिल्लक'],
      ['रोख (CASH)', pm.CASH.income, pm.CASH.expense, pm.CASH.income - pm.CASH.expense],
      ['बँक (BANK)', pm.BANK.income, pm.BANK.expense, pm.BANK.income - pm.BANK.expense],
      ['UPI', pm.UPI.income, pm.UPI.expense, pm.UPI.income - pm.UPI.expense]
    );
  }
  // Sheet 2: Program-wise Summary
  const progRows: any[][] = [['कार्यक्रम', 'तारीख', 'स्थिती', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक']];
  programs.forEach((p) => {
    const s = programSummaries[p.id] ?? { totalIncome: 0, totalExpense: 0, balance: 0 };
    progRows.push([
      p.name,
      p.date,
      getProgramStatusLabel(p.status),
      s.totalIncome,
      s.totalExpense,
      s.balance,
    ]);
  });
  progRows.push([
    'एकूण कार्यक्रम बेरीज',
    '',
    '',
    progLifetime.totalIncome,
    progLifetime.totalExpense,
    progLifetime.balance,
  ]);
  // Sheet 3: Monthly History
  const monthRows: any[][] = [
    [
      'महिना की',
      'महिना नाव',
      'नियमित जमा',
      'नियमित खर्च',
      'नियमित शिल्लक',
      'कार्यक्रम जमा',
      'कार्यक्रम खर्च',
      'कार्यक्रम शिल्लक',
      'एकूण एकत्रित शिल्लक',
      'सक्रिय नोंदी',
      'रद्द नोंदी',
      'आर्काइव्ह स्थिती',
    ],
  ];
  historicalMonths.forEach((m) => {
    monthRows.push([
      m.monthKey,
      formatMonthName(m.monthKey),
      m.regularIncome,
      m.regularExpense,
      m.regularBalance,
      m.programIncome,
      m.programExpense,
      m.programBalance,
      m.consolidatedBalance,
      m.activeCount,
      m.cancelledCount,
      m.isArchived ? 'पडताळलेले' : 'थेट',
    ]);
  });
  // Sheet 4: Members Directory
  const members = getMembers();
  const memberRows: any[][] = [
    ['नाव', 'पद / भूमिका', 'मोबाईल', 'ईमेल', 'पत्ता', 'नोंदणी तारीख', 'स्थिती', 'टीप'],
  ];
  members.forEach((m) => {
    memberRows.push([
      m.name,
      m.role || 'सदस्य',
      m.phone || '',
      m.email || '',
      m.address || '',
      m.joinedDate || '',
      m.active ? 'सक्रिय' : 'निष्क्रिय',
      m.notes || '',
    ]);
  });
  return [
    { name: 'Consolidated Summary', rows: summaryRows },
    { name: 'Program-wise', rows: progRows },
    { name: 'Monthly History', rows: monthRows },
    { name: 'Members', rows: memberRows },
  ];
}

export async function exportConsolidatedExcel(): Promise<void> {
  const { downloadXlsxWorkbook } = await import('../utils/xlsxExport');
  const sheets = buildConsolidatedExcelWorkbook();
  const dateStr = new Date().toISOString().slice(0, 10);
  await downloadXlsxWorkbook(sheets, `Consolidated_Report_${dateStr}.xlsx`);
}

export function buildMembersExcelWorkbook(): ExcelWorksheetInput[] {
  const settings = getSettings();
  const members = getMembers();
  const rows: any[][] = [
    ['मंडळाचे नाव', settings.mandalName],
    ['अहवाल', 'सभासद निर्देशिका'],
    ['निर्मिती दिनांक', formatDateMarathi(new Date())],
    [],
    ['नाव', 'पद / भूमिका', 'मोबाईल', 'ईमेल', 'पत्ता', 'नोंदणी तारीख', 'स्थिती', 'टीप'],
  ];
  members.forEach((m) => {
    rows.push([
      m.name,
      m.role || 'सदस्य',
      m.phone || '',
      m.email || '',
      m.address || '',
      m.joinedDate || '',
      m.active ? 'सक्रिय' : 'निष्क्रिय',
      m.notes || '',
    ]);
  });
  return [{ name: 'Members', rows }];
}

export async function exportMembersExcel(): Promise<void> {
  const { downloadXlsxWorkbook } = await import('../utils/xlsxExport');
  const sheets = buildMembersExcelWorkbook();
  const dateStr = new Date().toISOString().slice(0, 10);
  await downloadXlsxWorkbook(sheets, `Members_${dateStr}.xlsx`);
}

/**
 * Build Member Contribution Report PDF (Executive Header, KPI Cards,
 * Five-Department Contribution Summary, Contributor Ranking Table & Receipt Log).
 */
export async function buildMemberContributionPdfDoc(
  report: MemberContributionReport,
  options?: { fontBase64Override?: string; settingsOverride?: MandalSettings }
): Promise<jsPDF> {
  const settings = options?.settingsOverride ?? getSettings();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await ensurePdfFontsLoaded(doc, options?.fontBase64Override);

  const marginX = 12;
  const sym = settings.currencySymbol;
  let y = drawExecutiveHeader(
    doc,
    settings,
    'सभासद व देणगीदार योगदान अहवाल',
    `कालावधी: ${report.periodLabel}`
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'एकूण योगदान रक्कम',
      value: formatCurrencyINR(report.grandTotal, sym),
      accentRgb: [11, 102, 35],
      valueColor: '#0B6623',
    },
    {
      label: 'एकूण पावत्या / नोंदी',
      value: report.totalContributions.toLocaleString('mr-IN'),
      accentRgb: [107, 29, 29],
      valueColor: '#6B1D1D',
    },
    {
      label: 'नोंदणीकृत सभासद दाते',
      value: report.matchedMemberCount.toLocaleString('mr-IN'),
      accentRgb: [30, 64, 175],
      valueColor: '#1E40AF',
    },
    {
      label: 'इतर / अनिर्दिष्ट दाते',
      value: (report.unmatchedDonorCount + (report.unspecifiedAmount > 0 ? 1 : 0)).toLocaleString('mr-IN'),
      accentRgb: [180, 83, 9],
      valueColor: '#B45309',
    },
  ]);

  // Section 1: Department-wise Contributions
  y = drawPdfText(doc, '१. विभागवार योगदान सारांश (पाच विभाग)', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  const deptRows: string[][] = ACCOUNTING_DEPARTMENTS.map((dept) => [
    dept.labels.mr,
    formatCurrencyINR(report.byDepartment[dept.code], sym),
    report.grandTotal > 0
      ? `${((report.byDepartment[dept.code] / report.grandTotal) * 100).toFixed(1)}%`
      : '0.0%',
  ]);
  deptRows.push(['एकूण योगदान', formatCurrencyINR(report.grandTotal, sym), '100.0%']);

  y = addAutoTableWithMarathi(doc, {
    startY: y,
    head: [['विभाग', 'एकूण योगदान', 'वाटा (%)']],
    body: deptRows,
    columnWidths: { 0: 100, 1: 50, 2: 36 },
    columnAligns: { 0: 'left', 1: 'right', 2: 'center' },
    headFillColor: [11, 102, 35],
  });
  y += 6;

  // Section 2: Contributor-wise Summary Table
  y = ensureSpace(doc, y, 42);
  y = drawPdfText(doc, '२. सभासद व दातेनिहाय योगदान सारांश', marginX, y, {
    fontSize: 11,
    bold: true,
    color: '#111827',
  });

  if (report.contributors.length === 0) {
    drawPdfText(doc, 'या कालावधीत मंजूर जमा / योगदान नोंदी उपलब्ध नाहीत.', marginX, y + 2, {
      fontSize: 9.5,
      color: '#6B7280',
    });
  } else {
    const contributorRows: string[][] = report.contributors.map((c, idx) => [
      (idx + 1).toLocaleString('mr-IN'),
      c.designation ? `${c.displayName} (${c.designation})` : c.displayName,
      c.isUnspecified ? 'अनिर्दिष्ट' : c.isDirectoryMember ? 'सभासद' : 'इतर दाते',
      c.contributionCount.toLocaleString('mr-IN'),
      formatCurrencyINR(c.byPaymentMode.CASH, sym),
      formatCurrencyINR(c.byPaymentMode.BANK + c.byPaymentMode.UPI, sym),
      formatCurrencyINR(c.totalAmount, sym),
      c.lastDate,
    ]);
    contributorRows.push([
      '-',
      'एकूण बेरीज',
      `${report.contributorCount.toLocaleString('mr-IN')} दाते`,
      report.totalContributions.toLocaleString('mr-IN'),
      formatCurrencyINR(report.byPaymentMode.CASH, sym),
      formatCurrencyINR(report.byPaymentMode.BANK + report.byPaymentMode.UPI, sym),
      formatCurrencyINR(report.grandTotal, sym),
      '-',
    ]);

    y = addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['क्र.', 'नाव व पदनाम', 'स्थिती', 'नोंदी', 'रोख', 'बँक/UPI', 'एकूण योगदान', 'अंतिम दिनांक']],
      body: contributorRows,
      fontSize: 8,
      columnWidths: { 0: 10, 1: 48, 2: 20, 3: 13, 4: 23, 5: 25, 6: 26, 7: 21 },
      columnAligns: { 0: 'center', 1: 'left', 2: 'center', 3: 'center', 4: 'right', 5: 'right', 6: 'right', 7: 'center' },
      headFillColor: [107, 29, 29],
    });
    y += 6;

    // Section 3: Detailed Contribution Entries
    y = ensureSpace(doc, y, 40);
    y = drawPdfText(doc, '३. तपशीलवार योगदान व पावती यादी', marginX, y, {
      fontSize: 11,
      bold: true,
      color: '#111827',
    });

    const entryRows: string[][] = report.entries.map((entry) => [
      entry.date,
      entry.contributorName,
      getDepartmentLabel(entry.department, 'mr'),
      entry.category,
      entry.paymentMode,
      entry.receiptNumber || '-',
      formatCurrencyINR(entry.amount, sym),
    ]);

    addAutoTableWithMarathi(doc, {
      startY: y,
      head: [['दिनांक', 'सभासद / दाते', 'विभाग', 'वर्ग', 'मोड', 'पावती क्र.', 'रक्कम']],
      body: entryRows,
      fontSize: 7.8,
      columnWidths: { 0: 21, 1: 38, 2: 33, 3: 24, 4: 18, 5: 26, 6: 26 },
      columnAligns: { 0: 'left', 1: 'left', 2: 'left', 3: 'left', 4: 'center', 5: 'center', 6: 'right' },
      headFillColor: [55, 65, 81],
    });
  }

  addPageFooters(doc, settings.mandalName);
  return doc;
}

export async function exportMemberContributionPdf(
  report: MemberContributionReport,
  settingsOverride?: MandalSettings
): Promise<PdfExportResult> {
  try {
    const doc = await buildMemberContributionPdfDoc(report, { settingsOverride });
    const suffix = report.monthKey || 'All_Time';
    const fileName = `Member_Contributions_${suffix}.pdf`;
    await downloadBlobFile(doc.output('blob'), fileName);
    return { success: true, fileName, pageCount: doc.getNumberOfPages() };
  } catch (err: any) {
    console.error('Member contribution PDF export failed:', err);
    return { success: false, error: err?.message || 'योगदान PDF अहवाल तयार करताना त्रुटी आली.' };
  }
}
