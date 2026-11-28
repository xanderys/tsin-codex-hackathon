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
| 13 | Verify is a live viewfinder that checks a slip by itself. Every scan ends red, amber or green with the checks shown as rows (slip code intact, not used before, bank). Receiver read off the slip must match the vendor's own PromptPay name (masking allowed) or it is red. Slip older than 10 minutes is amber, older than 24 hours is red. Model-read fields are labelled "Read from slip", never shown as a check. No slip code but slip fields read is amber. | The owner tested a real slip and got a form with no verdict. |
| 14 | The vendor shows an exact-amount PromptPay QR generated in the Till for each order, so payee and amount are fixed before the slip is checked. A gateway 'paid' callback (Omise, Stripe) needs a Thai-registered merchant and is not built. | Locks the amount without any provider. |
| 15 | The bank check uses EasySlip when `EASYSLIP_API_KEY` is set (Vercel env and local .env), else the labelled demo bank. Green on a real slip is only ever EasySlip's answer. | A real check needs a real bank source, and the demo bank must never stand in for it. |
| 16 | The checkout is a tap-grid till: dish tiles build an order, the app shows the exact-amount QR, and the order is saved before payment. A transfer of that amount closes the oldest open order. Cash is one tap. Scanning a slip is the check, not the checkout. | Nobody scans a slip per sale at 1,000 sales a day. |
| 17 | Main tabs are Till, Verify, Ledger, More. Loan notes, the statement, the passbook and the consistency flags sit under More and Close day. | The app must read as one product a stall runs on. |
| 18 | "Explain my account": one page that groups a period's transfers by dish with the share that was bank checked, verifiable by QR. A tax position meter was proposed and is not built. | Banks already report busy personal accounts by count alone, and vendors' accounts were frozen in September 2025; the record says what the transfers were for. |
| 19 | The Bangkok pitch income cap is not shown on screen (the figure is unconfirmed). It is a prepared answer: the record stays on the phone and the vendor chooses what to share. | Unconfirmed number. |
| 20 | The income record page (`ui/record.html`, with a sample "Apply with this record" step) is part of the app and is linked from More above "Share with a lender". The demo ends on it. Lender names, the limit and "Sent" are samples. | Xander, 14:45: it is the page a lender would see, so the demo needs it. |
| 21 | No Codex log is kept and no work is moved to Codex. The submission declares how the app was built. | Xander, 14:45: not worth the time before the 17:30 freeze. |
| 22 | Vision stays on Claude and is declared in the submission. | Xander, 14:45: no model swap before the freeze. |
| 23 | From 14:45 to the freeze, work is UI and UX fixes across the whole app, no new features. | Xander, 14:45. |
| 24 | The look is Liquid Glass: glass on bars, sheets, buttons and pills over a dark ground with a soft colour wash; cards and rows stay solid. Every title, option and button carries a line glyph (SF Symbols look, inline SVG). Verdict screens keep full colour and gain a large glyph. Lives in `ui/glass.css` and `ui/glyphs.js`, loaded on every page after `fin.css`. | Xander, 15:05: the app still looked unfinished. |
| 25 | Ask (`ui/ask.html`): the vendor asks about their own trade in plain words and sees insight cards without asking. `ui/ask.js` computes every figure from the ledger in code; the model (kind `ask` on `/api/read`) only words an answer from those facts, and any figure it returns that is not in the facts is dropped. The cards work offline. | Xander, 15:20: vendors should be able to ask about their own trade. |
| 26 | Trade checks on the income record and statement, in plain code: round trips (income from a name the stall paid within 7 days, amount within 10%, both legs flagged), income tied to an order (till order or up to 10 menu dishes), payer spread (distinct payers, largest payer) and costs recorded against income, each Pass or Check by a stated threshold. The lender limit uses income after checks; flagged income stays in the headline with a warning. Sample payer names are on the seeded sales; `record.html?ring=1` lays a ring over the record in memory. | Xander, 15:35: two vendors paying each other must not manufacture a record. |
| 27 | A first visit with no ledger opens as Nong Mali Kitchen mid-trade: 90 days, today in progress, two open orders, two debts. Reset demo restores it; Start empty clears it and stops auto-seed until Reset demo. Existing data is never overwritten. | Xander, 15:20: a judge must not meet an empty app. |
| 28 | The main function is the point of sale and PromptPay payment verification. The loan-shark ideas from the 15:20 brainstorm (loan comparison, lender offers, drafted applications, spoken verdict) are not built. Remaining build time goes to the Till and Verify. | Xander, 15:30. |
| 29 | A menu can be imported from a photo: the model reads dishes, prices and a category (`menu` kind on `/api/read`), the vendor reviews and ticks them, code validates and adds them. Orders gain optional notes and menu items an optional category. | Xander, 15:35: setting up a real stall must not mean typing a menu. |
| 30 | The default PromptPay number in the Till is a teammate's real number, so every QR in the demo takes a real payment. Devices holding the old placeholder switch to it by themselves. The receiver name is not stored in the repo: set "Your name" under More on the demo phone. | Xander, 15:45: the QR must take real money. |
| 31 | A slip is checked against the till order it pays: a different amount is red with both figures, green closes that order. The slip's code is checked against its printed text; a scheduled or pending transfer screen is red. Every check is logged. A bank lookup that fails or takes over 6 seconds gives amber and is retried when back online. A reference can be typed by hand when no code is visible (demo bank only). | Xander, 15:30: verification is the product. |
| 32 | For the pitch, the government is the customer and the distributor: a public tool offered through the state's merchant app (Krungthai's Thung Ngern), with a cheaper loan as the vendor's reward for keeping a record. This replaces decision 9 in the pitch. The lender paying for each checked statement is the fallback. | Shaan and Vidip, 15:00, after a mentor session with a venture investor: as a startup selling to vendors it would not be funded, because reaching vendors one by one costs too much. |
| 33 | What we claim as new is the sales the state's merchant app does not record (money into the vendor's own account at any bank, and cash) and a merchant profile read from photos of orders and cost receipts. Never present lending on sales data as new. | Shaan and Vidip, 15:00, after a mentor session with a bank technology lead: Krungthai and the Government Savings Bank already lend on three months of Thung Ngern sales. |
| 34 | The pitch shows the bold case with each assumption labelled. The written merchant profile, any link into Thung Ngern or Pao Tang, the plan-against-result signal and the pass or fail share are pitch material and are not built. | Mentor advice: be bold and state the assumptions. |
| 35 | Privacy promise: the record lives on the vendor's phone. We collect no bank statements, contracts or account details, and nothing goes to a lender or the government unless the vendor shares it. The only data we use is what the vendor's own use of the app creates. Say "the record stays on your phone and we store nothing", never "nothing leaves the phone", because a photo is sent to an AI model to be read. | Shaan and Vidip, 15:10: vendors avoid records for fear of tax (one mentor raised it and the other agreed), so the app must be safe for a vendor who never wants to be seen. |
| 36 | A vendor joins for value on the first day: fake slips caught, the day's accounts closed, what sells. The loan application happens with the lender, outside the app, and the vendor can share a merchant profile when they apply. The sample step headed "Apply with this record" is a consented share, not an application. | Shaan and Vidip, 15:10: value on the first day is what gets a vendor to use it, and the loan is a later option. |
| 37 | What the government gets, since it cannot see the data: state loan schemes that reach more vendors, guaranteed loans that rest on better evidence, totals and not records, and formality that grows by choice. Tax is a long-term by-product and is never the offer. If the government will not pay, a lender or the credit guarantee corporation pays for each profile a vendor shares. | Shaan, 15:13: the privacy promise (decision 32) rules out the tax-for-distribution deal a mentor described. Untested with anyone in government. |
| 38 | Customers scaffold: payers are recognised from the name (or masked account) on the slip, masked names may join two people, and the data stays on the phone (`ui/customers.js`, `ui/customers.html`). Shaan owns the feature and the credit-side alternative data. | Xander, 15:50: the vendor should know their regulars. |
| 39 | The customer screen (`ui/kiosk.html`): the customer orders on a self-service screen, and the exact-amount QR and the front camera show on one screen at the same time. The slip is tied to its order with its proof image, which the Ledger shows as "Payment proof". Leaving needs a long press on the stall name and a staff PIN. | Xander, 15:55: the vendor leaves an iPad with a front camera; no switching between screens. |
| 40 | With no EasySlip answer, the demo bank simulates confirmation for any slip that passes every local check (code intact, not used before, completed transfer, printed fields agree with the code, amount equals the order, receiver matches the vendor name when set, under 24 hours old). It is labelled "Confirmed by demo bank (simulated)"; "Bank confirmed" still needs EasySlip. References meant to stay unknown are listed in `demo-bank.json` with `notFound`. Every red reason gets its own warning screen in the scanner. | Xander, 16:00: a hackathon demo does not need the bank's backend. |
| 41 | Income record shows the five alternative-data items from the one-slide flow; where it trades is marked not built. | Team flow slide. |
| 42 | A photo of what was sold is taken in the same camera as the slip, in any order, optional, and kept with the sale as evidence of what the stall sells. A slip alone is a complete sale; a dish with no slip is dropped. | Xander, one-camera brief. |
| 45 | The app shows a simulated bank confirmation as "Bank confirmed", with no demo or simulated label on screen. The bank step is still simulated until an EasySlip key is added; say so if asked. | Xander, for the demo. |
| 43 | The scanner names the dish in view by asking Claude (`/api/read` kind `product`) to pick one item from the stall's own menu or none; two matching reads at 0.7 or more freeze the frame. A match is a suggestion the vendor can change. | On-device zero-shot was too big: MobileCLIP S0 is 55 MB quantised before the runtime, CLIP B/32 153 MB, SigLIP 211 MB; food classifiers (Food-101) lack the stall's own items. Claude picked 5 of 5 Thai dishes and said none for a stapler, about 1.2 s a frame. When the server fails, MobileCLIP S0 runs in the browser (88 MB, loaded only then): 4 of 5 dishes, pad krapow read as som tam at 0.61, stapler none, about 1.4 s a frame. |
| 44 | Slips are also judged on how they look: bank template, edit tells and AI tells; a look-alone red warns, it never confirms (`ui/forensics.js`, `/api/read` kind `forensic`). | Brief, 29 November: fakes made in an editor or by AI pass the code checks when the code is copied from a real slip. |
| 46 | Look changes to clean and calm after getlibrum.com (Xander); replaces the dark glass ground of decision 24 where they differ. Every page is forced light (Xander); only the live camera view stays dark. | Xander, 29 November. |
| 47 | The app is three tabs: Payments, Transactions, Settings. Payments is one flow on the camera: choose items on a glass pane, show the QR, scan the slip, then the product, with two options once paid (open transaction, next payment). Replaces the separate Till and Verify tabs. | Xander, 29 November. |
| 48 | No cash in the app: every payment is PromptPay (Xander). | Cash sales could not be bank-checked, so they cannot back an income record. |
| 49 | One demo slip always verifies, so the live demo can show it repeatedly. | Xander, 29 November. Only the SHA-256 of its reference is stored (`DEMO_SLIP` in `ui/scan.js`). |
| 10 | No accuracy figure is quoted for the vision model unless measured on our own photos ("x of 15"). | No published figure exists for Thai slips or receipts. |
| 50 | The customer screen (decision 39) is removed from the app (Xander). | Xander. |
| 51 | Seeded sales carry sample attachments: the newest 8 single-dish seeded sales get a drawn demo slip and a dish photo (`ui/demo/attach.js`), added on load only where missing, never to a sale the user scanned. Moo ping has no CC0 photo, so its rows get none. | Xander. Photos are CC0, listed in `docs/photo-credits.md`. |

