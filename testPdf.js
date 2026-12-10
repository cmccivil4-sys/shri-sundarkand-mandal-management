// Test script to generate PDF using exportService logic in Node environment
const { jsPDF } = require('jspdf');
require('jspdf-autotable');
const fs = require('fs');

// Base64 font string (same as in exportService.ts)
const fontBase64 = `AAEAAAARAQAABAAQR0RFRv+m+ukAAAEcAAADikdQT1O7oHBTAAAEqAAAHB5HU1VCwCYGMgAAIMgAAGpkT1MvMgichg4AAIssAAAAYGNtYXDdJii8AACLjAAAARpjdnQgCkEH6AADSVgAAAAyZnBnbZ42EcoAA0mMAAAOFWdhc3AAAAAQAANJUAAAAAhnbHlmzIe4YgAAjKgAAlXYaGVhZBJEcS4AAuKAAAAANmhoZWEGpAK8AALiuAAAACRobXR4skr55wAC4twAAA7obG9jYQQk4dwAAvHEAAAO7G1heHAFNQ97AAMAsAAAACBuYW1lqEXKgAADANAAAAbycG9zdGFnd2wAAwfEAABBjHByZXCoRcadAANXpAAAAKcAAQACAA4AAAAAAqYDfAACAG4ABAAHAAMACwALAAEADQAQAAEAEwAUAAEAGQAZAAEAHQAdAAEAHwAfAAEAIwAmAAEAKgAqAAEALwAvAAEANAA1AAEANwA4AAEAPQA9AAEAPgA+AAMAQABAAAMAQQBBAAEARQBMAAMAUQBRAAMAVQBbAAMAXABcAAEAYABiAAEAZABlAAEAZgBnAAMAagBzAAEAfAB8AAEAggCCAAEAhACFAAMAhgCGAAEAiwCLAAEAjQCQAAEAkwCTAAEAmQCaAAEAnQCdAAEAnwCfAAEAogCjAAEApwCnAAEAtQC2AAMA/gD+AAEBAgECAAEBBAEEAAEBCAELAAEBDwEPAAEBEwETAAEBGAEYAAEBGgEaAAEBHwEgAAEBJQElAAEBKQEpAAEBKwErAAEBLwEyAAEBNgE2AAEBOgE6AAEBQQFBAAEBlAGUAAEBlgGYAAEBmwGcAAEBngGeAAEBoAGxAAEBsgG0AAMBuwHDAAMBxQHGAAMB1gHWAAMB2wHbAAEB3gHfAAEB7gHuAAEB8QHyAAEB9QH2AAEB+QH5AAEB+wH+AAECAAIAAAECAgIEAAECBwIHAAECDQIRAAECEwITAAECFQIVAAECGgIbAAECKAIoAAECKgIrAAECMgIyAAECNAI1AAECNwI3AAECPQJIAAECUQJSAAECVQJWAAECjAKMAAMCmQKsAAMCrQK8AAECvgLTAAMC1QLZAAMC2gLbAAEC3ALdAAMC3wLiAAMC+AL4AAMC+gL9AAMDEwMVAAMDVANlAAMDZgNrAAEDbgNuAAMDcgN0AAMDdgOBAAMDhAOKAAMDiwOOAAEDjwOPAAMDkAOSAAEDlgOWAAMDmQOjAAMDqgOsAAMDrwOvAAMDsQO1AAMDtwO4AAEAAgAjAAQABgABAD4APgABAEAAQAACAEUASAACAEkATAABAFEAUQACAFUAVQABAFYAVgACAFcAWQABAFoAWwACAGYAZwACALUAtQABALYAtgACAbIBtAABAbsBxgABAdYB1gABAowCjAABApkCrAACAr4C2QACAtwC3QABAt8C4gABAvgC+AABAvoC/QABAxMDFQACA1QDZQABA3IDdAABA3cDewACA3wDfQABA34DgQACA48DjwACA5YDlgABA5kDowABA6oDrAABA68DrwABA7EDtQABAAEAAQAAAAgAAQABA4EAAAABAAAACgA6AI4AAkRGTFQADmRldjIAIAAEAAAAAP//AAQAAAACAAMABAAEAAAAAP//AAMAAAABAAQABWFidm0AIGRpc3QAKmRpc3QAOmtlcm4ASG1hcmsATgAAAAMAGAAZABoAAAAGABsAHAAdAB4AHwAgAAAABQAcAB0AHgAfACAAAAABABsAAAABACEAIgBGAFoAdACsALwA8gE6AkIBUgFqAYIBmgGyAeIBygHiAfoCEgIqAkICWgJyApYCpgLwDmQO3A8OFGwUnBcIGewaFhqmAAEAAAABAAgAAhRGAAIAAv/U/7kAAQAAAAIACgASAAEAIgAC/0YAAQA6AAL/aQABAAAAAgAKACoAAQAIAAL/gQABAAoAVgN3A3gDeQN6A3sDfgOAA4EDjwABAAgAAv+eAAEAAQN/AAEAAAABAAgAARQAAAL/xQABAAAAAgAKACYAAQAIAAL/FgABAAgAVgN3A3gDeQN6A4ADgQOPAAEACAAC/wwAAQACA3sDfgABAAAAAgAKACgAAQAIAAH/6gACAAMBwQHGAAAC4QLiAAYC/AL9AAgAAgASAAEABf+m/9n/z//P/6YAAQAFAAUABgC1AdYC3AABAAAAAQAIAAIBSAABAAQBVgGHAXQBuQABAAAAAQAIAAIBMAABAAQBIAFRAT4BgwABAAAAAQAIAAIBGAABAAQA3AENAPoBPwABAAAAAQAIAAIBAAABAAQBDQE9ASsBbwABAAAAAQAIAAIA6AABAAQAsADhAM4BEwABAAAAAQAIAAIA0AABAAQA6gEbAQgBTQABAAAAAQAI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`;

