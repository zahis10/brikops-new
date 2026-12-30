// Viola's memory, the second stage of the road — she USES what she knows. Zahi, 28.12: "יוכלו לדבר איתה, היא תבין אותם תכבד את המידע ותזכור את מה שצריך".
// A sentence her own rules do not read to the end goes to the AI model, as before. The server sends with it the lines of her notebook that were told in
// this project (the newest few, each with the day it was written). When a line decided the answer the server says which — "by": the words of that line,
// taken from the notebook itself and never from the model — and she says it: what she leaned on is always seen. A line may decide in two ways:
//   - what the sentence points at without naming it ("בבניין שלי", "בבניין שאני מנהל", "בתחום שלי"): the reading holds it as if it were said ("buildings",
//     "trade"…), with "by"                                                                                                          -> usedOf
//   - the building of an apartment that was said without settling its building ("הברז בדירה 7 מטפטף"): the reading holds apart, in "own", the buildings
//     the lines say are the user's, with "by" — and they do one thing only: they work her own question which building (assistantOwnPlace.js) -> ownLineOf
// The server sends the lines for the super admins only, for now (services/assistantUnderstandService.js sends the id of the project to their address
// alone). Pure functions, no React, no network.
import { MAX_LEN } from './assistantMemory';
import { flat } from './assistantNoteReading';

const MAX_SAID = 60;   // characters of the line, as she says it back
export const USED = 'לפי מה שרשמתי:';
export const USED_MANY = 'לפי מה שרשמתי על הבניינים שלך';   // several buildings were known, and one of them was the answer: no one line says it all
const KINDS = ['list', 'page', 'defect'];   // what a line of her notebook may decide: a request to see something, or where a new defect is
const given = (v) => v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length);

// the line a reading leaned on:   { text }   |   null
const lineOf = (reading) => {
  if (!reading || typeof reading !== 'object' || !KINDS.includes(reading.do) || typeof reading.by !== 'string') return null;
  const line = flat(reading.by);
  return line && line.length <= MAX_LEN ? { text: line } : null;
};
// The model's reading, when a line of her notebook told what the sentence points at:   { text }   that line   |   null
export const usedOf = (reading) => (!!reading && !given(reading.own) ? lineOf(reading) : null);
// … and when a line told the building of an apartment that was said with no building ("own"):   { text }   that line   |   null
export const ownLineOf = (reading) => (!!reading && given(reading.own) ? lineOf(reading) : null);

// What goes to the model's address with a sentence: the sentence, the names of the buildings when there are any — and, to the super admins' address alone
// (`chosen` is not true), the id of the project the sentence was said in; and with it `only_known`, when the sentence is sent only because her notebook
// may answer her own question (assistantOwnPlace.js): the server then answers at once, without the model, when the user told her nothing in this project.
// A regular user's question is, to the letter, the question of before.
export function questionOf(text, buildings, chosen, projectId, onlyKnown) {
  const body = Array.isArray(buildings) && buildings.length ? { text, buildings } : { text };
  if (chosen !== true && typeof projectId === 'string' && projectId) { body.project_id = projectId; if (onlyKnown === true) body.only_known = true; }
  return body;
}

// What she says of the line: 'לפי מה שרשמתי: "…"' — in her message about the place she opened, or under the place in her draft.
// `used.many`: the answer came out of several buildings her notebook knows — she says so in her own words, and quotes no one line.
export const usedNote = (used) => (used.many === true ? USED_MANY : `${USED} "${used.text.length > MAX_SAID ? `${used.text.slice(0, MAX_SAID).trim()}…` : used.text}"`);
