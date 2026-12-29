// Viola's memory, step 2: she also writes by herself. Zahi, 28.12: "זה אמור לקרות באופן אוטומטי, כמו שאתה זוכר לבד אני לא כותב לך תזכור ש".
// A sentence that tells her a thing and asks for nothing — "אנחנו מתחילים טיח בשבוע הבא" — her own rules do not understand, so it goes to the AI model
// exactly as it did before this step. The model may now read it as a NOTE and point at the part of the sentence to keep (the server:
// contractor_ops/assistant_understand_note.py — "do": "note", "keep"). Her window then writes that part in her notebook of the user as it does after
// "תזכרי ש…" (assistantMemory.js, POST /api/assistant/memory), and her answer shows the line with the button that deletes it: what she wrote by
// herself is always seen, and can be taken back.
// Nothing more is sent to the model than before, and the model writes no word of its own: a line is always words of the user's own sentence.
// She does not use her lines yet. Pure functions, no React, no network.
import { MAX_LEN, isSecret } from './assistantMemory';

// the sentence as the server reads it (assistant_understand.clean_text): on one line, without invisible characters and without angle brackets
export const flat = (s) => String(s == null ? '' : s).normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff<>]/g, ' ').replace(/\s+/g, ' ').trim();

// The model's reading of the sentence `said`, when it is a note:
//   { text }   the line she writes — a part of the sentence itself
//   null       not a note she can write: a reading of another kind, a note with anything else in it, a part that is not found in the sentence,
//              or a password or a long number (those she never writes — assistantMemory.isSecret; the server refuses them too)
export function noteOf(reading, said) {
  if (!reading || typeof reading !== 'object' || reading.do !== 'note' || Object.keys(reading).length !== 2) return null;
  const piece = typeof reading.keep === 'string' ? flat(reading.keep) : '';
  if (!piece || piece.length > MAX_LEN || !flat(said).includes(piece) || isSecret(piece)) return null;
  return { text: piece };
}
