const fs = require('fs');
const path = require('path');

const mdPath = path.resolve(__dirname, 'expenses_summary.md');
const outPath = path.resolve(__dirname, 'expenses_summary.doc');
const text = fs.readFileSync(mdPath, 'utf8');
const lines = text.split(/\r?\n/);

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

let html = '<html><head><meta charset="UTF-8"></head><body>';
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (/^#{1,6}\s+/.test(line)) {
    const level = line.match(/^#+/)[0].length;
    const title = escapeHtml(line.replace(/^#{1,6}\s+/, '').trim());
    html += `<h${level}>${title}</h${level}>`;
    continue;
  }
  if (/^\|.*\|$/.test(line)) {
    const row = line.split('|').slice(1, -1).map(cell => escapeHtml(cell.trim()));
    if (i+1 < lines.length && /^\|[- :]+\|$/.test(lines[i+1])) {
      html += '<table border="1" style="border-collapse: collapse; width: 100%;">';
      html += '<thead><tr>' + row.map(cell => `<th style="padding:4px; background:#f0f0f0;">${cell}</th>`).join('') + '</tr></thead>';
      i += 1;
      html += '<tbody>';
      while (i+1 < lines.length && /^\|.*\|$/.test(lines[i+1])) {
        i += 1;
        const dataRow = lines[i].split('|').slice(1, -1).map(cell => escapeHtml(cell.trim()));
        html += '<tr>' + dataRow.map(cell => `<td style="padding:4px;">${cell}</td>`).join('') + '</tr>';
      }
      html += '</tbody></table>';
      continue;
    }
  }
  if (line.trim() === '') {
    html += '<p></p>';
  } else {
    html += `<p>${escapeHtml(line)}</p>`;
  }
}
html += '</body></html>';
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Wrote Word-compatible document to ${outPath}`);
