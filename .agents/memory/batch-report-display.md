---
name: Show the batch review report in chat
description: Standing rule — at the end of every batch, show the full review-section report text in the final chat message
---
At the end of every batch, the final message must show the full text of the review-section report (attached_assets/batchNNN-review-section.txt), the way it appears when the file is opened: heading, STEP 0, V1–V5, ending with AWAITING ZAHI APPROVAL — DO NOT DEPLOY. Also report `wc -c` and `sha256sum` of the file.

**Why:** the user (Zahi) asked on 30.11.2026: "תראה לי דוח סיכום כמו זה, תמיד", pointing at the opened batch630 report.

**How to apply:** after writing the section file, paste its contents (in a code block) into the final message. Do not replace it with a short summary.
