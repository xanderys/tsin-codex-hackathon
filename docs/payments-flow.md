# Payments flow

One tab, one transaction at a time, on the live rear camera.

1. New payment: tap items on the glass pane. The strip at the top reads "Order #N" and the total.
2. Show QR: the same pane shows the exact-amount PromptPay QR, the amount and the items. "Change order" goes back; "Cancel order" ends it.
3. The centre text reads "Scan payment slip". The camera checks the slip against the order and amount.
4. Green or amber: the sale is saved with its proof, the order closes, and the slip card flies to the tray.
5. Red: the full warning screen, with "Scan again" and "Next payment". The order stays open.
6. After the slip the camera looks for the product by itself ("Scan the product"). A match or the shutter takes it into the tray. It is optional.
7. The pane shows "Paid" with "Open transaction" and "Next payment". Nothing closes by itself.
8. Next payment clears the strip, tray and centre text together.

State lives in sessionStorage (`pay.v1`, `verify.order`), so a tab switch or reload returns to the same step.
The tray only holds the current transaction. Check history lives in Transactions, behind "Rejected and unconfirmed".
One demo slip always verifies (decision 49); only the hash of its reference is in the repo.
Old links (#till, #verify, #ledger, #more) open the new tabs.
