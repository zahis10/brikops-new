// Viola's memory, the second stage of the road — she USES what she knows. Zahi, 28.12: "יוכלו לדבר איתה, היא תבין אותם תכבד את המידע ותזכור את מה שצריך".
// A sentence her own rules do not read goes to the AI model, as before. From this step the server sends with it the lines of her notebook that were
// told in this project (the newest few, each with the day it was written), so that the model can tell what "הבניין שלי" points at. When a line decided
// the answer the server says which — "by": the words of that line, taken from the notebook itself and never from the model — and her message about
// the place she opened says it: what she leaned on is always seen. In this step the server sends the lines for the super admins only
// (services/assistantUnderstandService.js sends the id of the project to their address alone). Pure functions, no React, no network.
import { MAX_LEN } from './assistantMemory';
import { flat } from './assistantNoteReading';

const MAX_SAID = 60;   // characters of the line, as her message says it back
export const USED = 'לפי מה שרשמתי:';

// The model's reading, when it is a request — a list or a page — that was understood with the help of a line of her notebook:
//   { text }   that line   |   null   a reading of another kind, or one that leaned on no line
export function usedOf(reading) {
  if (!reading || typeof reading !== 'object' || (reading.do !== 'list' && reading.do !== 'page') || typeof reading.by !== 'string') return null;
  const line = flat(reading.by);
  return line && line.length <= MAX_LEN ? { text: line } : null;
}

// What goes to the model's address with a sentence: the sentence, the names of the buildings when there are any — and, to the super admins' address alone
// (`chosen` is not true), the id of the project the sentence was said in. A regular user's question is, to the letter, the question of before.
export function questionOf(text, buildings, chosen, projectId) {
  const body = Array.isArray(buildings) && buildings.length ? { text, buildings } : { text };
  if (chosen !== true && typeof projectId === 'string' && projectId) body.project_id = projectId;
  return body;
}

// What she adds to her message about the place she opened: 'לפי מה שרשמתי: "…"'
export const usedNote = (used) => `${USED} "${used.text.length > MAX_SAID ? `${used.text.slice(0, MAX_SAID).trim()}…` : used.text}"`;
