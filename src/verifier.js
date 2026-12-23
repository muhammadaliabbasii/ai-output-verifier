'use strict';
/*
 * AI Output Verifier
 * Signature: MAA-AIOV-2026-4V8R2
 * By Muhammad Ali Abbasi — https://muhammadaliabbasi.com
 * MIT License. Own code, zero dependencies.
 *
 * Scope honesty: a live website proves only that a website answered.
 * It does NOT prove a company is real, registered, honest, or that a
 * number on the page is true. Verdicts say exactly what was checked.
 */
const dns = require('node:dns').promises;
const fs = require('node:fs');

const VERDICTS = ['VERIFIED-LIVE', 'DEAD', 'UNSOURCED', 'CLAIMED', 'PLACEHOLDER', 'NOT-TESTED'];
const SEVERITY = { DEAD: 0, PLACEHOLDER: 1, CLAIMED: 2, UNSOURCED: 3, 'NOT-TESTED': 4, 'VERIFIED-LIVE': 5 };

const PLACEHOLDER_PATTERNS = [
  { re: /\bexample\.(com|org|net)\b/i, label: 'example domain' },
  { re: /\blorem ipsum\b/i, label: 'lorem ipsum filler' },
  { re: /\b(john|jane) doe\b/i, label: 'John/Jane Doe placeholder name' },
  { re: /\b555[-.\s]?01\d{2}\b/, label: '555-01xx fictional phone number' },
  { re: /\b(test|demo|sample|placeholder|your[-_ ]?(company|name|email|domain|website))@/i, label: 'placeholder email' },
  { re: /\b(yourcompany|your-company|companyname|acme (corp|inc|company|ltd))\b/i, label: 'placeholder company name' },
  { re: /\b(TBD|TODO|XXX+|N\/A)\b/, label: 'unfinished placeholder marker' },
  { re: /\bfoo(bar)?\.(com|org|net)\b/i, label: 'foo/bar placeholder domain' },
];

const VERIFICATION_PHRASES = [
  'verified', '100% confirmed', 'fully confirmed', 'confirmed', 'checked',
  'manually reviewed', 'manually verified', 'fact-checked', 'fact checked',
  'validated', 'cross-checked', 'cross checked', 'guaranteed accurate',
  'proven', 'certified', 'audited', 'double-checked', 'double checked',
];

const PARKED_SIGNALS = [
  'domain for sale', 'buy this domain', 'this domain is parked', 'parked domain',
  'domain parking', 'this page is parked', 'website coming soon', 'under construction',
  'sedo', 'dan.com', 'hugedomains', 'afternic',
];

const COMMON_CAPITALIZED = new Set([
  'The', 'This', 'That', 'These', 'Those', 'Here', 'There', 'Total', 'Summary',
  'Source', 'Sources', 'Note', 'Notes', 'Example', 'Sample', 'Report', 'Results',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', 'Monday', 'Tuesday',
  'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'AI Output',
  'Key Findings', 'Next Steps', 'Action Items',
]);

function normalize(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, ' ');
}

function isPlaceholder(value) {
  for (const p of PLACEHOLDER_PATTERNS) {
    if (p.re.test(value)) return p.label;
  }
  return null;
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  return false;
}

function splitLines(text) {
  return String(text).replace(/\r\n?/g, '\n').split('\n');
}

/* ---------- extraction ---------- */

