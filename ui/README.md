# UI kit

The visual system comes from Xander's earlier personal project fin and predates the event.

No build step, no dependencies.

Serve with `python3 server.py 8891` from the repo root (the vision key is read from `.env`), then open `http://localhost:8891/`. Add `?fakecam=<image url>` to stand in for the camera; `demo/slips.html` "Try in Payments" does this with `session:<key>`.

Core loop:

1. Payments: the camera is the ground; tap tiles on the glass pane, then Show QR shows the exact-amount PromptPay QR in the same pane.
2. The camera checks the slip against that order: green or amber saves the sale and closes the order, red keeps it open. Then the product is optional; Open transaction or Next payment.
3. Amber from no network or no bank is queued and checked again once online. Transactions totals today from the ledger.
4. Settings: menu (import from a photo), PromptPay number and name, Reset demo, Start empty.

Files:

- `fin.css`, `glass.css`, `till.css`, `fonts/`: design system (Host Grotesk, calm light ground after getlibrum.com) and Till styles.
- `vendor/`: `jsQR.js` (slip QR reading) and `qrcode.js` (QR drawing).
- `index.html`: phone shell with three tabs (Payments, Transactions, Settings) and a Debts page under Settings.
- `app.js`: tabs, detail sheet, debts, Reset demo and Start empty.
- `till.js`: the Payments pane (tiles, QR, result), transaction strip, open orders, receipt, shift summary (`window.Orders`). See `docs/payments-flow.md`.
- `menu.js`: menu, categories, sold out, menu import from a photo, per-sale details (`window.Sales`).
- `scan.js`: slip checks for Payments (camera or photo, verdict, retry queue, demo slip) and the Transactions list.
- `product.js`: names the menu item the camera shows (`ProductMatch.watch`, `ProductMatch.fromImage`) through `/api/read` kind `product`.
- `slip.js`: slip mini-QR parse. `bank.js`: bank check. `vision.js`: photo reading through the server.
- `forensics.js`: how a slip looks (bank colours and code position, pasted patches, the model's eye for fonts and AI tells): `SlipForensics.check(image, {slip, payload})`.
- `qr.js`: PromptPay QR build and check (EMVCo TLV, CRC-16/CCITT-FALSE), also in node.
- `ledger.js`: hash-chained ledger in localStorage. `note.js`: loan note maths. `flags.js`: consistency checks. `glyphs.js`: icons.
- `statement.html`/`statement.js`, `record.html`, `passbook.html`/`passbook.js`: income statement, income record, signed passbook.
- `explain.html`/`explain.js`: transfers grouped by dish. `ask.html`/`ask.js`: questions about the stall.
- `demo/seed.js`, `demo/autoseed.js`: 90 days of fictional sales, seeded on first visit. `demo/slips.html`: sample slips. `demo/notes.html`: sample loan notes. `demo/menu-sample.png`: menu photo. `demo-bank.json`: the demo bank.

Class names for the main pieces:

- Headline: `.hero`, `.hero-label`, `.headline`, `.pill`
- Card: `.cards` (scroll row) containing `.card.glass` with `.card-name`, `.card-amt`, `.card-note`
- Day-grouped list: `.day` (heading), `.group.glass` containing `.item > .row` with `.mark`, `.m` (title and `small`), `.a` (amount and `em`)
- Tab bar: `nav.tabs.glass` with `a` items, `aria-current="page"` on the active one
- Sheet: `.sheet.detail` containing `.sheet-body.glass`, `.detail-amt`, `.detail-card > .detail-rows` (`div > dt + dd`); add `.in` to show it
- Panel: `.panel.glass`; primary button: `.primary`; small button: `.pill-act`
