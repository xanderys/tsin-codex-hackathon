# UI kit

The visual system comes from Xander's earlier personal project fin and predates the event.

Open `ui/index.html` straight from the file system. No build step, no dependencies.

Serve with `python3 server.py 8814` from the repo root (the vision key is read from `.env`), then open `http://localhost:8814/`. Add `?fakecam=<image url>` to stand in for the camera.

- `fin.css`: fin's design system (Satoshi, dark first, light theme via `prefers-color-scheme`), plus a short kit block at the end that removes shadows.
- `fonts/`: Satoshi 400, 500 and 700.
- `vendor/`: `jsQR.js` (slip QR reading) and `qrcode.js` (QR drawing).
- `index.html`: phone-first shell with four tabs (Till, Verify, Ledger, More) and a Debts page under More.
- `app.js`: sample data, effective rate maths, tabs, detail sheet, debts.
- `till.js`: tile grid, orders (`window.Orders`, `matchPaid`), QR and cash sheet, Ledger rows with cash apart.
- `scan.js`: Verify tab (camera or photo) and Ledger tab wiring.
- `slip.js`: slip mini-QR parse. `bank.js`: bank check (EasySlip, else `demo-bank.json`). `vision.js`: photo reading through the server.
- `qr.js`: PromptPay QR check (EMVCo TLV parse and CRC-16/CCITT-FALSE). Works in a browser and in node: `PromptPay.parse(string)`.
- `ledger.js`: hash-chained ledger in localStorage. `menu.js`: menu and per-sale details. `note.js`: loan note maths. `flags.js`: consistency checks.
- `statement.html`, `record.html`, `passbook.html`: income statement, income record and passbook.
- `explain.html`, `explain.js`: a period's transfers grouped by dish, with the bank-checked share. Plain sums.
- `demo/seed.js`: 90 days of fictional sales (dishes and prices match the default menu). `demo/slips.html`: sample slips and sale photos. `demo/notes.html`: sample loan notes to download.

Class names for the main pieces:

- Headline: `.hero`, `.hero-label`, `.headline`, `.pill`
- Card: `.cards` (scroll row) containing `.card.glass` with `.card-name`, `.card-amt`, `.card-note`
- Day-grouped list: `.day` (heading), `.group.glass` containing `.item > .row` with `.mark`, `.m` (title and `small`), `.a` (amount and `em`)
- Tab bar: `nav.tabs.glass` with `a` items, `aria-current="page"` on the active one
- Sheet: `.sheet.detail` containing `.sheet-body.glass`, `.detail-amt`, `.detail-card > .detail-rows` (`div > dt + dd`); add `.in` to show it
- Panel: `.panel.glass`; primary button: `.primary`; small button: `.pill-act`
