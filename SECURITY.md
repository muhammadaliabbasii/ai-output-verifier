# Security Policy

AI Output Verifier by Muhammad Ali Abbasi (muhammadaliabbasi.com).
Signature: `MAA-AIOV-2026-4V8R2`

## What this tool does on the network

- Fetches URLs found in the input file (GET, redirects followed up to 5 hops).
- Looks up DNS for domains and MX records for email domains. No mail is sent.
- Sends no data anywhere else. No telemetry, no tracking, no API keys.

## SSRF guard

Input files can contain hostile URLs. By default the tool refuses to fetch
private/local hosts: localhost, `.local` / `.internal`, and private IP
ranges (10.x, 172.16–31.x, 192.168.x, 127.x, 169.254.x). Redirects to
private hosts are also refused. `--allow-private` disables this guard —
use it only for systems you own.

Note: DNS rebinding protection is partial. Do not run this tool inside a
sensitive network on fully untrusted input without reviewing the URLs first,
or use `--offline`.

## Rate limits

Concurrency (default 3), per-worker delay (default 250ms), and per-request
timeout (default 8000ms) keep load polite. Results can be cached with
`--cache` to avoid repeat fetches.

## Reporting a vulnerability

Open a GitHub issue (do not include secrets or private data), or contact
Muhammad Ali Abbasi via muhammadaliabbasi.com.
