'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  verifyText, detectFormat, jsonToLines, isPlaceholder, isPrivateHost, parseCsv,
} = require('../src/verifier');
const { renderHtml, renderCsv } = require('../src/report');

const sample = fs.readFileSync(path.join(__dirname, '..', 'examples', 'sample-ai-output.md'), 'utf8');

function find(report, type, valuePart) {
  return report.items.find((i) => i.type === type && i.value.toLowerCase().includes(valuePart.toLowerCase()));
}

test('fabricated sample: verification claim without evidence is CLAIMED', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  const claim = report.items.find((i) => i.type === 'verification-claim');
  assert.ok(claim);
  assert.equal(claim.verdict, 'CLAIMED');
});

test('fabricated sample: placeholders are PLACEHOLDER', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  assert.equal(find(report, 'url', 'example.com').verdict, 'PLACEHOLDER');
  assert.equal(find(report, 'email', 'example.com').verdict, 'PLACEHOLDER');
  assert.ok(report.items.some((i) => i.verdict === 'PLACEHOLDER' && /doe|555|acme/i.test(i.value + i.context)));
});

test('fabricated sample: unsourced numbers and company are UNSOURCED', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  assert.equal(find(report, 'number', '38%').verdict, 'UNSOURCED');
  assert.equal(find(report, 'number', '$4.2').verdict, 'UNSOURCED');
  assert.equal(find(report, 'company', 'Northwind').verdict, 'UNSOURCED');
});

test('sourced number is NOT-TESTED, not verified', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  assert.equal(find(report, 'number', '3x').verdict, 'NOT-TESTED');
});

test('duplicate row is flagged', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  assert.ok(report.items.some((i) => i.type === 'duplicate'));
});

test('wrong table total is DEAD, correct total is VERIFIED-LIVE', async () => {
  const bad = await verifyText(sample, { offline: true, format: 'markdown' });
  assert.equal(find(bad, 'table-total', '250').verdict, 'DEAD');
  const goodText = '| Item | N |\n| --- | --- |\n| Alpha Studio | 120 |\n| Beta Labs | 80 |\n| Total | 200 |';
  const good = await verifyText(goodText, { offline: true, format: 'markdown' });
  assert.equal(find(good, 'table-total', '200').verdict, 'VERIFIED-LIVE');
});

test('offline URLs are NOT-TESTED and excluded from score', async () => {
  const report = await verifyText('See https://some-real-site-xyz.com/page for details.', { offline: true });
  assert.equal(find(report, 'url', 'some-real-site').verdict, 'NOT-TESTED');
  assert.equal(report.trustScore, null);
});

test('items sorted worst first', async () => {
  const report = await verifyText(sample, { offline: true, format: 'markdown' });
  const order = { DEAD: 0, PLACEHOLDER: 1, CLAIMED: 2, UNSOURCED: 3, 'NOT-TESTED': 4, 'VERIFIED-LIVE': 5 };
  for (let i = 1; i < report.items.length; i++) {
    assert.ok(order[report.items[i].verdict] >= order[report.items[i - 1].verdict]);
  }
});

test('CSV input: company column and totals', async () => {
  const csv = 'Company,Leads\nAlpha Studio,10\nBeta Labs,20\nTotal,99\n';
  const report = await verifyText(csv, { offline: true, format: 'csv' });
  assert.ok(find(report, 'company', 'Alpha'));
  assert.equal(find(report, 'table-total', '99').verdict, 'DEAD');
});

test('JSON input is flattened and checked', async () => {
  const json = JSON.stringify({ companies: [{ name: 'Fake Ventures Ltd', site: 'https://example.com' }], claim: 'verified' });
  const report = await verifyText(jsonToLines(json), { offline: true, format: 'json' });
  assert.equal(find(report, 'url', 'example.com').verdict, 'PLACEHOLDER');
  assert.ok(report.items.some((i) => i.type === 'verification-claim'));
});

test('format detection', () => {
  assert.equal(detectFormat('a.csv', ''), 'csv');
  assert.equal(detectFormat('a.json', ''), 'json');
  assert.equal(detectFormat('a.md', ''), 'markdown');
  assert.equal(detectFormat('a.txt', '{"x":1}'), 'json');
});

test('placeholder and private-host guards', () => {
  assert.ok(isPlaceholder('contact john.doe@example.com'));
  assert.ok(isPlaceholder('call 555-0142'));
  assert.equal(isPlaceholder('https://muhammadaliabbasi.com'), null);
  assert.equal(isPrivateHost('localhost'), true);
  assert.equal(isPrivateHost('192.168.1.1'), true);
  assert.equal(isPrivateHost('10.0.0.5'), true);
  assert.equal(isPrivateHost('example.com'), false);
});

test('private URL is not fetched even online', async () => {
  const report = await verifyText('Internal: http://192.168.1.1/admin', { offline: false });
  assert.equal(find(report, 'url', '192.168').verdict, 'NOT-TESTED');
});

test('csv parser handles quotes', () => {
  const rows = parseCsv('a,b\n"Hello, world",2\n');
  assert.deepEqual(rows[1], ['Hello, world', '2']);
});

test('reports render and escape HTML', async () => {
  const report = await verifyText('Bad <script>alert(1)</script> verified claim 99%', { offline: true });
  const html = renderHtml(report, 'x.md');
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('Trust score'));
  const csv = renderCsv(report);
  assert.ok(csv.startsWith('verdict,type,value,line,evidence,context'));
});

test('score formula: claimed/unsourced partial, dead zero', async () => {
  const text = 'Growth is 50% and everything is verified.\n\n| Item | N |\n| --- | --- |\n| Alpha Studio | 1 |\n| Beta Labs | 2 |\n| Total | 99 |';
  const report = await verifyText(text, { offline: true, format: 'markdown' });
  assert.ok(report.trustScore !== null && report.trustScore < 50);
});
