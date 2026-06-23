const fs = require('fs');
const path = require('path');

const mdPath = path.resolve(__dirname, 'expenses_summary.md');
const outPath = path.resolve(__dirname, 'expenses_summary.xls');
const text = fs.readFileSync(mdPath, 'utf8');
const lines = text.split(/\r?\n/);

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseTableLine(line) {
  const parts = line.split('|').slice(1, -1).map(cell => cell.trim());
  return parts;
}

const sections = [];
let current = {title: 'Overview', rows: []};
let inTable = false;
let tableHeader = null;
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (/^#{1,6}\s+/.test(line)) {
    if (current.rows.length > 0 || current.title) {
      sections.push(current);
    }
    current = {title: line.replace(/^#{1,6}\s+/, '').trim(), rows: []};
    inTable = false;
    tableHeader = null;
    continue;
  }
  if (/^\|.*\|$/.test(line)) {
    const parsed = parseTableLine(line);
    if (!inTable) {
      tableHeader = parsed;
      current.rows.push(tableHeader);
      inTable = true;
    } else if (/^\|[- :]+\|$/.test(line)) {
      continue; // separator row
    } else {
      current.rows.push(parsed);
    }
    continue;
  }
  if (line.trim() === '') {
    inTable = false;
    continue;
  }
  if (!inTable) {
    current.rows.push([line.trim()]);
  }
}
if (current.rows.length > 0) {
  sections.push(current);
}

function sanitizeSheetName(name) {
  let s = name.replace(/[\\/*?:\[\]]/g, '').slice(0, 31);
  if (!s) s = 'Sheet1';
  return s;
}

function buildWorksheet(section) {
  const rowsXml = section.rows.map(row => {
    const cellsXml = row.map(cell => {
      const value = escapeXml(cell || '');
      const cellType = /^\$?[-+]?\d{1,3}(?:[\d,]*)(?:\.\d+)?$/.test(cell.replace(/\$/g,'')) ? 'Number' : 'String';
      return `<Cell><Data ss:Type="${cellType}">${value}</Data></Cell>`;
    }).join('');
    return `<Row>${cellsXml}</Row>`;
  }).join('');
  const sheetName = escapeXml(sanitizeSheetName(section.title));
  return `<Worksheet ss:Name="${sheetName}"><Table>${rowsXml}</Table></Worksheet>`;
}

const workbookXml = `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:html="http://www.w3.org/TR/REC-html40">\n${sections.map(buildWorksheet).join('\n')}\n</Workbook>`;
fs.writeFileSync(outPath, workbookXml, 'utf8');
console.log(`Wrote Excel-compatible workbook to ${outPath}`);
