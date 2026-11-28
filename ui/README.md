# UI kit

The visual system comes from Xander's earlier personal project fin and predates the event.

No build step, no dependencies.

Serve with `python3 server.py 8891` from the repo root (the vision key is read from `.env`), then open `http://localhost:8891/`. Add `?fakecam=<image url>` to stand in for the camera; `demo/slips.html` "Try in Verify" does this with `session:<key>`.

Core loop:

1. Till: tap tiles (or Custom amount) to build an order; the order is saved when the pay screen opens.
2. Pay screen: exact-amount PromptPay QR, Cash (change shown), Paid without check, or Check slip.
3. Check slip opens Verify with that order (kept in sessionStorage as `verify.order`, so a `?fakecam` reload keeps it).
4. Verify: slip code, bank (EasySlip or `demo-bank.json`) and the model's read of the photo give green, amber or red.
5. Green closes the order and returns to the Till with "Paid"; red names both figures and the order stays open.
6. With no order, a slip of the same total as an open or unchecked order offers one-tap Attach; an unchecked sale is replaced, not added.
7. Amber from no network or no bank is queued and checked again once online (badge on Verify).
8. Every check goes to the Checks log; each sale is one ledger entry with its items.
9. Ledger, Shift and Close day total today from the ledger; cash shows apart.
10. More: menu (import from a photo), PromptPay number and name, Reset demo, Start empty.

Files:

- `fin.css`, `glass.css`, `till.css`, `fonts/`: design system (Host Grotesk, calm light ground after getlibrum.com) and Till styles.
- `vendor/`: `jsQR.js` (slip QR reading) and `qrcode.js` (QR drawing).
- `index.html`: phone shell with four tabs (Till, Verify, Ledger, More) and a Debts page under More.
- `app.js`: tabs, detail sheet, debts, Reset demo and Start empty.
- `till.js`: tiles, order ticket, pay screen, cash, open orders, receipt, shift summary (`window.Orders`).
- `menu.js`: menu, categories, sold out, menu import from a photo, per-sale details (`window.Sales`).
- `scan.js`: Verify (camera or photo, verdict, Checks log, retry queue, manual reference) and Ledger with Close day.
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