function extractUrls(lines) {
  const found = [];
  const re = /https?:\/\/[^\s<>"')\]]+/gi;
  lines.forEach((line, i) => {
    let m;
    while ((m = re.exec(line)) !== null) {
      const url = m[0].replace(/[.,;:!?]+$/, '');
      found.push({ type: 'url', value: url, line: i + 1, context: line.trim() });
    }
  });
  return found;
}

function extractEmails(lines) {
  const found = [];
  const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  lines.forEach((line, i) => {
    let m;
    while ((m = re.exec(line)) !== null) {
      found.push({ type: 'email', value: m[0], line: i + 1, context: line.trim() });
    }
  });
  return found;
}

function extractBareDomains(lines, urls, emails) {
  const covered = new Set();
  for (const u of urls) { try { covered.add(new URL(u.value).hostname.toLowerCase()); } catch { /* ignore */ } }
  for (const e of emails) covered.add(e.value.split('@')[1].toLowerCase());
  const found = [];
  const re = /\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|ai|co|ae|uk|de|fr|in|pk|sa|qa|kw|om|bh|eg|za|ng|ke|app|dev|tech|agency|business|online|site|store|shop|info|biz|me|tv|cc|xyz)\b/gi;
  lines.forEach((line, i) => {
    const withoutUrls = line.replace(/https?:\/\/[^\s<>"')\]]+/gi, ' ').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ');
    let m;
    while ((m = re.exec(withoutUrls)) !== null) {
      const domain = m[0].toLowerCase();
      if (!covered.has(domain)) {
        found.push({ type: 'domain', value: domain, line: i + 1, context: line.trim() });
        covered.add(domain);
      }
    }
  });
  return found;
}

function extractCompanies(lines, format) {
  const found = [];
  const seen = new Set();
  const add = (name, lineNo, context) => {
    const clean = name.replace(/^[\s\-*#>\d.)\]]+/, '').replace(/[\s,;:]+$/, '').trim();
    if (!clean || clean.length < 3 || clean.length > 80) return;
    if (COMMON_CAPITALIZED.has(clean)) return;
    if (/^(https?|www\.)/i.test(clean)) return;
    const key = normalize(clean);
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ type: 'company', value: clean, line: lineNo, context: context.trim() });
  };

  lines.forEach((line, i) => {
    // List rows: "- Name — ..." / "1. Name: ..." / "* **Name** ..."
    const list = line.match(/^\s*(?:[-*+]|\d+[.)])\s+\*{0,2}([A-Z][A-Za-z0-9&.'-]*(?:\s+(?:[A-Z][A-Za-z0-9&.'-]*|&|of|the|and)){0,5})\*{0,2}\s*(?:[—–\-:|,(]|$)/);
    if (list) add(list[1], i + 1, line);
    // Markdown table first cell
    if (/^\s*\|/.test(line) && !/^\s*\|[\s:|-]+\|?\s*$/.test(line)) {
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      if (cells.length >= 2 && /^[A-Z]/.test(cells[0]) && !/^(name|company|total|item|metric)$/i.test(cells[0])) {
        add(cells[0].replace(/\*\*/g, ''), i + 1, line);
      }
    }
    // Capitalized sequences with a company suffix
    const suffix = /\b([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,4}\s+(?:Inc|Ltd|LLC|L\.L\.C\.|GmbH|FZE|FZ-LLC|PJSC|PLC|Corp|Corporation|Company|Group|Holdings|Agency|Studio|Labs|Technologies|Solutions|Systems|Partners|Consulting))\b\.?/g;
    let m;
    while ((m = suffix.exec(line)) !== null) add(m[1], i + 1, line);
  });

  if (format === 'csv') {
    const rows = parseCsv(lines.join('\n'));
    if (rows.length > 1) {
      const header = rows[0].map((h) => normalize(h));
      const col = header.findIndex((h) => /company|name|business|vendor|supplier/.test(h));
      if (col >= 0) {
        rows.slice(1).forEach((row, r) => {
          if (row[col]) add(row[col], r + 2, row.join(','));
        });
      }
    }
  }
  return found;
}

function extractNumbers(lines) {
  const found = [];
  const patterns = [
    { kind: 'percentage', re: /\b\d+(?:\.\d+)?\s?%/g },
    { kind: 'currency', re: /(?:\$|€|£|AED|USD|EUR|GBP|SAR|PKR|INR)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|thousand|k|m|bn))?/gi },
    { kind: 'large-number', re: /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g },
    { kind: 'multiplier', re: /\b\d+(?:\.\d+)?x\b/gi },
  ];
  lines.forEach((line, i) => {
    const claimed = [];
    for (const { kind, re } of patterns) {
      let m;
      while ((m = re.exec(line)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (claimed.some(([s, e]) => start < e && end > s)) continue;
        claimed.push([start, end]);
        found.push({ type: 'number', kind, value: m[0].trim(), line: i + 1, context: line.trim() });
      }
    }
  });
  return found;
}

