// "לא נכון" on a place Viola opened by her own rules — the step after the oversight: the button is there wherever she opens a place for a sentence.
// Until now it came only with a place the AI model named, or one she went to by a correction (AssistantSheet.go). A place of her own rules could not
// be told that it was the wrong one, and nobody knew of it.
//   - the press is a miss of the oversight (assistantMiss.wrongMiss: "היא פתחה לפי החוקים שלה: …");
//   - her window opens again on the sentence, and she asks to which page to take the person. She does not offer the place that was just refused, and
//     she does not ask the model again: it was asked before she went (assistantFirst.js);
//   - nothing is remembered for the sentence yet, so she promises nothing: "בחר, ואזכור לפעם הבאה" is not said. Only when her rules, with no page
//     open, did not know a word of the sentence is the question her usual one about that word — and what is taught there is a lesson, as always.
// A place the person chose by pressing one of her buttons has no "לא נכון": he chose it himself.
// Pure functions and one value in memory — no React, no network, nothing kept on the device.
import { askPage } from './assistantFix';

// the sentence that led her to the place `a` by her own rules alone — not by the model or a correction (`guessed`), not by something she was taught or
// told just now (`leaned`) — or null: then this button is not hers to show
export const ownFor = (a, said, guessed, leaned) => (!guessed && !leaned && !!a && a.kind === 'go' && typeof said === 'string' && said.trim() ? said.trim() : null);

let refused = null;   // the sentence whose own place was refused a moment ago: kept until her window has opened on it again
export const refuseOwn = (text) => { refused = typeof text === 'string' ? text : null; };
export const ownRefused = (text) => { const was = refused !== null && refused === text; refused = null; return was; };

// her question right after it: "סליחה, טעיתי." and the pages. `plain` = her own answer to the sentence when no page is open
export function afterOwn(plain) {
  const q = askPage(plain);
  return { ...q, fixing: !!q.said, wrong: true };
}
