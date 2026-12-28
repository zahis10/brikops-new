// "מה את יודעת לעשות?", "במה את יכולה לעזור לי?", "עזרה" (#640): Viola says what she can do today — and what not yet — with one sentence to try
// next to each thing. A fixed answer: it is kept in step with what she really does (the tests run every sentence she offers here through her own answer()).
// Pure functions, no React, no network.
const GREETING = /^(?:(?:היי|הי|הלו|שלום|ויולה|אז|טוב|אוקיי|אוקי|עכשיו|ועכשיו|רגע|תגידי|תגיד|ספרי|תספרי|הסבירי|תסבירי|תראי|הראי|לי)\s+)+/;   // a greeting, her name, a word a sentence opens with ("אז מה את יודעת לעשות", "תגידי לי …")
// the sentence as it is compared: no punctuation, no greeting in front, no "please" / her name at the end
export const plain = (text) => String(text == null ? '' : text).normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0591-\u05c7]/g, '').replace(/[?!.,:;"'`׳״…]/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(GREETING, '').replace(/(?:\s+(?:ויולה|בבקשה|תודה))+$/, '').trim();
const ASKS = [
  /^(?:עזרה|אפשר עזרה|(?:אני )?(?:צריך|צריכה|רוצה|מבקש|מבקשת) עזרה|עזרי לי|תעזרי לי|תעזור לי)$/,
  /^(?:מה|במה|איך|כיצד) (?:עוד )?(?:את|אתה) (?:יודעת|יודע|יכולה|יכול|מסוגלת|מסוגל)(?: |$)/,   // "מה את יודעת לעשות", "איך את יכולה להקל על חיי"
  /^(?:מה|במה) (?:אפשר|ניתן) (?:לבקש|לשאול|לעשות|להגיד|לומר|להיעזר)(?: |$)/,                    // "מה אפשר לבקש ממך"
  /^(?:מי|מה) (?:את|אתה)$/,
  /^מה (?:את|אתה) עושה(?: (?:פה|כאן|בשבילי|עבורי))?$/,                                           // "מה את עושה?"
  /^(?:בשביל מה|למה) (?:את|אתה) (?:פה|כאן|טובה|טוב|משמשת|משמש)$/,
  /^מה (?:היכולות|התפקיד) שלך(?: |$)/,
  /^(?:מה|אילו|איזה) (?:הפקודות|פקודות|האפשרויות|אפשרויות)(?: |$)/,
  /^(?:איך|כיצד) (?:אני )?(?:משתמש|משתמשת|משתמשים|להשתמש|עובד|עובדת|עובדים|לעבוד) (?:בך|איתך|אתך|בזה|עם זה)(?: |$)/,
  /^(?:איך|כיצד) (?:זה עובד|את עובדת)$/,
];
export const isHelp = (text) => { const t = plain(text); return !!t && ASKS.some((re) => re.test(t)); };
export const HELP_ASK = 'מה את יודעת לעשות?';   // #665: the question itself, offered as the last of the examples under her field
// #684 — her window opens clean. Zahi, 27.12: "יש המון מידע והמון פרטים שאתה כבר שוכח בכלל מה אתה רוצה ואיפה ללחוץ על הצט בוקס כדי לדבר איתה".
// The words in her empty field say what it is for (it used to show an example — "למשל: הליקויים של בניין 1 דירה 1" — and he found that unclear):
export const FIELD_HINT = 'כתוב כאן מה אתה צריך';
// and under the field two sentences are offered, not four: the first of the project's own (assistantGo.examples), and the question that lists them all.
export const offered = (tries) => [...(Array.isArray(tries) ? tries : []).slice(0, 1), HELP_ASK];

export const HELP = {
  head: 'מה אני יודעת לעשות',
  text: 'לחץ על דוגמה כדי לנסות אותה.',   // #666: a pressed example is answered at once
  go: 'להעביר אותך לכל דף בפרויקט, לבניין או לדירה',
  list: 'לפתוח רשימת ליקויים מסוננת: לפי תחום, מצב, איחור, מילה, בניין או דירה',
  more: 'להמשיך מרשימה שכבר פתוחה',
  make: 'להכין ליקוי חדש ממשפט אחד: אני ממלאת את הטופס, ואתה מצלם ומאשר',   // #655 (assistantDraft.js)
  wait: 'להגיד לך מה מחכה לך עכשיו בפרויקט',   // #683 (assistantWaiting.js)
  keep: 'לזכור מה שתבקש: אמור "תזכרי ש…", ואני רושמת בפנקס שלי',   // her memory, step 1 (assistantMemory.js)
  learn: 'ללמוד מילים שלך: כשאני לא מכירה מילה אני שואלת, וזוכרת לפעם הבאה',
  note: 'עוד לא: לענות על "כמה…?". אלמד בקרוב.',
};
// -> her answer: { kind: 'help', head, text, items: [{ text, example | null }], note }.  `tries` = the three sentences of this project (assistantGo.examples),
// so that the place in the first example is a real building and apartment of this project when they are known. The sentence to try for a new defect (#655)
// is said of that same apartment; when no apartment is known there is none.
export function helpAnswer(tries) {
  const place = (tries || []).find((s) => /דירה/.test(s)) || (tries || [])[0] || 'קחי אותי לדף הבטיחות';
  const at = /^הליקויים של (.+ דירה \S+)$/.exec(place);
  return { kind: 'help', head: HELP.head, text: HELP.text, note: HELP.note, items: [
    { text: HELP.go, example: place },
    { text: HELP.list, example: 'הליקויים הפתוחים של החשמלאי' },
    { text: HELP.more, example: 'רק הפתוחים' },
    { text: HELP.make, example: at ? `ליקוי ב${at[1]}, נזילה בכיור` : null },
    { text: HELP.wait, example: 'מה מחכה לי?' },
    { text: HELP.keep, example: 'מה את זוכרת?' },
    { text: HELP.learn, example: null },
  ] };
}