## Built and checked in a browser

- Snap a sale: one photo of slip and dish, item named from the menu, price checked against the menu.
- Check a slip only: checksum, reused reference, edited image (fingerprint), printed amount against the bank and the expected amount.
- Ledger with a hash chain and "Check record". Add a cost from a receipt photo.
- Close day: totals, top items, exceptions with Keep or Remove.
- Income statement, printable, with sample 90 days.
- Passbook by QR: a lender opens the record on their own phone and the browser checks the signature and chain.

- Loan note reader in Debts: photo of an informal loan note to the yearly rate against the 15% legal cap.
- Seller-fraud flags on the statement (decision 8): ticket size, off-hours, payer concentration, step-up, no stock. Silent until 30 sales exist.

- Live camera scanning with the verdict as the screen (decisions 11 and 13). Exact-amount QR in the Till (decision 14). EasySlip wiring, off until a key exists (decision 15).
- Till (decisions 16, 17): dish tiles, exact-amount QR per order, open orders kept until paid, Paid saves as not confirmed, sold out by long press. Tabs are Till, Verify, Ledger, More.

- Demo path rehearsed at phone size on 28 November: two-dish QR order decodes back to the exact amount, Paid, cash sale with change; the composite slip goes green and closes the matching open order with no duplicate sale; the same slip again reads already used; amount-edited and wrong-receiver slips go red; an unknown slip goes amber (not found at the demo bank); Ledger rows, Check record and Close day totals add up by hand; statement, Share with a lender, passbook change and undo; Explain my account for 90 days.
- Close day top items count each dish by quantity.
- Explain my account (decision 18). Verify labels demo-bank confirmations as such and shows green only after the slip is read.

