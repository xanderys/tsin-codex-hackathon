# Decisions and build state

`executive-summary.html` says what Snap Ledger is. This file records every decision made since, in date order, and what the app does today. Read both before building. Change this file in the same commit as any change of direction.

Live app: https://tsin-codex-hackathon.vercel.app (redeploys on every push to `main`). Demo photos: `/demo/slips.html`.

## Decisions (28 November 2026)

| # | Decision | Why |
| --- | --- | --- |
| 1 | Green means bank confirmed, never checksum alone. Amber means the slip reads correctly and the bank has not been asked. Red means broken, reused, edited, or amount disagrees. | A slip QR carries a checksum, not a signature. A forger can recompute it. |
| 2 | The bank check is a demo bank (`ui/demo-bank.json`) and is labelled "demo bank" wherever green or confirmed income shows. Say "checked", never "bank-verified". | No Thai bank API without onboarding. EasySlip is the real route. |
| 3 | Framing: a merchant-owned income record for vendors on a personal account at any bank. Never "AI bookkeeping". | Krungthai's Tung Ngern already has an AI bookkeeper (Nok Krasip) and GSB lends on its data, but only inside that app. |
| 4 | The model only reads (slip fields, item, receipt, loan note). Plain tested code does every check and every sum. The owner confirms before anything is saved. | Explainable to a central-bank judge. |
| 5 | Vision runs on Claude (`claude-sonnet-5-5`) through `server.py` and `api/read.py`. Declare it in the submission. | The key the team had. Open question below. |
| 6 | Hosting: Vercel, fully open, no access code. | Judges can try it on their own phones. |
| 7 | Sovereign AI is one line in the pitch: the record is the merchant's, portable under Your Data. Not a theme. | Unprovable in this demo. |
| 8 | Seller fraud: rules measured against the stall's own history flag income unlike its trade; the model only words the reason. Flagged income is still counted, with a warning. Shown only if a judge asks. Never called fraud detection, AML or KYC. | The app sees money arriving, never leaving, so it cannot see a friend being repaid. |
| 9 | Payer is the lender, per checked statement. Pilot to name: GSB. Fallback: CLICX. | GSB already wrote the rule: three months of sales at 10,000 baht or more. |
| 11 | The scanner is a live camera: the slip is read the moment it comes into view, with no photo step. Green and amber save the sale by themselves. | The owner's call: a vendor has no free hand and no time. |
| 12 | The loan note headline shows the plain yearly rate (payment rate times periods in a year), with the compounded rate beside it. | The 15% legal cap is a plain yearly rate; like is compared with like. |
| 10 | No accuracy figure is quoted for the vision model unless measured on our own photos ("x of 15"). | No published figure exists for Thai slips or receipts. |

## Built and checked in a browser

- Snap a sale: one photo of slip and dish, item named from the menu, price checked against the menu.
- Check a slip only: checksum, reused reference, edited image (fingerprint), printed amount against the bank and the expected amount.
- Ledger with a hash chain and "Check record". Add a cost from a receipt photo.
- Close day: totals, top items, exceptions with Keep or Remove.
- Income statement, printable, with sample 90 days.
- Passbook by QR: a lender opens the record on their own phone and the browser checks the signature and chain.

- Loan note reader in Debts: photo of an informal loan note to the yearly rate against the 15% legal cap.
- Seller-fraud flags on the statement (decision 8): ticket size, off-hours, payer concentration, step-up, no stock. Silent until 30 sales exist.

## Building

- Live camera scanning (decision 11).

## Not built

- Voice for cash sales. Apply to a lender. Real bank lookup. A test set with accuracy and cost per sale. A Codex log.

## Known limits

- The image fingerprint compares file bytes, so a genuine slip that was re-saved or forwarded also reads as edited.
- Not yet tried on a real phone camera.
- The passbook carries the latest 30 sales in the link, not the whole record.

## Open, for the team

- Move vision to an OpenAI model and commit a Codex log? Use of Codex is 20% of the score and is the weakest criterion today.
- Stats to confirm before slides: SME credit has shrunk for 16 quarters according to the Nation (18 September 2026), the summary says 17. The GSB scheme's registration closed on 31 October 2026, so say "ran". The rows marked "Check" in the stats table. "About 2 million own a stall or shop" has no source.
- "No tool checks slips for a stall on a personal account" should read: slip-check services exist for developers and online sellers (EasySlip, SlipOK); none is packaged for a stall owner with an income record.
