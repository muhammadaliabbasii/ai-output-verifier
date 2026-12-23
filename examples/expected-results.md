# Expected results for sample-ai-output.md

Run offline:

```bash
node src/cli.js examples/sample-ai-output.md --offline --out /tmp/aiov-report
```

Expected findings (offline mode):

- `CLAIMED` — "manually reviewed / verified / 100% confirmed" with no evidence link.
- `PLACEHOLDER` — Acme Corp, example.com, john.doe@example.com, John Doe, 555-0142.
- `NOT-TESTED` — brightpath-solutions-nonexistent-xyz.com URL and example.org/study
  (offline mode does not fetch; online, the first should come back DEAD).
- `UNSOURCED` — Northwind Traders (no website/source), $4.2 billion, 38%, 12,500.
- `CLAIMED` — duplicated "Northwind Traders" row.
- `NOT-TESTED` — 3x multiplier (source link nearby, number itself not checked).
- `DEAD` — table total: rows add to 200, stated total is 250. Proven wrong
  inside the document itself.

Trust score will be low. That is the point: this sample is mostly fabricated.
