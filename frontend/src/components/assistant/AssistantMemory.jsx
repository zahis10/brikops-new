import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { shownOf, moreOf } from '../../utils/assistantBrief';
import { MEMORY } from '../../utils/assistantMemory';
import { writtenOn } from '../../utils/assistantMemoryDate';

// The lines of Viola's notebook (her memory, step 1), inside her answer box: what the user asked her to remember, newest first, and next to every line
// a button that deletes it. A line is not deleted by one press: the button asks "למחוק את השורה?", and "מחק" deletes — on site a thumb lands where it
// was not meant to. `rows` are the server's; `onForget(id)` deletes a line there and answers whether it did — her window then shows the lines that are left.
// The first few lines are shown at once and the rest behind "הצג את כל", as in her brief. Buttons of 44 px; only classes the app's CSS already has.
// `ask` (her memory, step 3): the line she was told to forget — its question is open when the lines are shown; it too is deleted only by "מחק".
// Under every line, in small letters: when it was written ("נרשם היום", "נרשם ביום שלישי, 15.12") — "בשבוע הבא" means a week only next to its date.
const Written = ({ at }) => {
  const when = writtenOn(at, new Date());
  return when ? <p data-assistant-written className="mt-0.5 text-xs text-slate-500">{when}</p> : null;
};

const AssistantMemory = ({ rows, ask, onForget }) => {
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState(ask || null);   // the line whose button was pressed
  useEffect(() => { setAsking(ask || null); }, [rows, ask]);   // other lines came: no question of the lines before stays open
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const forget = async (id) => {
    setBusy(true);
    setFailed(false);
    const done = await onForget(id);
    setBusy(false);
    setAsking(null);
    if (!done) setFailed(true);
  };
  const more = moreOf(rows, all);
  return (
    <section data-assistant-memory className="mt-3" aria-label="הפנקס של ויולה">
      <ul className="space-y-1.5">
        {shownOf(rows, all).map((row) => (
          <li key={row.id} className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center gap-1 pr-3">
              <div className="min-w-0 flex-1 py-2.5">
                <p className="break-words text-[15px] leading-snug text-slate-800">{row.text}</p>
                <Written at={row.at} />
              </div>
              <button type="button" aria-label={`מחיקה: ${row.text}`} aria-expanded={asking === row.id} disabled={busy} onClick={() => { setFailed(false); setAsking(asking === row.id ? null : row.id); }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {asking === row.id && (
              <div className="flex items-center gap-2 border-t border-slate-200 px-3 py-2">
                <p className="min-w-0 flex-1 text-sm text-slate-700">{MEMORY.ask}</p>
                <button type="button" data-assistant-forget disabled={busy} onClick={() => forget(row.id)} className="min-h-[44px] rounded-xl border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">מחק</button>
                <button type="button" disabled={busy} onClick={() => setAsking(null)} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">ביטול</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">{MEMORY.notDeleted}</p>}
      {more && (
        <button type="button" aria-expanded={all} onClick={() => setAll((now) => !now)} className="mt-1.5 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
          {more}
        </button>
      )}
    </section>
  );
};

export default AssistantMemory;
