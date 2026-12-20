import React from 'react';
import { Loader2 } from 'lucide-react';

// What a chosen manager reads before a sentence of his may go to the AI model — inside Viola's window, in the place of her field (AssistantSheet.jsx).
// Who the model belongs to, what is sent to it, and what is not. "מסכים, אפשר להתחיל" is kept on the server, and the server itself refuses the model to
// anybody who did not agree — the screen is not the guard. "לא עכשיו" opens her window without the model: she works with her fixed rules alone.
// The line "פרטיות ו-AI" of her window opens the same text again: to agree later, or — for somebody who agreed — to take the consent back.
// When this text changes what is sent, CONSENT_VERSION goes up (utils/assistantAccess.js and the server's assistant_access.py): everybody is asked again.
const PRIMARY = 'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-semibold text-white hover:bg-amber-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';
const QUIET = 'flex min-h-[44px] w-full items-center justify-center rounded-xl text-[15px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const Row = ({ title, children }) => (
  <div className="px-3 py-2.5">
    <p className="text-[13px] font-bold text-slate-900">{title}</p>
    <p className="mt-0.5 text-sm leading-snug text-slate-700">{children}</p>
  </div>
);

export default function AssistantConsent({ consent }) {
  const { agreed, busy } = consent;
  return (
    <div className="space-y-3 px-4 pb-4 pt-4" data-assistant-consent>
      <p className="text-[15px] leading-normal text-slate-800">כדי להבין משפט שלם אני נעזרת במודל בינה מלאכותית של חברת Anthropic.</p>
      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        <Row title="מה נשלח אליה">רק המשפט שכתבת או אמרת לי, ושמות הבניינים בפרויקט.</Row>
        <Row title="מה לא נשלח">השם שלך, פרטי הקשר שלך, תמונות, והליקויים שכבר רשומים בפרויקט.</Row>
      </div>
      <p className="text-[13px] leading-normal text-slate-600">
        Anthropic אינה רשאית לאמן את המודלים שלה על התוכן הזה. שום דבר לא נוצר בלי אישור שלך.{' '}
        <a href="/legal/privacy.html" target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-slate-800 underline">מדיניות הפרטיות</a>
      </p>
      {agreed ? (
        <>
          <p className="text-[13px] leading-normal text-slate-600">הסכמת לזה. אפשר לבטל בכל רגע: מאותו רגע שום משפט שלך לא נשלח למודל, ואני ממשיכה לעבוד בלעדיו.</p>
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
