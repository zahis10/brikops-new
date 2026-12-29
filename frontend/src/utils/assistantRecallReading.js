// Viola's memory, step 3 — the AI model behind her rules. Zahi, 21.12: "הAI תמיד צריך להיות שם מאחורי הקלעים למקרה שמשהו לא ברור או לא הובן".
// "מה את זוכרת על הטיח?" and "תשכחי את זה" her own rules read (assistantRecall.js). Another wording of the two — "את זוכרת מה אמרתי לך על הטיח?",
// "מה שאמרתי על המנוף כבר לא רלוונטי" — her rules do not understand, so it goes to the model exactly as it did before this step. The model may now
// read it as a RECALL or as a FORGET, and point at the thing as a piece of the sentence (the server: contractor_ops/assistant_understand_recall.py —
// "do": "recall" | "forget", "about"). Her window then goes on as it does after her own rules: it reads her notebook of the user and finds the
// lines ON THE DEVICE (assistantRecall.linesAbout).
// Nothing of the notebook is sent to the model — it reads the sentence only, as before — and a line is deleted only by "מחק".
// Pure functions, no React, no network.
import { flat } from './assistantNoteReading';
import { hasThing } from './assistantRecall';

const MAX_ABOUT = 60;   // characters of the thing, as the server allows it (assistant_understand_recall.MAX_ABOUT)

// The model's reading of the sentence `said`, when it is about her notebook:
//   { kind: 'recall', about? }   what assistantGo gives for "מה את זוכרת?" / "מה את זוכרת על הטיח?"
//   { kind: 'forget', lost }     lost = { about } | { that: true }, as assistantRecall.toForget gives it
//   null                         a reading of another kind, one with anything else in it, or a thing that is not a piece of the sentence
export function askedOf(reading, said) {
  if (!reading || typeof reading !== 'object' || (reading.do !== 'recall' && reading.do !== 'forget')) return null;
  if (Object.keys(reading).some((key) => key !== 'do' && key !== 'about')) return null;
  let about = null;
  if ('about' in reading) {
    about = typeof reading.about === 'string' ? flat(reading.about) : '';
    if (!about || about.length > MAX_ABOUT || !flat(said).includes(about)) return null;
    if (!hasThing(about)) about = null;   // "זה", "את זה": no thing was named
  }
  if (reading.do === 'recall') return about ? { kind: 'recall', about } : { kind: 'recall' };
  return { kind: 'forget', lost: about ? { about } : { that: true } };
}