function extractVerificationClaims(lines) {
  const found = [];
  lines.forEach((line, i) => {
    const lower = line.toLowerCase();
    for (const phrase of VERIFICATION_PHRASES) {
      if (lower.includes(phrase)) {
        found.push({ type: 'verification-claim', value: phrase, line: i + 1, context: line.trim() });
        break; // one claim item per line is enough
      }
    }
  });
  return found;
}

function extractPlaceholders(lines) {
  const found = [];
  lines.forEach((line, i) => {
    const label = isPlaceholder(line);
    if (label) {
      // Skip if the placeholder is only inside a URL/email already reported there;
      // still report standalone markers (lorem, John Doe, 555, TBD...).
      if (/example domain|foo\/bar/.test(label) && /(https?:\/\/|@)/.test(line)) return;
      found.push({ type: 'placeholder', value: label, line: i + 1, context: line.trim() });
    }
  });
  return found;
}

function findDuplicates(lines) {
  const seen = new Map();
  const found = [];
  lines.forEach((line, i) => {
    const key = normalize(line.replace(/^[\s\-*#>\d.)\]]+/, ''));
    if (key.length < 12) return;
    if (/^\|?[\s:|-]+$/.test(key)) return;
    if (seen.has(key)) {
      found.push({
        type: 'duplicate', value: line.trim().slice(0, 120), line: i + 1,
        context: line.trim(), firstLine: seen.get(key),
      });
    } else {
      seen.set(key, i + 1);
    }
  });
  return found;
}

/* ---------- tables / CSV ---------- */

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function numericCell(cell) {
  if (cell == null) return null;
  const cleaned = String(cell).replace(/[$€£,%\s]/g, '').replace(/^(AED|USD|EUR|GBP)/i, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

function checkTotalsInRows(rows, lineOffset) {
  const results = [];
  rows.forEach((row, r) => {
    const label = normalize(row[0] || '');
    if (!/^(total|sum|grand total|subtotal)\b/.test(label)) return;
    for (let c = 1; c < row.length; c++) {
      const stated = numericCell(row[c]);
      if (stated === null) continue;
      let sum = 0;
      let counted = 0;
      for (let k = 0; k < r; k++) {
        if (/^(total|sum|grand total|subtotal)\b/.test(normalize(rows[k][0] || ''))) continue;
        const v = numericCell(rows[k][c]);
        if (v !== null) { sum += v; counted++; }
      }
      if (counted < 2) continue;
      const ok = Math.abs(sum - stated) <= Math.max(0.01, Math.abs(stated) * 0.001);
      results.push({
        type: 'table-total',
        value: `${row[0].trim()} column ${c + 1}: stated ${stated}, rows add to ${round2(sum)}`,
        line: lineOffset + r + 1,
        context: row.join(' | '),
        verdict: ok ? 'VERIFIED-LIVE' : 'DEAD',
        evidence: ok
          ? `Arithmetic checked: ${counted} rows sum to the stated total.`
          : `Arithmetic does not add up: ${counted} rows sum to ${round2(sum)}, not ${stated}. Proven wrong inside the document itself.`,
      });
    }
  });
  return results;
}

function round2(n) { return Math.round(n * 100) / 100; }

function extractTableTotals(lines, format) {
  const results = [];
  if (format === 'csv') {
    results.push(...checkTotalsInRows(parseCsv(lines.join('\n')), 0));
  }
  // Markdown tables: consecutive pipe lines
  let block = [];
  let start = 0;
  const flush = () => {
    if (block.length >= 3) {
      const rows = block
        .filter((l) => !/^\s*\|[\s:|-]+\|?\s*$/.test(l))
        .map((l) => l.split('|').map((c) => c.trim()).filter((c, idx, arr) => !(idx === 0 && c === '') && !(idx === arr.length - 1 && c === '')));
      results.push(...checkTotalsInRows(rows.slice(1), start + 1));
    }
    block = [];
  };
  lines.forEach((line, i) => {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!block.length) start = i;
      block.push(line);
    } else flush();
  });
  flush();
  return results;
}

/* ---------- network checks ---------- */

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: 'manual' });
  } finally {
    clearTimeout(timer);
  }
}

