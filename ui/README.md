# UI kit

The visual system comes from Xander's earlier personal project fin and predates the event.

Open `ui/index.html` straight from the file system. No build step, no dependencies.

- `fin.css`: fin's design system (Satoshi, dark first, light theme via `prefers-color-scheme`), plus a short kit block at the end that removes shadows.
- `fonts/`: Satoshi 400, 500 and 700.
- `index.html`: phone-first shell with four tabs (Till, Verify, Ledger, More) and fictional sample data.
- `app.js`: sample data, effective rate maths, tabs, detail sheet, Verify tab wiring.
- `till.js`: tile grid, orders (`window.Orders`, `matchPaid`), QR and cash sheet, Ledger rows with cash apart.
- `qr.js`: PromptPay QR check (EMVCo TLV parse and CRC-16/CCITT-FALSE). Works in a browser and in node: `PromptPay.parse(string)`.

Class names for the main pieces:

- Headline: `.hero`, `.hero-label`, `.headline`, `.pill`
- Card: `.cards` (scroll row) containing `.card.glass` with `.card-name`, `.card-amt`, `.card-note`
- Day-grouped list: `.day` (heading), `.group.glass` containing `.item > .row` with `.mark`, `.m` (title and `small`), `.a` (amount and `em`)
- Tab bar: `nav.tabs.glass` with `a` items, `aria-current="page"` on the active one
- Sheet: `.sheet.detail` containing `.sheet-body.glass`, `.detail-amt`, `.detail-card > .detail-rows` (`div > dt + dd`); add `.in` to show it
- Panel: `.panel.glass`; primary button: `.primary`; small button: `.pill-act`
