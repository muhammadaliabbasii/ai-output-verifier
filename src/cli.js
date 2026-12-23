#!/usr/bin/env node
'use strict';
/*
 * AI Output Verifier CLI
 * Signature: MAA-AIOV-2026-4V8R2
 * By Muhammad Ali Abbasi — https://muhammadaliabbasi.com
 */
const fs = require('node:fs');
const path = require('node:path');
const { verifyText, detectFormat, jsonToLines } = require('./verifier');
const { renderHtml, renderCsv } = require('./report');

function usage() {
  console.log(`AI Output Verifier — check AI output before you trust or send it.
By Muhammad Ali Abbasi (muhammadaliabbasi.com)

Usage:
  node src/cli.js <input-file> [options]

Input: text, markdown, CSV, or JSON file containing AI output.

Options:
  --offline            No network checks (extraction, placeholders,
                       unsourced numbers, claims, duplicates, totals)
  --out <dir>          Report directory (default: ./ai-output-verifier-report)
  --format <list>      html,json,csv (default: all three)
  --timeout <ms>       Per-request timeout (default: 8000)
  --concurrency <n>    Parallel network checks (default: 3)
  --delay <ms>         Delay between checks per worker (default: 250)
  --cache <file>       Cache network results in this JSON file
  --allow-private      Also fetch private/local hosts (your own systems only)
  --help               Show this help

Verdicts: VERIFIED-LIVE / DEAD / UNSOURCED / CLAIMED / PLACEHOLDER / NOT-TESTED
A live website does NOT prove a company is real. Read the scope limits
in the report.`);
}

function parseArgs(argv) {
  const args = { input: null, offline: false, out: 'ai-output-verifier-report', format: ['html', 'json', 'csv'], timeoutMs: 8000, concurrency: 3, delayMs: 250, cacheFile: null, allowPrivate: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--offline') args.offline = true;
    else if (a === '--allow-private') args.allowPrivate = true;
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--format') args.format = argv[++i].split(',').map((s) => s.trim().toLowerCase());
    else if (a === '--timeout') args.timeoutMs = Number(argv[++i]);
    else if (a === '--concurrency') args.concurrency = Number(argv[++i]);
    else if (a === '--delay') args.delayMs = Number(argv[++i]);
    else if (a === '--cache') args.cacheFile = argv[++i];
    else if (!a.startsWith('--') && !args.input) args.input = a;
    else { console.error(`Unknown argument: ${a}`); args.help = true; }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.input) { usage(); process.exit(args.input ? 0 : 1); }
  if (!fs.existsSync(args.input)) {
    console.error(`Input file not found: ${args.input}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(args.input, 'utf8');
  const format = detectFormat(args.input, raw);
  const text = format === 'json' ? jsonToLines(raw) : raw;

  const report = await verifyText(text, {
    offline: args.offline,
    timeoutMs: args.timeoutMs,
    concurrency: args.concurrency,
    delayMs: args.delayMs,
    cacheFile: args.cacheFile,
    allowPrivate: args.allowPrivate,
    format,
  });

  fs.mkdirSync(args.out, { recursive: true });
  const written = [];
  if (args.format.includes('html')) {
    const p = path.join(args.out, 'report.html');
    fs.writeFileSync(p, renderHtml(report, path.basename(args.input)));
    written.push(p);
  }
  if (args.format.includes('json')) {
    const p = path.join(args.out, 'report.json');
    fs.writeFileSync(p, JSON.stringify(report, null, 2));
    written.push(p);
  }
  if (args.format.includes('csv')) {
    const p = path.join(args.out, 'report.csv');
    fs.writeFileSync(p, renderCsv(report));
    written.push(p);
  }

  console.log(`Checked ${report.totalItems} item(s) from ${args.input}${args.offline ? ' (offline)' : ''}.`);
  for (const [verdict, n] of Object.entries(report.counts)) {
    if (n) console.log(`  ${verdict}: ${n}`);
  }
  console.log(`Trust score: ${report.trustScore === null ? 'n/a (nothing scored)' : report.trustScore + '/100'} (NOT-TESTED excluded)`);
  const worst = report.items.filter((i) => i.verdict === 'DEAD' || i.verdict === 'PLACEHOLDER');
  if (worst.length) {
    console.log('Worst findings:');
    for (const item of worst.slice(0, 10)) console.log(`  [${item.verdict}] line ${item.line}: ${item.value}`);
  }
  console.log(`Reports written: ${written.join(', ')}`);
  console.log('Reminder: a live website does not prove a company is real. Read scope limits in the report.');
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exit(1);
});
