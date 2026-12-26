// The list the super admin chooses a manager from (#664), opened from the row "המנהלים שבחרתי": the users of the app, managers first, with a search by
// name or phone. A tap on a user adds him to the chosen — the row does the saving — and a user who is already there is marked "ברשימה".
// Choosing sends nothing to the user. The list is asked from the server each time the window opens and as the search is typed.
// The window opens without a focus of its own: on a phone the keyboard stays down until the search field is touched.
// #676b: the same list serves the row "מי שחסמתי" (AssistantBlockedRow.jsx), which gives its own `words`; without them the words are the ones of the chosen.
import React, { useEffect, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Loader2, Search, X } from 'lucide-react';
import { assistantChosenService } from '../../services/assistantChosenService';
import { getRoleLabel } from '../../utils/roleLabels';

const about = (p) => [p.role ? getRoleLabel(p.role) : '', p.project ? (p.more_projects > 0 ? `${p.project} ועוד ${p.more_projects}` : p.project) : ''].filter(Boolean).join(' · ');

const WORDS = { title: 'בחירת מנהל', hint: 'לוחצים על שם כדי להוסיף אותו לרשימה. שום הודעה לא נשלחת אליו.', pick: 'הוספה', picked: 'ברשימה', full: 'הרשימה מלאה. כדי להוסיף צריך קודם להסיר מישהו.' };

export default function AssistantChosenPicker({ open, onClose, chosenIds, full, saving, onPick, words = WORDS }) {
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { if (!open) { setQ(''); setData(null); setError(''); } }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      assistantChosenService.candidates(q.trim())
        .then((next) => { if (alive) { setData(next); setError(''); } })
        .catch(() => { if (alive) setError('שגיאה בטעינת המשתמשים'); });
    }, q ? 250 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, q]);

  const people = Array.isArray(data?.people) ? data.people : [];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content dir="rtl" onOpenAutoFocus={(e) => e.preventDefault()} className="fixed inset-x-4 top-[8vh] z-50 mx-auto flex max-h-[84vh] max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-xl focus:outline-none">
          <div className="flex items-start gap-2 border-b border-slate-200 py-2 pl-1 pr-4">
            <div className="min-w-0 flex-1 py-1.5">
              <DialogPrimitive.Title className="text-base font-bold text-slate-900">{words.title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-0.5 text-xs text-slate-500">{words.hint}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close aria-label="סגירה" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
              <X className="h-5 w-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          <div className="relative px-4 pt-3">
            <Search className="pointer-events-none absolute right-7 top-[26px] h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="חיפוש משתמש לפי שם או טלפון"
              placeholder="חיפוש לפי שם או טלפון"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-right text-base text-slate-800 placeholder:text-sm placeholder:text-slate-400"
            />
          </div>
          <div className="min-h-[120px] flex-1 overflow-y-auto px-4 pb-4 pt-3">
            {error ? <div className="text-xs text-red-600" role="alert">{error}</div>
              : !data ? <Loader2 className="mx-auto mt-4 h-5 w-5 animate-spin text-slate-500" aria-label="טוען את המשתמשים" />
              : people.length === 0 ? <div className="py-6 text-center text-sm text-slate-500">לא נמצא משתמש כזה</div> : (
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {people.map((p) => {
                    const inList = chosenIds.has(p.user_id);
                    return (
                      <li key={p.user_id}>
                        <button
                          type="button"
                          disabled={inList || full || saving}
                          onClick={() => onPick(p)}
                          className="flex min-h-[56px] w-full items-center gap-2 px-3 py-1.5 text-right hover:bg-slate-50 disabled:hover:bg-white"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-slate-900">{p.name || 'משתמש'}</span>
                            {about(p) && <span className="mt-px block text-xs text-slate-500">{about(p)}</span>}
                          </span>
                          {inList ? (
                            <span className="flex items-center gap-1 whitespace-nowrap text-xs text-emerald-700"><Check className="h-3.5 w-3.5" aria-hidden="true" />{words.picked}</span>
                          ) : (
                            <span className={`whitespace-nowrap rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-800 ${full ? 'opacity-50' : ''}`}>{words.pick}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            {data?.more === true && <div className="mt-2 text-xs text-slate-400">מוצגים {people.length} הראשונים. כדי למצוא משתמש אחר, חפש לפי שם.</div>}
            {full && <div className="mt-2 text-xs text-slate-400">{words.full}</div>}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
