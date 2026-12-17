import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { generateXlsxUint8Array, type ExcelWorksheetInput } from '../src/utils/xlsxExport';

test('generateXlsxUint8Array produces valid OOXML archive with Marathi text, numbers, booleans, and XML escaping', async () => {
  const bytes = await generateXlsxUint8Array([
    {
      name: 'सारांश [2026]/Test?',
      rows: [
        ['मंडळाचे नाव', 'श्री सुंदरकांड मंडळ'],
        ['संख्या', 12500, true, false],
        ['XML Special', '<script>alert("xss")</script> & \'quote\''],
        ['  Spaces  ', null, undefined, ''],
      ],
    },
    {
      name: 'सारांश [2026]/Test?',
      rows: [['दुसरी शीट', 42]],
    },
  ]);

  const zip = await JSZip.loadAsync(bytes);
  const contentTypes = await zip.file('[Content_Types].xml')?.async('string');
  const workbookXml = await zip.file('xl/workbook.xml')?.async('string');
  const relsXml = await zip.file('_rels/.rels')?.async('string');
  const wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  const stylesXml = await zip.file('xl/styles.xml')?.async('string');
  const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
  const sheet2Xml = await zip.file('xl/worksheets/sheet2.xml')?.async('string');

  assert.ok(contentTypes?.includes('/xl/worksheets/sheet1.xml'));
  assert.ok(contentTypes?.includes('/xl/worksheets/sheet2.xml'));
  assert.ok(relsXml?.includes('xl/workbook.xml'));
  assert.ok(wbRelsXml?.includes('worksheets/sheet1.xml'));
  assert.ok(stylesXml?.includes('Noto Sans Devanagari'));

  // Sheet names sanitized of []:?*/\ and deduplicated
  assert.ok(workbookXml?.includes('name="सारांश  2026  Test"'));
  assert.ok(workbookXml?.includes('name="सारांश  2026  Test (2)"'));

  // UTF-8 Devanagari, numeric & boolean cells preserved cleanly
  assert.ok(sheet1Xml?.includes('श्री सुंदरकांड मंडळ'));
  assert.ok(sheet1Xml?.includes('<c r="B2" t="n"><v>12500</v></c>'));
  assert.ok(sheet1Xml?.includes('<c r="C2" t="b"><v>1</v></c>'));
  assert.ok(sheet1Xml?.includes('<c r="D2" t="b"><v>0</v></c>'));

  // Raw XML tags & quotes are escaped, never injected raw into OOXML
  assert.equal(sheet1Xml?.includes('<script>'), false);
  assert.ok(
    sheet1Xml?.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &apos;quote&apos;')
  );
  assert.ok(sheet1Xml?.includes('<t xml:space="preserve">  Spaces  </t>'));
  assert.ok(sheet2Xml?.includes('दुसरी शीट'));
});

test('generateXlsxUint8Array preserves 3-sheet Marathi monthly report workbook structure and columns > Z', async () => {
  const wideHeader = Array.from({ length: 28 }, (_, i) => `स्तंभ-${i + 1}`);
  const sheets: ExcelWorksheetInput[] = [
    {
      name: 'Summary',
      rows: [
        ['मंडळाचे नाव', 'श्री सुंदरकांड मंडळ'],
        ['एकूण जमा', 2000],
        ['एकूण खर्च', 500],
        ['एकूण शिल्लक', 1500],
      ],
    },
    {
      name: 'Programs',
      rows: [
        ['कार्यक्रम', 'एकूण जमा', 'एकूण खर्च', 'शिल्लक', 'सक्रिय नोंदी'],
        ['हनुमान जयंती महोत्सव', 500, 200, 300, 2],
      ],
    },
    {
      name: 'Transactions',
      rows: [
        wideHeader,
        ['2026-12-05', 'जमा', 'कार्यक्रम', 'हनुमान जयंती महोत्सव', 'देणगी', 'CASH', 'हनुमान जयंती वर्गणी', 500, 'सक्रिय', 'R-101'],
      ],
    },
  ];

  const bytes = await generateXlsxUint8Array(sheets);
  const zip = await JSZip.loadAsync(bytes);
  const workbookXml = await zip.file('xl/workbook.xml')?.async('string');
  const summarySheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
  const programSheet = await zip.file('xl/worksheets/sheet2.xml')?.async('string');
  const txSheet = await zip.file('xl/worksheets/sheet3.xml')?.async('string');

  assert.ok(workbookXml?.includes('name="Summary"'));
  assert.ok(workbookXml?.includes('name="Programs"'));
  assert.ok(workbookXml?.includes('name="Transactions"'));
  assert.ok(summarySheet?.includes('एकूण शिल्लक'));
  assert.ok(programSheet?.includes('हनुमान जयंती महोत्सव'));
  assert.ok(txSheet?.includes('R-101'));
  // Column 28 -> AB1
  assert.ok(txSheet?.includes('r="AB1"'));
});
