const fs = require('fs');
const path = require('path');

const filePath = path.resolve(__dirname, 'expenses.csv');
const text = fs.readFileSync(filePath, 'utf8');
const lines = text.trim().split(/\r?\n/);
const header = lines.shift().split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(h => h.trim().toLowerCase());

function parseRow(line) {
  const parts = line.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/).map(p => p.replace(/^\"|\"$/g, '').trim());
  const row = {};
  header.forEach((key, idx) => row[key] = parts[idx] || '');
  return row;
}

const rows = lines.map(parseRow);

function parseDate(value) {
  const s = value && value.trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseAmount(value) {
  const s = value && value.trim();
  if (!s) return null;
  const n = Number(s.replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? null : n;
}

const mapping = {
  'it': 'IT',
  'information technology': 'IT',
  'informationtechnology': 'IT',
  'information technology ': 'IT',
  'marketing': 'Marketing',
  'travel': 'Travel',
  'office supplies': 'Office Supplies',
  'office_supply': 'Office Supplies',
  'equipment': 'Equipment',
  'facilities': 'Facilities',
  'professional services': 'Professional Services',
  'professionalservices': 'Professional Services',
  'professional_services': 'Professional Services',
  'facilities': 'Facilities',
  'office supplies': 'Office Supplies',
};

function normalizeCategory(raw) {
  if (!raw || !raw.trim()) return '(Missing)';
  const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (mapping[key]) return mapping[key];
  return key.split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

const parsed = rows.map(r => {
  const date = parseDate(r.date);
  const amount = parseAmount(r.amount);
  return {
    date,
    amount,
    category: normalizeCategory(r.category),
    vendor: r.vendor.trim(),
    department: r.department.trim(),
    rawCategory: r.category.trim(),
  };
});

const valid = parsed.filter(r => r.date && r.amount !== null);
const missingAmount = parsed.filter(r => r.date && r.amount === null);
const missingDate = parsed.filter(r => !r.date);

if (valid.length === 0) {
  throw new Error('No valid rows to analyze.');
}

const maxDate = valid.reduce((a,b) => (a.date > b.date ? a : b)).date;
const currentYear = maxDate.getFullYear();
const currentMonth = maxDate.getMonth() + 1;

const ytdCurrent = valid.filter(r => r.date.getFullYear() === currentYear && r.date.getMonth()+1 <= currentMonth).reduce((sum,r)=>sum+r.amount,0);
const ytdLast = valid.filter(r => r.date.getFullYear() === currentYear-1 && r.date.getMonth()+1 <= currentMonth).reduce((sum,r)=>sum+r.amount,0);
const ytdPct = ytdLast === 0 ? null : (ytdCurrent - ytdLast) / Math.abs(ytdLast);

const monthly = {};
valid.forEach(r => {
  const key = `${r.date.getFullYear()}-${String(r.date.getMonth()+1).padStart(2,'0')}`;
  monthly[key] = (monthly[key] || 0) + r.amount;
});
const monthlySorted = Object.entries(monthly).sort((a,b)=>a[0].localeCompare(b[0]));

const categoryTotals = {};
valid.forEach(r => { categoryTotals[r.category] = (categoryTotals[r.category] || 0) + r.amount; });
const categorySorted = Object.entries(categoryTotals).sort((a,b)=>b[1]-a[1]);

const categoryMonth = {};
valid.forEach(r => {
  const key = `${r.category}||${r.date.getFullYear()}-${String(r.date.getMonth()+1).padStart(2,'0')}`;
  categoryMonth[key] = (categoryMonth[key] || 0) + r.amount;
});

const categoryStats = {};
Object.entries(categoryMonth).forEach(([k,v]) => {
  const [cat] = k.split('||');
  if (!categoryStats[cat]) categoryStats[cat]=[];
  categoryStats[cat].push(v);
});

const categorySpikes = [];
Object.entries(categoryMonth).forEach(([k,v]) => {
  const [cat, ym] = k.split('||');
  const values = categoryStats[cat];
  if (values.length < 2) return;
  const mean = values.reduce((s,x)=>s+x,0)/values.length;
  const variance = values.reduce((s,x)=>s+Math.pow(x-mean,2),0)/values.length;
  const sd = Math.sqrt(variance);
  if (sd === 0) return;
  const z = (v - mean) / sd;
  if (Math.abs(z) >= 2) {
    categorySpikes.push({category:cat, month:ym, amount:v, zscore:z});
  }
});
const spikesSorted = categorySpikes.sort((a,b)=>Math.abs(b.zscore)-Math.abs(a.zscore)).slice(0,20);

const currentCatYTD = {};
const lastCatYTD = {};
valid.forEach(r => {
  const year = r.date.getFullYear();
  const month = r.date.getMonth() + 1;
  if (year === currentYear && month <= currentMonth) currentCatYTD[r.category] = (currentCatYTD[r.category] || 0) + r.amount;
  if (year === currentYear - 1 && month <= currentMonth) lastCatYTD[r.category] = (lastCatYTD[r.category] || 0) + r.amount;
});

const leakage = Object.entries(currentCatYTD).map(([cat,cur]) => {
  const prev = lastCatYTD[cat] || 0;
  return {category:cat,current:cur,prior:prev,delta:cur-prev};
}).sort((a,b)=>b.delta-a.delta).slice(0,10);

function fmt(x){ return `$${x.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`; }

let report = '# Expenses Summary Report\n\n';
report += `Generated: ${new Date().toISOString().slice(0,10)}\n\n`;
report += '## Executive summary\n\n';
report += `- Data covers ${monthlySorted[0][0]} through ${monthlySorted[monthlySorted.length-1][0]}.\n`;
report += `- The latest available data month is ${currentYear}-${String(currentMonth).padStart(2,'0')}.\n`;
report += `- Total spending YTD in ${currentYear} is **${fmt(ytdCurrent)}**; same period last year was **${fmt(ytdLast)}**.${ytdPct===null ? ' (No prior year comparison available)' : ` This is a ${ (ytdPct>=0?'+':'') + (ytdPct*100).toFixed(1)}% change.`}\n`;
report += `- There are ${missingAmount.length} rows with missing or invalid amounts, and ${missingDate.length} rows with invalid dates. Those rows were excluded from the numeric analysis.\n\n`;
report += '## Monthly trend\n\n';
report += '| Month | Spend |\n|---|---:|\n';
monthlySorted.forEach(([ym,amt]) => { report += `| ${ym} | ${fmt(amt)} |\n`; });
report += '\n';

report += '## Top categories by total spend\n\n';
report += '| Category | Total spend |\n|---|---:|\n';
categorySorted.slice(0,10).forEach(([cat,amt]) => { report += `| ${cat} | ${fmt(amt)} |\n`; });
report += '\n';

report += '## Category-month spike flags\n\n';
if (spikesSorted.length === 0) {
  report += 'No category/month spikes exceeded a z-score threshold of 2.0.\n\n';
} else {
  report += '| Category | Month | Spend | Z-score |\n|---|---|---:|---:|\n';
  spikesSorted.forEach(({category,month,amount,zscore}) => {
    report += `| ${category} | ${month} | ${fmt(amount)} | ${zscore.toFixed(2)} |\n`;
  });
  report += '\n';
}

report += '## Budget leakage signals\n\n';
report += 'This section highlights categories where YTD spend is most above the same months last year.\n\n';
report += '| Category | Current YTD | Prior YTD | Delta |\n|---|---:|---:|---:|\n';
leakage.forEach(({category,current,prior,delta}) => {
  report += `| ${category} | ${fmt(current)} | ${fmt(prior)} | ${fmt(delta)} |\n`;
});
report += '\n';

report += '## Data quality notes\n\n';
report += '- Categories normalized for casing and common variants (e.g. IT / Information Technology, Marketing / marketing).\n';
report += '- Missing or invalid numeric amounts were removed from totals.\n';
report += '- The analysis assumes the dates are ISO-formatted and uses the latest observed month as the current reporting month.\n';

fs.writeFileSync(path.resolve(__dirname, 'expenses_summary.md'), report, 'utf8');
console.log('Report written to expenses_summary.md');
