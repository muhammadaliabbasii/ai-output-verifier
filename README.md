# AI Output Verifier — AI Hallucination Checker, Verify AI Output, Fake Company Checker

Free tool by **Muhammad Ali Abbasi** ([muhammadaliabbasi.com](https://muhammadaliabbasi.com)).
Check AI output before you trust it or send it to a client.

AI tools fabricate companies, dead links, invented numbers, and fake
"verified" claims — then state them with full confidence. This tool reads
the AI output (text, markdown, CSV, or JSON) and checks what can actually
be checked, with evidence beside every verdict.

## What it checks

- **URLs** — fetched live: status, redirect chain, page title, parked/for-sale signals
- **Domains** — do they resolve at all?
- **Emails** — format plus MX records (does the domain accept mail? No mail is sent)
- **Company names** — named with no website/source = unsourced; website dead = treat as unproven
- **Numbers** — percentages, currency, large numbers, multipliers with no source nearby = `UNSOURCED`
- **Verification claims** — "verified", "100% confirmed", "manually reviewed" with no evidence link = `CLAIMED`, not proven
- **Placeholders** — example.com, lorem ipsum, John Doe, 555-01xx numbers, TBD
- **Duplicate rows** — the same row pasted twice inflates counts
- **Table totals** — rows that do not add up to the stated total are proven wrong inside the document

## Verdicts

| Verdict | Meaning |
| --- | --- |
| `VERIFIED-LIVE` | Checked and answered (site live, domain resolves, MX present, arithmetic adds up) |
| `DEAD` | Proven wrong: dead link, non-resolving domain, no MX, wrong total |
| `UNSOURCED` | Claim with no source in the output |
| `CLAIMED` | Verification claimed without evidence, or duplicate row |
| `PLACEHOLDER` | Filler content that should never reach a client |
| `NOT-TESTED` | Could not be conclusively checked (offline, blocked site, source present but not compared) |

Trust score excludes `NOT-TESTED`. `VERIFIED-LIVE` = 1, `UNSOURCED`/`CLAIMED`
= 0.25, `DEAD`/`PLACEHOLDER` = 0, averaged × 100.

## Honest scope limits

- A live website does **not** prove a company is real, registered, or honest.
- A number with a nearby source is `NOT-TESTED`, not verified. Open the source.
- Email check proves the domain accepts mail, not that the mailbox exists.
- Sites that block checkers (403/429) are `NOT-TESTED`, not dead.
- This is not an AI detector. It does not judge whether text "sounds AI".
  It checks facts that can be checked.

## Usage

Requires Node.js 18+. Zero dependencies.

```bash
# Full check with network
node src/cli.js ai-output.md

# Offline only (extraction, placeholders, claims, totals — no fetching)
node src/cli.js ai-output.md --offline

# Options
node src/cli.js leads.csv --out ./report --format html,json,csv \
  --timeout 8000 --concurrency 3 --delay 250 --cache cache.json
```

Reports (`report.html`, `report.json`, `report.csv`) are sorted worst
first, with evidence and line numbers for every item.

Try the fabricated sample:

```bash
node src/cli.js examples/sample-ai-output.md --offline
```

Expected results are documented in `examples/expected-results.md`.

## Safety

The tool fetches URLs found in the input. Private/local hosts
(localhost, 192.168.x.x, 10.x.x.x, `.local`) are **not** fetched by
default (SSRF guard). Only use `--allow-private` on your own systems.
Rate limiting and timeouts are built in; results can be cached.

## Tests

```bash
node --test tests/*.test.js
```

## Feedback

Found a fabrication this tool missed, or a false alarm? Open an issue —
real examples make the checker stronger. Bug and feature templates are
included.

## License

MIT. Free to use, including commercially. A small credit is appreciated:
"AI Output Verifier by Muhammad Ali Abbasi — muhammadaliabbasi.com".

Signature: `MAA-AIOV-2026-4V8R2`
