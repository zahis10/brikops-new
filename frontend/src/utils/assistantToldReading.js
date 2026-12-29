// Viola's memory — a thing that is told inside a request. Zahi, 28.12: "זה אמור לקרות באופן אוטומטי, כמו שאתה זוכר לבד אני לא כותב לך תזכור ש".
// "אני אחראי על בניין 2, תראי לי את הליקויים שלו" tells her a thing AND asks for a list. Her own rules do not read such a sentence, so it goes to the
// AI model exactly as it did before this step; the model answers the request — a list or a page — and may now point, in "keep", at the part of the
// sentence that tells the thing (the server: contractor_ops/assistant_understand_note.py). Her window writes that part in her notebook of the user as
// it does for a note (POST /api/assistant/memory), goes where the request leads, and her message there says what she wrote: what she wrote by herself
// is always seen. The line is deleted as every line — in her notebook ("מה את זוכרת?"), by its button.
// Nothing more is sent to the model than before, and the line is always words of the user's own sentence. Pure functions, no React, no network.
import { MAX_LEN, isSecret } from './assistantMemory';
import { flat } from './assistantNoteReading';

const MAX_SAID = 60;   // characters of the line, as her message says it back
export const TOLD = {
  kept: 'רשמתי לעצמי:',
  full: 'הפנקס שלי מלא, אז לא רשמתי את מה שסיפרת',
  failed: 'את מה שסיפרת לא הצלחתי לרשום עכשיו',
};

// The model's reading of the sentence `said`, when it is a request — a list or a page — that also tells her a thing:
//   { text }   the line she writes — a part of the sentence itself
//   null       a reading of another kind (a note alone is assistantNoteReading.noteOf), one without "keep", a part that is not found in the sentence,
//              or a password or a long number (those she never writes — assistantMemory.isSecret; the server refuses them too)
export function toldOf(reading, said) {
  if (!reading || typeof reading !== 'object' || (reading.do !== 'list' && reading.do !== 'page') || typeof reading.keep !== 'string') return null;
  const piece = flat(reading.keep);
  if (!piece || piece.length > MAX_LEN || !flat(said).includes(piece) || isSecret(piece)) return null;
  return { text: piece };
}

// What she adds to her message about the place she opened. `got` = what the server answered when the line was sent to it ({ status, lines }), or null.
//   'רשמתי לעצמי: "…"'   the line was written
//   null                  the same words are there already: nothing to say
//   a short sentence      it was not written — her notebook is full, or the server did not answer
export function toldNote(told, got) {
  const status = got && typeof got === 'object' ? got.status : null;
  if (status === 'kept') return `${TOLD.kept} "${told.text.length > MAX_SAID ? `${told.text.slice(0, MAX_SAID).trim()}…` : told.text}"`;
  if (status === 'same') return null;
  return status === 'full' ? TOLD.full : TOLD.failed;
}