async function checkUrl(url, opts) {
  let parsed;
  try { parsed = new URL(url); } catch { return { verdict: 'DEAD', evidence: 'URL cannot be parsed.' }; }
  if (!opts.allowPrivate && isPrivateHost(parsed.hostname)) {
    return { verdict: 'NOT-TESTED', evidence: `Private/local host ${parsed.hostname} not fetched (SSRF guard). Use --allow-private only for your own systems.` };
  }
  const chain = [];
  let current = url;
  for (let hop = 0; hop <= 5; hop++) {
    let res;
    try {
      res = await fetchWithTimeout(current, {
        method: 'GET',
        headers: { 'user-agent': 'AI-Output-Verifier/1.0 (+https://muhammadaliabbasi.com)', accept: 'text/html,*/*' },
      }, opts.timeoutMs);
    } catch (err) {
      const reason = err.name === 'AbortError' ? `timed out after ${opts.timeoutMs}ms` : (err.cause && err.cause.code) || err.message;
      return { verdict: 'DEAD', evidence: `Fetch failed (${reason}). Host did not answer.` };
    }
    chain.push(`${res.status} ${current}`);
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      try { await res.body?.cancel(); } catch { /* ignore */ }
      if (!loc) return { verdict: 'DEAD', evidence: `Redirect ${res.status} with no Location header.` };
      current = new URL(loc, current).toString();
      if (!opts.allowPrivate && isPrivateHost(new URL(current).hostname)) {
        return { verdict: 'NOT-TESTED', evidence: `Redirect leads to private/local host; not followed (SSRF guard). Chain: ${chain.join(' -> ')}` };
      }
      continue;
    }
    let body = '';
    try {
      const reader = res.body && res.body.getReader();
      if (reader) {
        const decoder = new TextDecoder();
        while (body.length < 65536) {
          const { done, value } = await reader.read();
          if (done) break;
          body += decoder.decode(value, { stream: true });
        }
        try { await reader.cancel(); } catch { /* ignore */ }
      }
    } catch { /* body read failure does not change status verdict */ }
    const titleMatch = body.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim().replace(/\s+/g, ' ') : '';
    const haystack = `${title} ${body.slice(0, 20000)}`.toLowerCase();
    const parked = PARKED_SIGNALS.find((s) => haystack.includes(s));
    const finalHost = new URL(current).hostname.toLowerCase();
    const domainToken = finalHost.replace(/^www\./, '').split('.')[0];
    const titleNote = title
      ? ` Page title: "${title}"${title.toLowerCase().replace(/[^a-z0-9]/g, '').includes(domainToken.replace(/[^a-z0-9]/g, '')) ? ' (matches domain name)' : ' (does not contain the domain name — check it is the right site)'}.`
      : ' No page title found.';
    const chainNote = chain.length > 1 ? ` Redirect chain: ${chain.join(' -> ')}.` : '';
    if (res.status >= 200 && res.status < 300) {
      if (parked) {
        return { verdict: 'DEAD', evidence: `HTTP ${res.status} but page looks parked/for sale ("${parked}"). A parked page is not a real business site.${titleNote}${chainNote}` };
      }
      return { verdict: 'VERIFIED-LIVE', evidence: `HTTP ${res.status}, site answered.${titleNote}${chainNote} Live site only — does not prove the company or its claims are real.` };
    }
    if (res.status === 404 || res.status === 410) {
      return { verdict: 'DEAD', evidence: `HTTP ${res.status} — page does not exist.${chainNote}` };
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      return { verdict: 'NOT-TESTED', evidence: `HTTP ${res.status} — site blocked the checker (login/bot protection/rate limit). Cannot conclude dead or alive.${chainNote}` };
    }
    return { verdict: 'NOT-TESTED', evidence: `HTTP ${res.status} — inconclusive, check manually.${chainNote}` };
  }
  return { verdict: 'DEAD', evidence: `Too many redirects (>5). Chain: ${chain.join(' -> ')}` };
}

