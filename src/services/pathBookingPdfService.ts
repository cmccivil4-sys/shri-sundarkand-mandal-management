import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import notoFontUrl from '../assets/fonts/NotoSansDevanagari-Regular.ttf?url';
import { downloadBlobFile } from '../utils/mobileDownload';
import { getActiveMandalContext } from './supabaseLedgerService';
import type { PathBookingRequest } from '../utils/pathBooking';
import {
  PATH_BOOKING_PDF_THEMES,
  buildPathBookingPdfColumnWidths,
  buildPathBookingPdfFileName,
  buildPathBookingPdfFilterSummary,
  buildPathBookingPdfRows,
  canExportPathBookings,
  computePathBookingPdfSummary,
  filterAndSortBookingsForPdf,
  getSelectedPdfColumns,
  type PathBookingPdfOptions,
} from '../utils/pathBookingPdf';

const MM_TO_PX_96 = 96 / 25.4;
const CANVAS_SCALE = 3.5;
const DEVANAGARI_RE = /[\u0900-\u097F₹]/;

let browserFontLoaded = false;

async function ensureDevanagariCanvasFont(): Promise<void> {
  if (
    browserFontLoaded ||
    typeof window === 'undefined' ||
    typeof FontFace === 'undefined' ||
    typeof document === 'undefined'
  ) {
    return;
  }
  try {
    const face = new FontFace('NotoSansDevanagariPDF', `url(${notoFontUrl})`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    await document.fonts.ready;
    browserFontLoaded = true;
  } catch {
    // Fall back to browser @fontsource CSS font
  }
}

function renderTextToImage(
  text: string,
  fontSizePt: number,
  options?: { bold?: boolean; color?: string; maxWidthMm?: number; align?: 'left' | 'center' | 'right' }
): { dataUrl: string; widthMm: number; heightMm: number } | null {
  if (typeof document === 'undefined') return null;
  const raw = String(text ?? '').trim();
  if (!raw) return null;

  const probe = document.createElement('canvas');
  const pCtx = probe.getContext('2d');
  if (!pCtx) return null;

  const bold = options?.bold ?? false;
  const color = options?.color ?? '#231A15';
  const align = options?.align ?? 'left';
  const fontPx = fontSizePt * (96 / 72);
  const lineHeightPx = fontPx * 1.42;
  const fontStr = `${bold ? '700' : '400'} ${fontPx}px "NotoSansDevanagariPDF", "Noto Sans Devanagari", system-ui, sans-serif`;
  pCtx.font = fontStr;

  const maxWidthPx = options?.maxWidthMm ? Math.max(24, options.maxWidthMm * MM_TO_PX_96) : 0;
  const lines: string[] = [];

  for (const para of raw.split('\n')) {
    if (!maxWidthPx) {
      lines.push(para);
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (pCtx.measureText(candidate).width <= maxWidthPx || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }

  let widestPx = 1;
  for (const line of lines) {
    widestPx = Math.max(widestPx, Math.ceil(pCtx.measureText(line).width));
  }

  const padX = 2;
  const padY = 2;
  const logicalW = maxWidthPx ? Math.min(maxWidthPx, widestPx + padX * 2) : widestPx + padX * 2;
  const logicalH = Math.ceil(lines.length * lineHeightPx + padY * 2);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(logicalW * CANVAS_SCALE));
  canvas.height = Math.max(1, Math.ceil(logicalH * CANVAS_SCALE));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  ctx.font = fontStr;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;

  const xPos = align === 'center' ? logicalW / 2 : align === 'right' ? logicalW - padX : padX;
  lines.forEach((line, idx) => {
    const yPos = padY + idx * lineHeightPx + lineHeightPx / 2;
    ctx.fillText(line, xPos, yPos);
  });

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthMm: logicalW / MM_TO_PX_96,
    heightMm: logicalH / MM_TO_PX_96,
  };
}

function drawSmartText(
  doc: jsPDF,
  text: string,
  xMm: number,
  yMm: number,
  fontSizePt: number,
  options?: { bold?: boolean; color?: string; maxWidthMm?: number; align?: 'left' | 'center' | 'right' }
): number {
  const value = String(text ?? '').trim();
  if (!value) return 0;

  if (DEVANAGARI_RE.test(value) || typeof document !== 'undefined') {
    const img = renderTextToImage(value, fontSizePt, options);
    if (img) {
      let drawX = xMm;
      if (options?.align === 'center') drawX = xMm - img.widthMm / 2;
      else if (options?.align === 'right') drawX = xMm - img.widthMm;
      doc.addImage(img.dataUrl, 'PNG', drawX, yMm, img.widthMm, img.heightMm, undefined, 'FAST');
      return img.heightMm;
    }
  }

  doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
  doc.setFontSize(fontSizePt);
  doc.setTextColor(options?.color ?? '#231A15');
  doc.text(value, xMm, yMm + fontSizePt * 0.35, { align: options?.align ?? 'left' });
  return fontSizePt * 0.5;
}

function getStatusTextColor(statusText: string): string {
  if (statusText.includes('मंजूर')) return '#1D543D';
  if (statusText.includes('प्रलंबित')) return '#7E4F10';
  if (statusText.includes('पुनर्नियोजित')) return '#264672';
  if (statusText.includes('नाकार')) return '#77222A';
  return '#5E5044';
}

export interface PathBookingPdfExportResult {
  success: boolean;
  fileName?: string;
  rowCount?: number;
  pageCount?: number;
  error?: string;
}

/**
 * Generates a customizable, print-ready A4 PDF report for Sundarkand Path Bookings
 * using HarfBuzz-shaped Devanagari canvas rendering for crisp Marathi text.
 */
export async function exportPathBookingsCustomPdf(
  bookings: ReadonlyArray<PathBookingRequest>,
  options: PathBookingPdfOptions,
  todayKey: string
): Promise<PathBookingPdfExportResult> {
  try {
    // Defense-in-depth: strictly restrict Path Booking PDF export to Admin & Co-Admin
    const ctx = await getActiveMandalContext();
    if (!canExportPathBookings(ctx.role)) {
      return {
        success: false,
        error: 'पाठ बुकिंग PDF एक्सपोर्ट फक्त Admin आणि Co-Admin साठी उपलब्ध आहे.',
      };
    }

    const columns = getSelectedPdfColumns(options.columns);
    if (columns.length === 0) {
      return { success: false, error: 'कृपया PDF मध्ये किमान १ कॉलम निवडा.' };
    }

    const filteredBookings = filterAndSortBookingsForPdf(bookings, options, todayKey);
    if (filteredBookings.length === 0) {
      return { success: false, error: 'निवडलेल्या फिल्टरनुसार कोणतीही बुकिंग उपलब्ध नाही.' };
    }

    await ensureDevanagariCanvasFont();

    const theme = PATH_BOOKING_PDF_THEMES[options.theme];
    const orientation = options.orientation;
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 12;
    const usableW = pageW - marginX * 2;

    // ── Header Band ──
    const headerH = 26;
    doc.setFillColor(...theme.primaryRgb);
    doc.rect(0, 0, pageW, headerH, 'F');
    // Antique gold bottom accent rule
    doc.setFillColor(...theme.accentRgb);
    doc.rect(0, headerH, pageW, 1.2, 'F');

    const titleText = options.reportTitle.trim() || 'सुंदरकांड पाठ बुकिंग यादी';
    const subtitleText = options.reportSubtitle.trim() || 'श्री सुंदरकांड मंडळ, ऊर्जानगर';
    drawSmartText(doc, titleText, marginX, 4.5, 16, {
      bold: true,
      color: '#FFF9EC',
      maxWidthMm: usableW - 46,
    });
    drawSmartText(doc, subtitleText, marginX, 15.2, 9.5, {
      bold: false,
      color: '#F3DFB4',
      maxWidthMm: usableW - 46,
    });

    const generatedDate = new Date().toLocaleDateString('mr-IN');
    drawSmartText(doc, `दिनांक: ${generatedDate}`, pageW - marginX, 6.5, 8.2, {
      bold: false,
      color: '#F3DFB4',
      align: 'right',
    });
    drawSmartText(doc, `एकूण नोंदी: ${filteredBookings.length}`, pageW - marginX, 13.8, 9, {
      bold: true,
      color: '#FFF9EC',
      align: 'right',
    });

    let cursorY = headerH + 5;

    // ── Active Filter Metadata ──
    if (options.includeFilterMeta) {
      const metaText = buildPathBookingPdfFilterSummary(options, todayKey);
      const usedH = drawSmartText(doc, metaText, marginX, cursorY, 8.2, {
        color: '#5E5044',
        maxWidthMm: usableW,
      });
      cursorY += Math.max(5.5, usedH + 2);
    }

    // ── Optional Summary KPI Strip ──
    if (options.includeSummary) {
      const summary = computePathBookingPdfSummary(filteredBookings);
      const cards = [
        { label: 'एकूण बुकिंग', value: String(summary.total), color: theme.primaryHex },
        { label: 'मंजूर', value: String(summary.approved), color: '#1D543D' },
        { label: 'प्रलंबित', value: String(summary.pending), color: '#7E4F10' },
        { label: 'शनिवार मंदिर', value: String(summary.saturdayCount), color: '#6E1E24' },
        { label: 'इतर दिवस', value: String(summary.otherDayCount), color: '#B85818' },
        { label: 'एकूण सहभागी', value: String(summary.totalParticipants), color: '#264672' },
      ];
      const gap = 2.5;
      const cardW = (usableW - gap * (cards.length - 1)) / cards.length;
      const cardH = 14.5;

      cards.forEach((card, idx) => {
        const cx = marginX + idx * (cardW + gap);
        doc.setFillColor(...theme.tintRgb);
        doc.setDrawColor(...theme.borderRgb);
        doc.setLineWidth(0.25);
        doc.roundedRect(cx, cursorY, cardW, cardH, 1.8, 1.8, 'FD');

        drawSmartText(doc, card.label, cx + cardW / 2, cursorY + 1.8, 7.2, {
          bold: false,
          color: '#5E5044',
          align: 'center',
          maxWidthMm: cardW - 2,
        });
        drawSmartText(doc, card.value, cx + cardW / 2, cursorY + 7.2, 11, {
          bold: true,
          color: card.color,
          align: 'center',
          maxWidthMm: cardW - 2,
        });
      });

      cursorY += cardH + 4.5;
    }

    // ── Pre-render Table Header & Body Images for Sharp Devanagari Conjuncts ──
    const colWidths = buildPathBookingPdfColumnWidths(columns, usableW);
    const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right' }> = {};
    columns.forEach((col, i) => {
      columnStyles[i] = { cellWidth: colWidths[i], halign: col.align ?? 'left' };
    });

    const headRow = columns.map((c) => c.pdfHeader);
    const bodyRows = buildPathBookingPdfRows(filteredBookings, columns);

    const fontSize = columns.length >= 10 ? 7.2 : columns.length >= 8 ? 7.8 : 8.6;
    const cellPadX = 2.2;
    const cellPadY = 2.0;

    // Cache rendered cell images so didDrawCell is super fast
    const cellImgCache = new Map<string, { dataUrl: string; widthMm: number; heightMm: number } | null>();
    const getCellImg = (
      text: string,
      colIndex: number,
      isHead: boolean,
      statusColor?: string
    ) => {
      const col = columns[colIndex];
      const maxInnerW = Math.max(8, colWidths[colIndex] - cellPadX * 2);
      const cacheKey = `${isHead ? 'H' : 'B'}|${colIndex}|${statusColor ?? ''}|${text}`;
      if (!cellImgCache.has(cacheKey)) {
        cellImgCache.set(
          cacheKey,
          renderTextToImage(text, isHead ? fontSize + 0.3 : fontSize, {
            bold: isHead || col.key === 'familyName' || col.key === 'status',
            color: isHead ? '#FFF9EC' : statusColor ?? '#231A15',
            maxWidthMm: maxInnerW,
            align: col.align ?? 'left',
          })
        );
      }
      return cellImgCache.get(cacheKey) ?? null;
    };

    const rowMinHeights = bodyRows.map((row) => {
      let maxH = 6.5;
      row.forEach((val, colIdx) => {
        const img = getCellImg(
          val,
          colIdx,
          false,
          columns[colIdx].key === 'status' ? getStatusTextColor(val) : undefined
        );
        if (img) maxH = Math.max(maxH, img.heightMm + cellPadY * 2);
      });
      return maxH;
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 14, bottom: options.includeDisclaimer ? 16 : 12 },
      head: [headRow],
      body: bodyRows.map((r) => r.map(() => '')),
      columnStyles,
      theme: 'grid',
      styles: {
        fontSize,
        cellPadding: { top: cellPadY, right: cellPadX, bottom: cellPadY, left: cellPadX },
        lineColor: theme.borderRgb,
        lineWidth: 0.2,
        textColor: [35, 26, 21],
        valign: 'middle',
      },
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: [255, 249, 236],
        minCellHeight: 8.5,
      },
      alternateRowStyles: {
        fillColor: theme.tintRgb,
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          data.cell.styles.minCellHeight = rowMinHeights[data.row.index] ?? 7;
        }
      },
      didDrawCell: (data) => {
        const colIdx = data.column.index;
        const isHead = data.section === 'head';
        const rawText = isHead
          ? headRow[colIdx]
          : bodyRows[data.row.index]?.[colIdx] ?? '';
        if (!rawText) return;

        const statusColor =
          !isHead && columns[colIdx].key === 'status'
            ? getStatusTextColor(rawText)
            : undefined;
        const img = getCellImg(rawText, colIdx, isHead, statusColor);
        if (!img) return;

        const align = columns[colIdx].align ?? 'left';
        let drawX = data.cell.x + cellPadX;
        if (align === 'center') drawX = data.cell.x + (data.cell.width - img.widthMm) / 2;
        else if (align === 'right') drawX = data.cell.x + data.cell.width - cellPadX - img.widthMm;
        const drawY = data.cell.y + (data.cell.height - img.heightMm) / 2;
        doc.addImage(img.dataUrl, 'PNG', drawX, drawY, img.widthMm, img.heightMm, undefined, 'FAST');
      },
    });

    // ── Repeating Page Footers ──
    const pageCount = doc.getNumberOfPages();
    for (let p = 1; p <= pageCount; p += 1) {
      doc.setPage(p);
      doc.setDrawColor(...theme.borderRgb);
      doc.setLineWidth(0.25);
      doc.line(marginX, pageH - 11.5, pageW - marginX, pageH - 11.5);

      if (options.includeDisclaimer) {
        drawSmartText(
          doc,
          'सूचना: ही केवळ सुंदरकांड पाठ बुकिंग यादी आहे; याचा आर्थिक देवाणघेवाणीशी संबंध नाही.',
          marginX,
          pageH - 9.2,
          7.2,
          { color: '#6E5A4C', maxWidthMm: usableW - 32 }
        );
      }

      drawSmartText(
        doc,
        `पृष्ठ ${p} / ${pageCount}`,
        pageW - marginX,
        pageH - 9.2,
        7.5,
        { bold: true, color: theme.primaryHex, align: 'right' }
      );
    }

    const fileName = buildPathBookingPdfFileName(options, todayKey);
    const blob = doc.output('blob');
    await downloadBlobFile(blob, fileName);

    return {
      success: true,
      fileName,
      rowCount: filteredBookings.length,
      pageCount,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'PDF तयार करताना त्रुटी आली.',
    };
  }
}
