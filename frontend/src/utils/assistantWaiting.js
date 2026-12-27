// "מה מחכה לי?" (#683): Viola is asked in words — typed or spoken — what waits for the user, and she answers with the lines of her brief (#679), read at
// that moment. Her own rules know the plain ways to ask it (below); a sentence that asks it in other words is read by the AI model behind the scenes
// (contractor_ops/assistant_understand.py: the reading {"do":"brief"}), and her answer is the same one.
// The lines themselves are the server's (contractor_ops/assistant_brief.py), as when her window opens: nothing of them is chosen here, or by the model.
// Only a sentence that asks for all of it is hers here. "מה מחכה לאישור", "מה באיחור", "מה מחכה לי בבניין 2" ask for a list: they stay with her list rules
// and with the model. And a word this site taught her (her notebook) is the site's own name for a page or a place, so a sentence that has one stays
// with what she was taught. Pure functions, no React, no network.
import { plain } from './assistantHelp';
import { headOf } from './assistantBrief';

const TAIL = '(?: (?:היום|עכשיו|כרגע|הבוקר|כאן|פה|בפרויקט(?: הזה)?))*';   // "… היום", "… עכשיו בפרויקט"
const ask = (body) => new RegExp(`^(?:${body})${TAIL}$`);
const ASKS = [
  ask('מה (?:עוד )?(?:מחכה|מחכים|ממתין|ממתינים) לי'),                              // "מה מחכה לי", "מה עוד ממתין לי היום"
  ask('(?:מה|אילו|איזה|איזו) ה?דברים(?: ש?(?:מחכים|ממתינים) לי)?'),                 // "איזה דברים?" (after her greeting), "מה הדברים שמחכים לי"
  ask('(?:מה יש לי|יש לי (?:משהו|מה))(?: (?:חדש|לעשות|לטפל))?'),                    // "מה יש לי היום", "יש לי משהו לעשות"
  ask('(?:מה|יש(?: משהו)?) חדש(?: (?:אצלי|לי))?'),                                   // "מה חדש", "יש משהו חדש"
  ask('מה (?:הכי )?(?:דחוף|בוער)(?: (?:לי|אצלי))?'),                                // "מה הכי דחוף עכשיו"
  ask('מה (?:על הפרק|המצב|העדכונים)(?: (?:אצלי|שלי))?'),                            // "מה על הפרק", "מה המצב בפרויקט"
  ask('ב?מה (?:אני )?(?:צריך|צריכה|כדאי) לטפל'),                                    // "במה צריך לטפל"
  ask('מה (?:דורש|מצריך|צריך) (?:טיפול|התייחסות)(?: (?:שלי|ממני))?'),               // "מה דורש טיפול"
  ask('על מה (?:אני )?(?:צריך|צריכה|כדאי)(?: לי)? לעבור'),                          // "על מה אני צריך לעבור היום"
  ask('מה נשאר לי(?: (?:לעשות|לטפל))?'),                                            // "מה נשאר לי לעשות"
];
// the sentence asks what waits for the user. `learned` = her notebook: a taught word in the sentence, and it is not hers here
export function isWaiting(text, learned) {
  const t = plain(text);
  if (!t || !ASKS.some((re) => re.test(t))) return false;
  return !(Array.isArray(learned) ? learned : []).some((l) => { const p = l && typeof l.phrase === 'string' ? plain(l.phrase) : ''; return !!p && ` ${t} `.includes(` ${p} `); });
}

// the model read the sentence as that same question: "do" alone, as the server lets it through (a brief with anything next to it is not one)
export const isWaitingReading = (reading) => !!reading && typeof reading === 'object' && !Array.isArray(reading) && reading.do === 'brief' && Object.keys(reading).length === 1;

export const WAITING = {
  how: 'לחיצה על שורה פותחת אותה.',
  none: 'כרגע שום דבר לא מחכה לך.',
  later: 'כשמשהו יחכה לך בפרויקט הזה, אגיד לך כשתפתח אותי.',
  failed: 'לא הצלחתי לבדוק עכשיו.',
  again: 'בדוק את החיבור ונסה שוב.',
};
// Her answer. `rows` = the lines that were read now (assistantBrief.tidy), or null when the server did not answer.
//   -> { kind: 'brief', head, text, rows }   the lines, in her answer box: a tap on a line opens its page, as at the top of her window
//      { kind: 'say', head, text }            nothing waits, or it could not be checked
export function waitingAnswer(rows) {
  if (!Array.isArray(rows)) return { kind: 'say', head: WAITING.failed, text: WAITING.again };
  if (!rows.length) return { kind: 'say', head: WAITING.none, text: WAITING.later };
  return { kind: 'brief', head: headOf(rows), text: WAITING.how, rows };
}