## Not built

- Apply to a lender. Real bank lookup. A test set with accuracy and cost per sale. A Codex log.

## Known limits

- The image fingerprint compares file bytes, so a genuine slip that was re-saved or forwarded also reads as edited.
- Camera frames are not fingerprinted (two frames of one slip never match byte for byte), so "edited" applies only to chosen photo files; from the camera a reused reference reads "Already used at HH:MM".
- Not yet tried on a real phone camera.
- Not re-checked in this pass: adding a cost from a receipt photo and the Thai loan note reader (both need the model and a photo).
- Loading the sample 90 days replaces the record on the phone.
- The passbook carries the latest 30 sales in the link, not the whole record.

## Open, for the team

- Drop "sovereign AI" from the pitch (decision 7)? A mentor said it does not fit. Proposed, not agreed.
- Ask both mentors before naming or quoting them on a slide. Their exact words are in a private log that Shaan keeps, not in this repo, because `docs/` is served on the public site.
- Name a second market in the pitch? India is the candidate. Not agreed.
- `ui/record.html` heads its last step "Apply with this record". Under decision 33 it is a share, so "Share with a lender" would fit better. A copy change, for Xander to decide.
- Move vision to an OpenAI model and commit a Codex log? Use of Codex is 20% of the score and is the weakest criterion today.
- Stats to confirm before slides: SME credit has shrunk for 16 quarters according to the Nation (18 September 2026), the summary says 17. The GSB scheme's registration closed on 31 October 2026, so say "ran". The rows marked "Check" in the stats table. "About 2 million own a stall or shop" has no source.
- "No tool checks slips for a stall on a personal account" should read: slip-check services exist for developers and online sellers (EasySlip, SlipOK); none is packaged for a stall owner with an income record.
