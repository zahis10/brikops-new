---
name: Deliver the batch review report as a TXT link
description: Standing rule — at the end of every batch, send a link to the review-section TXT file; do not paste its text into chat
---
At the end of every batch, write everything into the review-section file (attached_assets/batchNNN-review-section.txt) and send Zahi a link to that file. Do not paste the report text into chat.

**Why:** Zahi wrote on 02.12.2026: "מהפעמים הבאות תכניס הכל פשוט לקובץ TXT ותשלח לי קישור וזהו". This replaces his 30.11.2026 rule ("תראה לי דוח סיכום כמו זה, תמיד"), which had the full text pasted into chat.

**How to apply:** after writing the section file, the final message gives the file link (with `wc -c` and `sha256sum`, which were part of the earlier routine) and a short status line. Do not split the report across several messages.
