import React from 'react';
import { Loader2 } from 'lucide-react';

// What a person reads before a sentence of his may go to the AI model — inside Viola's window, in the place of her field (AssistantSheet.jsx).
// Who the model belongs to, what is sent to it, what is not — and what is kept to improve her: a sentence she failed on, with no record of who wrote
// it, deleted after 30 days. "מסכים, אפשר להתחיל" is kept on the server, and the server itself refuses the model to anybody who did not agree, and keeps
// a sentence only of a consent to a text that says so — the screen is not the guard. "לא עכשיו" opens her window without the model: she works with her
// fixed rules alone. The line "פרטיות ו-AI" of her window opens the same text again: to agree later, or — for somebody who agreed — to take the consent back.
// This text is number CONSENT_VERSION (utils/assistantAccess.js; the server's assistant_access.py holds the same number). Nobody who agreed is asked
// again (Zahi: "לאשר פעם אחת שימוש וזהו"): somebody who agreed before the row "מה נשמר כדי לשפר אותי" (`keeps` is not true) reads here that the keeping
// is not agreed to yet, and may agree to it with one press — until then only a number is kept of him (utils/assistantKeeps.js).
const PRIMARY = 'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-semibold text-white hover:bg-amber-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';
const QUIET = 'flex min-h-[44px] w-full items-center justify-center rounded-xl text-[15px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
const ALSO = 'flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white text-[15px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
const NOTE = 'text-[13px] leading-normal text-slate-600';

const Row = ({ title, children }) => (
  <div className="px-3 py-2.5">
    <p className="text-[13px] font-bold text-slate-900">{title}</p>
    <p className="mt-0.5 text-sm leading-snug text-slate-700">{children}</p>
  </div>
);

export default function AssistantConsent({ consent }) {
  const { agreed, keeps, busy } = consent;
  return (
    <div className="space-y-3 px-4 pb-4 pt-4" data-assistant-consent>
      <p className="text-[15px] leading-normal text-slate-800">כדי להבין משפט שלם אני נעזרת במודל בינה מלאכותית של חברת Anthropic.</p>
      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        <Row title="מה נשלח אליה">רק המשפט שכתבת או אמרת לי, ושמות הבניינים בפרויקט.</Row>
        <Row title="מה לא נשלח">השם שלך, פרטי הקשר שלך, תמונות, והליקויים שכבר רשומים בפרויקט.</Row>
        <Row title="מה נשמר כדי לשפר אותי">משפט שלא הצלחתי לבצע, או שסימנת עליו "לא נכון", נשמר אצלנו בלי לרשום מי כתב אותו, ונמחק אחרי 30 יום.</Row>
      </div>
      <p className={NOTE}>
        Anthropic אינה רשאית לאמן את המודלים שלה על התוכן הזה. שום דבר לא נוצר בלי אישור שלך.{' '}
        <a href="/legal/privacy.html" target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-slate-800 underline">מדיניות הפרטיות</a>
      </p>
      {agreed ? (
        <>
          {keeps ? (
            <p className={NOTE}>הסכמת לזה. אפשר לבטל בכל רגע: מאותו רגע שום משפט שלך לא נשלח למודל ולא נשמר, ואני ממשיכה לעבוד בלעדיו.</p>
          ) : (
            <>
              <p className={NOTE}>הסכמת לשליחה למודל. את השמירה לשיפור עוד לא אישרת, ולכן ממך נשמר רק מספר, בלי המשפט.</p>
              <button type="button" onClick={consent.yes} disabled={busy} className={ALSO}>מסכים גם לשמירה</button>
            </>
          )}
          <button type="button" onClick={consent.back} disabled={busy} className={PRIMARY}>חזרה לויולה</button>
          <button type="button" onClick={consent.withdraw} disabled={busy} className={QUIET}>
            {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            ביטול ההסכמה
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={consent.yes} disabled={busy} className={PRIMARY}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            מסכים, אפשר להתחיל
          </button>
          <button type="button" onClick={consent.notNow} disabled={busy} className={QUIET}>לא עכשיו</button>
        </>
      )}
    </div>
  );
}
