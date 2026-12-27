import React, { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { headOf, moreOf, shownOf } from '../../utils/assistantBrief';

// The lines of Viola's brief (#679), inside her answer box: a line for each thing that is relevant now — its number when it has one, what waits, and
// a tap that takes the user there (she says "פתחתי את …" when the page is on the screen, as always). The box itself says "יש לך 3 דברים".
// She answers with them when she is asked in words ("מה מחכה לי?", #683), and when the one line her window opens with is tapped (#684,
// AssistantBriefLine.jsx) — until #684 they stood above her field, with a head of their own.
// `brief` is { rows }. The lines are the server's, and the list is open: whatever comes is shown, the first few at once and the rest behind
// "הצג את כל". With no lines nothing is drawn.
// The lines are buttons of 48 px; the window's one main button stays "המשך". Only classes the app's CSS already has.
const AssistantBrief = ({ brief, onGo }) => {
  const [all, setAll] = useState(false);
  const rows = brief && Array.isArray(brief.rows) ? brief.rows : [];
  if (!rows.length) return null;
  const more = moreOf(rows, all);
  return (
    <section data-assistant-brief aria-label={headOf(rows)}>
      <ul className="space-y-1.5">
        {shownOf(rows, all).map((row) => (
          <li key={row.key}>
            <button type="button" onClick={() => onGo(row)} aria-label={row.say} className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 text-right hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
              <span className="flex h-8 min-w-[32px] shrink-0 items-center justify-center rounded-full bg-slate-100 px-2 text-sm font-bold text-slate-900">
                {row.n === null ? <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true" /> : row.n}
              </span>
              <span className="min-w-0 flex-1 text-[15px] leading-snug text-slate-800">{row.text}</span>
              <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {more && (
        <button type="button" aria-expanded={all} onClick={() => setAll((now) => !now)} className="mt-1.5 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
          {more}
        </button>
      )}
    </section>
  );
};

export default AssistantBrief;
