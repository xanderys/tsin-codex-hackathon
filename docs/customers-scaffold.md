# Customers scaffold (for Shaan)

What exists (decision 38):

- `ui/customers.js`: data layer, `window.Customers`. Reads `ledger.v1` (entries) and `sales.v1` (side map: `senderName`, `items`, `cash`, `removed`). Own store `customers.v1` holds only nickname, note and star.
- `ui/customers.html`: headline (customers seen, returning share, regulars this week), list sorted by Most spent, Most visits, Recent or Lapsed, name search, a detail sheet (12-week bars, usual day and hour, favourites, transactions, nickname, note, star). Linked from More.

Data shapes (full list in the comment at the top of `customers.js`):

- Key: `a:<bank>:<masked account>` when `sales.v1` carries `senderAccount` (nothing writes it yet), else `n:<name>` lower-cased with titles stripped. Cash and rejected sales have no customer. The sample record draws a bank per sale, so bank is not in the name key.
- `Customers.all()` returns customers `{ key, name, bank, visits, total, avg, first, last, tag, visits30, weeks, day, hour, dishes, entries, nickname, note, star }`. Tags: New, Returning, Regular (4+ visits in 30 days), Lapsed (was a regular, 14 days unseen).
- `Customers.signals()` returns `{ seen, returning, returningSharePct, regulars, regularsThisWeek, lapsed, topFiveSharePct, avgVisits, newPerWeek }`.
- `Customers.greeting(entry)` gives a line for the verdict screen. To use it, after `Sales.put(entry.id, meta);` in `save()` in `ui/scan.js`, show `Customers.greeting(entry)` under the verdict (owner of scan.js to add; load `customers.js` in `index.html`).

Run: `python3 server.py 8903` from the repo root, open `http://localhost:8903/customers.html`. A fresh browser seeds 90 sample days.

Where to add:

- Insights: compute in `customers.js` (new function beside `signals`), show as cards on `customers.html`; to answer in Ask, add `customers: Customers.signals()` plus a top-15 list to the object `facts()` returns in `ui/ask.js`. Code does the sums, the model only words them.
- Lender signals: `returningSharePct`, `topFiveSharePct` (concentration), `regulars`, `avgVisits` and `newPerWeek` (growth) read as alternative data on the income record. Show them as a block in `ui/record.html`, totals only, never names, and only when the vendor shares.

Rules: plain JS, no build, no dependencies. Style with `ui/fin.css` and `ui/glass.css` classes only, glyphs through `data-glyph` (append to `ui/glyphs.js`). Fictional sample names only. British English, no em dashes, no emojis. Any change of direction gets a row in `docs/decisions.md` in the same commit. Never say KYC or profiling; say customers and regulars.