async function checkDomain(domain, opts) {
  if (!opts.allowPrivate && isPrivateHost(domain)) {
    return { verdict: 'NOT-TESTED', evidence: 'Private/local host not checked (SSRF guard).' };
  }
  try {
    const records = await dns.lookup(domain, { all: true });
    return { verdict: 'VERIFIED-LIVE', evidence: `Domain resolves (${records.map((r) => r.address).join(', ')}). Resolving only — does not prove a real company.` };
  } catch (err) {
    return { verdict: 'DEAD', evidence: `Domain does not resolve (${err.code || err.message}).` };
  }
}

async function checkEmail(email, opts) {
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    return { verdict: 'DEAD', evidence: 'Email format is invalid.' };
  }
  const domain = email.split('@')[1].toLowerCase();
  if (!opts.allowPrivate && isPrivateHost(domain)) {
    return { verdict: 'NOT-TESTED', evidence: 'Private/local domain not checked (SSRF guard).' };
  }
  try {
    const mx = await dns.resolveMx(domain);
    if (mx && mx.length) {
      return { verdict: 'VERIFIED-LIVE', evidence: `Domain ${domain} has MX records (${mx.map((r) => r.exchange).slice(0, 3).join(', ')}), so it accepts mail. Mailbox itself not proven — no mail was sent.` };
    }
    return { verdict: 'DEAD', evidence: `Domain ${domain} has no MX records; mail to it will bounce.` };
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA') {
      try {
        await dns.lookup(domain);
        return { verdict: 'NOT-TESTED', evidence: `Domain ${domain} resolves but publishes no MX; mail may still be accepted via fallback. Check manually.` };
      } catch {
        return { verdict: 'DEAD', evidence: `Domain ${domain} does not exist; mail will bounce.` };
      }
    }
    return { verdict: 'NOT-TESTED', evidence: `MX lookup failed (${err.code || err.message}); inconclusive.` };
  }
}

/* ---------- orchestration ---------- */

function dedupeItems(items) {
  const seen = new Map();
  for (const item of items) {
    const key = `${item.type}:${normalize(item.value)}`;
    if (['url', 'email', 'domain', 'company'].includes(item.type) && seen.has(key)) {
      seen.get(key).occurrences = (seen.get(key).occurrences || 1) + 1;
    } else {
      seen.set(key + ':' + item.line, item);
      if (['url', 'email', 'domain', 'company'].includes(item.type)) seen.set(key, item);
    }
  }
  return [...new Set(seen.values())];
}

function hasSourceNearby(lines, lineNo) {
  const same = lines[lineNo - 1] || '';
  if (/https?:\/\//.test(same) || /\[\d+\]/.test(same) || /\bsource\s*:/i.test(same)) return true;
  // Adjacent lines count only when they explicitly present themselves as a
  // source/citation, so a link in the next unrelated sentence does not
  // "source" every number above it.
  for (const i of [lineNo - 2, lineNo]) {
    const line = (lines[i] || '').trim();
    if (/^(source|sources|reference|references)\s*:/i.test(line) || /^\[\d+\]/.test(line)) return true;
  }
  return false;
}

async function runPool(tasks, concurrency, delayMs) {
  let index = 0;
  async function worker() {
    while (index < tasks.length) {
      const task = tasks[index++];
      await task();
      if (delayMs > 0 && index < tasks.length) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, tasks.length || 1)) }, worker));
}

function loadCache(cacheFile) {
  if (!cacheFile) return {};
  try { return JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { return {}; }
}

function saveCache(cacheFile, cache) {
  if (!cacheFile) return;
  try { fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2)); } catch { /* cache is best-effort */ }
}

