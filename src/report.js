'use strict';
/* AI Output Verifier — report rendering. Signature: MAA-AIOV-2026-4V8R2 */

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function csvCell(s) {
  const v = String(s ?? '');
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

const VERDICT_COLORS = {
  DEAD: '#b42318', PLACEHOLDER: '#b54708', CLAIMED: '#93370d',
  UNSOURCED: '#854d0e', 'NOT-TESTED': '#475467', 'VERIFIED-LIVE': '#027a48',
};

function renderCsv(report) {
  const rows = [['verdict', 'type', 'value', 'line', 'evidence', 'context']];
  for (const item of report.items) {
    rows.push([item.verdict, item.type, item.value, item.line, item.evidence, item.context]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

function renderHtml(report, inputName) {
  const score = report.trustScore === null ? 'n/a (nothing could be scored)' : `${report.trustScore}/100`;
  const countRows = Object.entries(report.counts)
    .map(([v, n]) => `<tr><td><span class="badge" style="background:${VERDICT_COLORS[v]}">${v}</span></td><td>${n}</td></tr>`)
    .join('');
  const itemRows = report.items.map((item) => `
    <tr>
      <td><span class="badge" style="background:${VERDICT_COLORS[item.verdict]}">${item.verdict}</span></td>
      <td>${escapeHtml(item.type)}</td>
      <td class="value">${escapeHtml(item.value)}${item.occurrences ? ` <small>(x${item.occurrences})</small>` : ''}</td>
      <td>${item.line}</td>
      <td>${escapeHtml(item.evidence)}<div class="context">${escapeHtml(item.context)}</div></td>
    </tr>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Output Verifier report — ${escapeHtml(inputName || 'input')}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 2rem auto; max-width: 1100px; padding: 0 1rem; color: #101828; }
  h1 { font-size: 1.6rem; margin-bottom: .25rem; }
  .sub { color: #475467; margin-top: 0; }
  .score { font-size: 2.2rem; font-weight: 700; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { border: 1px solid #d0d5dd; padding: .5rem .6rem; text-align: left; vertical-align: top; font-size: .92rem; }
  th { background: #f2f4f7; }
  .badge { color: #fff; border-radius: 999px; padding: .1rem .55rem; font-size: .78rem; font-weight: 600; white-space: nowrap; }
  .value { font-weight: 600; word-break: break-word; }
  .context { color: #667085; font-size: .82rem; margin-top: .3rem; word-break: break-word; }
  .limits { background: #fffaeb; border: 1px solid #fedf89; border-radius: 8px; padding: .8rem 1rem; }
  footer { color: #667085; font-size: .85rem; margin-top: 2rem; }
</style>
</head>
<body>
<h1>AI Output Verifier report</h1>
<p class="sub">Input: ${escapeHtml(inputName || 'input')} · Generated: ${escapeHtml(report.generatedAt)}${report.offline ? ' · Offline mode' : ''} · Items checked: ${report.totalItems}</p>
<p>Trust score<br><span class="score">${score}</span></p>
<p class="sub">${escapeHtml(report.scoreFormula)}</p>
<table><thead><tr><th>Verdict</th><th>Count</th></tr></thead><tbody>${countRows}</tbody></table>
<div class="limits"><strong>Scope limits — read before trusting this report:</strong>
<ul>${report.scopeLimits.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>
<h2>Findings, worst first</h2>
<table>
<thead><tr><th>Verdict</th><th>Type</th><th>Value</th><th>Line</th><th>Evidence</th></tr></thead>
<tbody>${itemRows || '<tr><td colspan="5">Nothing checkable was extracted from this input.</td></tr>'}</tbody>
</table>
<footer>AI Output Verifier by Muhammad Ali Abbasi — <a href="https://muhammadaliabbasi.com">muhammadaliabbasi.com</a> · Signature MAA-AIOV-2026-4V8R2 · MIT License</footer>
</body>
</html>
`;
}

module.exports = { renderHtml, renderCsv, escapeHtml };
