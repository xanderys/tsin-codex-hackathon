# Instructions for Codex

- `docs/` is the single source of truth. Read `docs/README.md`, `docs/executive-summary.html` and `docs/decisions.md` before building. Build only what they describe. When a decision changes, update `docs/decisions.md` in the same commit.
- Build every screen with the classes in `ui/fin.css` and the patterns in `ui/index.html` (headline, cards, day-grouped list, tab bar, detail sheet). Read `ui/README.md` for the class names.
- Never create a new design system, new colour palette or new font. Add a rule to `ui/fin.css` only when no existing class fits, and follow its variables (`--accent`, `--good`, `--bad`, `--r`, `--rs`).
- No emojis in the UI. No gradients. No drop shadows.
- British English, no em dashes, in copy and code comments.
- Keep it phone-first and dependency-free. `ui/qr.js` holds the PromptPay check: reuse it, do not rewrite it.
- Sample data is fictional. Never put real names, IDs or account numbers in the repo.
