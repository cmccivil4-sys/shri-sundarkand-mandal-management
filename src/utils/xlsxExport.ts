import JSZip from 'jszip';

export type ExcelCellValue = string | number | boolean | null | undefined;

export interface ExcelWorksheetInput {
  name: string;
  rows: ExcelCellValue[][];
}

const INVALID_XML_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const INVALID_SHEET_NAME_CHARS_RE = /[\\/*?:[\]]/g;

function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML_CHARS_RE, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetters(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetNames(sheets: ExcelWorksheetInput[]): string[] {
  const used = new Set<string>();
  return sheets.map((sheet, idx) => {
    const cleaned = (sheet.name || `Sheet${idx + 1}`)
      .replace(INVALID_SHEET_NAME_CHARS_RE, ' ')
      .trim()
      .slice(0, 31) || `Sheet${idx + 1}`;
    let candidate = cleaned;
    let suffix = 2;
    while (used.has(candidate.toLocaleLowerCase())) {
      const tag = ` (${suffix++})`;
      candidate = `${cleaned.slice(0, Math.max(1, 31 - tag.length))}${tag}`;
    }
    used.add(candidate.toLocaleLowerCase());
    return candidate;
  });
}

function buildWorksheetXml(rows: ExcelCellValue[][]): string {
  const colWidths = new Map<number, number>();
  const rowXmlParts: string[] = [];

  rows.forEach((row, rIdx) => {
    const rowNum = rIdx + 1;
    const cellParts: string[] = [];

    row.forEach((rawValue, cIdx) => {
      if (rawValue === null || rawValue === undefined || rawValue === '') {
        return;
      }
      const ref = `${columnIndexToLetters(cIdx)}${rowNum}`;
      const displayStr = String(rawValue);
      const prevW = colWidths.get(cIdx) ?? 10;
      const estimatedW = Math.min(48, Math.max(10, displayStr.length + 4));
      if (estimatedW > prevW) colWidths.set(cIdx, estimatedW);

      if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
        cellParts.push(`<c r="${ref}" t="n"><v>${rawValue}</v></c>`);
      } else if (typeof rawValue === 'boolean') {
        cellParts.push(`<c r="${ref}" t="b"><v>${rawValue ? 1 : 0}</v></c>`);
      } else {
        const escaped = escapeXml(displayStr);
        const preserveSpace = /^\s|\s$/.test(displayStr) ? ' xml:space="preserve"' : '';
        cellParts.push(`<c r="${ref}" t="inlineStr"><is><t${preserveSpace}>${escaped}</t></is></c>`);
      }
    });

    rowXmlParts.push(`<row r="${rowNum}">${cellParts.join('')}</row>`);
  });

  const colsXml =
    colWidths.size > 0
      ? `<cols>${Array.from(colWidths.entries())
          .sort(([a], [b]) => a - b)
          .map(([idx, width]) => `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`)
          .join('')}</cols>`
      : '';

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    colsXml,
    `<sheetData>${rowXmlParts.join('')}</sheetData>`,
    '</worksheet>',
  ].join('');
}

export async function generateXlsxUint8Array(sheets: ExcelWorksheetInput[]): Promise<Uint8Array> {
  const normalizedSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const sheetNames = sanitizeSheetNames(normalizedSheets);
  const zip = new JSZip();

  const sheetOverrides = normalizedSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/contenttypes">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
      sheetOverrides,
      '</Types>',
    ].join('')
  );

  zip.file(
    '_rels/.rels',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
      '</Relationships>',
    ].join('')
  );

  const sheetDefs = sheetNames
    .map(
      (name, i) =>
        `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  zip.file(
    'xl/workbook.xml',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      `<sheets>${sheetDefs}</sheets>`,
      '</workbook>',
    ].join('')
  );

  const workbookRels = normalizedSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  zip.file(
    'xl/_rels/workbook.xml.rels',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      workbookRels,
      `<Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
      '</Relationships>',
    ].join('')
  );

  zip.file(
    'xl/styles.xml',
    [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '<fonts count="1"><font><sz val="11"/><name val="Noto Sans Devanagari"/></font></fonts>',
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>',
      '</styleSheet>',
    ].join('')
  );

  normalizedSheets.forEach((sheet, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, buildWorksheetXml(sheet.rows));
  });

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function generateXlsxBlob(sheets: ExcelWorksheetInput[]): Promise<Blob> {
  const bytes = await generateXlsxUint8Array(sheets);
  return new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function downloadXlsxWorkbook(sheets: ExcelWorksheetInput[], fileName: string): Promise<void> {
  const blob = await generateXlsxBlob(sheets);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