async function verifyText(text, options = {}) {
  const opts = {
    offline: false, timeoutMs: 8000, concurrency: 3, delayMs: 250,
    allowPrivate: false, cacheFile: null, format: 'text', ...options,
  };
  const lines = splitLines(text);
  const urls = extractUrls(lines);
  const emails = extractEmails(lines);
  const items = dedupeItems([
    ...urls,
    ...emails,
    ...extractBareDomains(lines, urls, emails),
    ...extractCompanies(lines, opts.format),
    ...extractNumbers(lines),
    ...extractVerificationClaims(lines),
    ...extractPlaceholders(lines),
    ...findDuplicates(lines),
  ]);
  items.push(...extractTableTotals(lines, opts.format));

  const cache = loadCache(opts.cacheFile);
  const networkTasks = [];

  for (const item of items) {
    const placeholderLabel = isPlaceholder(item.value) || (item.type === 'placeholder' ? item.value : null);
    if (item.type === 'placeholder') {
      item.verdict = 'PLACEHOLDER';
      item.evidence = `Placeholder/filler content (${item.value}). Real output should not contain this.`;
      continue;
    }
    if (item.type === 'duplicate') {
      item.verdict = 'CLAIMED';
      item.evidence = `Same row already appears on line ${item.firstLine}. Duplicates inflate counts and suggest copy-paste fabrication.`;
      continue;
    }
    if (item.type === 'table-total') continue; // verdict set during extraction
    if (item.type === 'number') {
      if (hasSourceNearby(lines, item.line)) {
        item.verdict = 'NOT-TESTED';
        item.evidence = 'A source link/citation is nearby, but the number itself was not checked against that source. Open the source and compare.';
      } else {
        item.verdict = 'UNSOURCED';
        item.evidence = `No source link or citation on this line or the lines around it. AI numbers without a source are claims, not facts.`;
      }
      continue;
    }
    if (item.type === 'verification-claim') {
      if (hasSourceNearby(lines, item.line)) {
        item.verdict = 'NOT-TESTED';
        item.evidence = `Text claims "${item.value}" and a link is nearby, but the claim was not proven by opening it. Check the evidence yourself.`;
      } else {
        item.verdict = 'CLAIMED';
        item.evidence = `Text claims "${item.value}" with no evidence link nearby. Claimed is not proven — AI often invents verification it never did.`;
      }
      continue;
    }
    if (item.type === 'company') {
      if (placeholderLabel) {
        item.verdict = 'PLACEHOLDER';
        item.evidence = `Placeholder company name (${placeholderLabel}).`;
        continue;
      }
      const lineUrls = urls.filter((u) => u.line === item.line);
      if (!lineUrls.length) {
        item.verdict = 'UNSOURCED';
        item.evidence = 'Company named with no website or source on the same line. Cannot confirm it exists from this output alone.';
        continue;
      }
      item.pendingUrl = lineUrls[0].value;
      // verdict filled after the URL check below
      continue;
    }
    // url / email / domain
    if (opts.offline) {
      if (placeholderLabel) {
        item.verdict = 'PLACEHOLDER';
        item.evidence = `Placeholder (${placeholderLabel}). Offline mode: not fetched.`;
      } else {
        item.verdict = 'NOT-TESTED';
        item.evidence = 'Offline mode: not fetched/looked up.';
      }
      continue;
    }
    const cacheKey = `${item.type}:${normalize(item.value)}`;
    if (cache[cacheKey]) {
      item.verdict = cache[cacheKey].verdict;
      item.evidence = cache[cacheKey].evidence + ' (from cache)';
      if (placeholderLabel && item.verdict === 'VERIFIED-LIVE') {
        item.verdict = 'PLACEHOLDER';
        item.evidence = `Placeholder (${placeholderLabel}), even though it answers. ${item.evidence}`;
      }
      continue;
    }
    networkTasks.push(async () => {
      let result;
      if (item.type === 'url') result = await checkUrl(item.value, opts);
      else if (item.type === 'email') result = await checkEmail(item.value, opts);
      else result = await checkDomain(item.value, opts);
      item.verdict = result.verdict;
      item.evidence = result.evidence;
      if (placeholderLabel && item.verdict === 'VERIFIED-LIVE') {
        item.verdict = 'PLACEHOLDER';
        item.evidence = `Placeholder (${placeholderLabel}), even though it answers. ${result.evidence}`;
      }
      cache[cacheKey] = { verdict: item.verdict, evidence: item.evidence };
    });
  }

  await runPool(networkTasks, opts.concurrency, opts.delayMs);
  saveCache(opts.cacheFile, cache);

  // Company verdicts follow their same-line URL, with honest scope.
  const urlByValue = new Map(items.filter((i) => i.type === 'url').map((i) => [i.value, i]));
  for (const item of items) {
    if (item.type === 'company' && item.pendingUrl) {
      const urlItem = urlByValue.get(item.pendingUrl);
      const urlVerdict = urlItem ? urlItem.verdict : 'NOT-TESTED';
      if (urlVerdict === 'VERIFIED-LIVE') {
        item.verdict = 'VERIFIED-LIVE';
        item.evidence = `Website on the same line is live (${item.pendingUrl}). That proves a site answers — NOT that the company is real, registered, or honest. Check registration/reviews before trusting it.`;
      } else if (urlVerdict === 'DEAD' || urlVerdict === 'PLACEHOLDER') {
        item.verdict = urlVerdict;
        item.evidence = `Website on the same line is ${urlVerdict.toLowerCase()} (${item.pendingUrl}). Treat this company as unproven until you find independent proof.`;
      } else {
        item.verdict = 'NOT-TESTED';
        item.evidence = `Website on the same line could not be conclusively checked (${item.pendingUrl}, ${urlVerdict}). Company existence not proven.`;
      }
      delete item.pendingUrl;
    }
    if (!item.verdict) {
      item.verdict = 'NOT-TESTED';
      item.evidence = item.evidence || 'Not checked.';
    }
  }

  items.sort((a, b) => (SEVERITY[a.verdict] - SEVERITY[b.verdict]) || (a.line - b.line));

  const counts = {};
  for (const v of VERDICTS) counts[v] = 0;
  for (const item of items) counts[item.verdict]++;

  // Trust score: NOT-TESTED excluded. VERIFIED-LIVE = 1, UNSOURCED/CLAIMED = 0.25
  // (unproven, not proven false), DEAD/PLACEHOLDER = 0.
  const scored = items.filter((i) => i.verdict !== 'NOT-TESTED');
  let score = null;
  if (scored.length) {
    const points = scored.reduce((sum, i) => {
      if (i.verdict === 'VERIFIED-LIVE') return sum + 1;
      if (i.verdict === 'UNSOURCED' || i.verdict === 'CLAIMED') return sum + 0.25;
      return sum;
    }, 0);
    score = Math.round((points / scored.length) * 100);
  }

  return {
    tool: 'AI Output Verifier',
    signature: 'MAA-AIOV-2026-4V8R2',
    generatedAt: new Date().toISOString(),
    offline: opts.offline,
    trustScore: score,
    scoreFormula: 'NOT-TESTED excluded. VERIFIED-LIVE=1, UNSOURCED/CLAIMED=0.25, DEAD/PLACEHOLDER=0, averaged x100.',
    scopeLimits: [
      'A live website does not prove a company is real, registered, or honest.',
      'Numbers with a nearby source are NOT-TESTED, not verified; open the source.',
      'Email check proves the domain accepts mail (MX), not that the mailbox exists. No mail is sent.',
      'Blocked sites (403/429) are NOT-TESTED, not dead.',
    ],
    counts,
    totalItems: items.length,
    items: items.map(({ type, kind, value, line, context, verdict, evidence, occurrences }) => ({
      type, ...(kind ? { kind } : {}), value, line, context, verdict, evidence,
      ...(occurrences ? { occurrences } : {}),
    })),
  };
}

function detectFormat(filename, text) {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  if (ext === 'csv') return 'csv';
  if (ext === 'json') return 'json';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  const trimmed = String(text).trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { JSON.parse(trimmed); return 'json'; } catch { /* fall through */ }
  }
  return 'text';
}

function jsonToLines(text) {
  try {
    const data = JSON.parse(text);
    const lines = [];
    const walk = (node, path) => {
      if (typeof node === 'string') lines.push(`${path}: ${node}`);
      else if (typeof node === 'number') lines.push(`${path}: ${node}`);
      else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`));
      else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
      }
    };
    walk(data, '');
    return lines.join('\n');
  } catch {
    return text;
  }
}

module.exports = {
  verifyText, detectFormat, jsonToLines, isPlaceholder, isPrivateHost,
  parseCsv, numericCell, extractUrls, extractEmails, extractCompanies,
  extractNumbers, extractVerificationClaims, findDuplicates, VERDICTS, SEVERITY,
};