function generatePdf() {
  const doc = new jsPDF();
  // Register font
  doc.addFileToVFS('NotoSansDevanagari-Regular.ttf', fontBase64);
  doc.addFont('NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari', 'normal');
  doc.setFont('NotoSansDevanagari');

  const lineHeight = 7;
  let cursorY = 10;
  const formatMonthName = (key) => key; // dummy
  const selectedMonthKey = '2023-08';
  const monthData = {
    regular: { totalIncome: 100000, totalExpense: 50000, balance: 50000 },
    program: { transactionCount: 2, totalIncome: 20000, totalExpense: 10000, balance: 10000 },
    transactions: [
      { date: '01-08-2023', receiptRequired: true, scope: 'REGULAR', description: 'देय', amount: 5000 },
      { date: '02-08-2023', receiptRequired: undefined, scope: 'PROGRAM', programId: 1, description: 'व्यय', amount: 2000 },
    ],
  };
  const programs = [{ id: 1, name: 'कार्यक्रम A' }];

  doc.setFontSize(16);
  doc.text('मंडळाचे नाव', 14, cursorY);
  cursorY += lineHeight;
  doc.setFontSize(12);
  doc.text(`महिना/वर्ष: ${formatMonthName(selectedMonthKey)}`, 14, cursorY);
  cursorY += lineHeight;
  const genDate = new Date().toLocaleDateString('mr-IN');
  doc.text(`निर्मिती दिनांक: ${genDate}`, 14, cursorY);
  cursorY += lineHeight * 2;

  // Regular section
  doc.setFontSize(14);
  doc.text('नियमित जमा-खर्च', 14, cursorY);
  cursorY += lineHeight;
  doc.setFontSize(12);
  doc.text(`एकूण जमा: ₹${monthData.regular.totalIncome}`, 14, cursorY);
  cursorY += lineHeight;
  doc.text(`एकूण खर्च: ₹${monthData.regular.totalExpense}`, 14, cursorY);
  cursorY += lineHeight;
  doc.text(`शिल्लक: ₹${monthData.regular.balance}`, 14, cursorY);
  cursorY += lineHeight * 2;

  if (monthData.program.transactionCount > 0) {
    doc.setFontSize(14);
    doc.text('कार्यक्रम विभाग', 14, cursorY);
    cursorY += lineHeight;
    doc.setFontSize(12);
    doc.text(`एकूण जमा: ₹${monthData.program.totalIncome}`, 14, cursorY);
    cursorY += lineHeight;
    doc.text(`एकूण खर्च: ₹${monthData.program.totalExpense}`, 14, cursorY);
    cursorY += lineHeight;
    doc.text(`शिल्लक: ₹${monthData.program.balance}`, 14, cursorY);
    cursorY += lineHeight * 2;
  }

  const overallBalance = monthData.regular.balance + monthData.program.balance;
  doc.setFontSize(14);
  doc.text('एकूण शिल्लक', 14, cursorY);
  cursorY += lineHeight;
  doc.setFontSize(12);
  doc.text(`₹${overallBalance}`, 14, cursorY);
  cursorY += lineHeight * 2;

  const tableCols = [
    { header: 'तारीख', dataKey: 'date' },
    { header: 'प्रकार', dataKey: 'type' },
    { header: 'विभाग', dataKey: 'section' },
    { header: 'कार्यक्रम', dataKey: 'program' },
    { header: 'विवरण', dataKey: 'desc' },
    { header: 'रक्कम (₹)', dataKey: 'amount' },
    { header: 'स्थिति', dataKey: 'status' },
  ];
  const tableRows = monthData.transactions.map((tx) => {
    const isIncome = tx.receiptRequired !== undefined;
    const programName = tx.scope === 'PROGRAM' ? programs.find(p => p.id === tx.programId)?.name ?? 'कार्यक्रम' : 'नियमित';
    const status = tx.cancelled ? `रद्द (${tx.cancelReason})` : 'सक्रिय';
    return {
      date: tx.date,
      type: isIncome ? 'जमा' : 'खर्च',
      section: programName,
      program: tx.scope === 'PROGRAM' ? programName : '-',
      desc: tx.description,
      amount: tx.amount,
      status,
    };
  });
  doc.autoTable({
    startY: cursorY,
    head: [tableCols.map(c => c.header)],
    body: tableRows.map(r => tableCols.map(c => r[c.dataKey])),
    theme: 'grid',
    styles: { fontSize: 9 },
    headStyles: { fillColor: [230,230,230] },
  });

  const pdfData = doc.output('arraybuffer');
  fs.writeFileSync('test_output.pdf', Buffer.from(pdfData));
  console.log('PDF generated');
}

generatePdf();
