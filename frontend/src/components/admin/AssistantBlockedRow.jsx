// The users the super admin closed the AI model for, inside the admin card "הגדרות פלטפורמה": shown under the model's row while its switch stands on
// "כולם" (AssistantModelRow.jsx). "Like the chosen, the other way round": on "כולם" the model answers everybody who sees Viola and agreed — but them.
// A blocked user keeps Viola herself, with her fixed rules, and nothing is sent to him. A user is blocked from the list of the app's users
// (AssistantChosenPicker.jsx, with the words of this row) and opened again with the X — at once, without a question: nothing of his is lost by it, and
// blocking him again is one tap. The row loads and saves by itself (services/assistantBlockedService.js).
import React, { useEffect, useState } from 'react';
import { Ban, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { assistantBlockedService } from '../../services/assistantBlockedService';
import { BLOCK_WORDS, blockedLine } from '../../utils/assistantBlocked';
import { getRoleLabel } from '../../utils/roleLabels';
import AssistantChosenPicker from './AssistantChosenPicker';

// a message of the server is shown only when it is written for people (in Hebrew); otherwise a plain sentence
const said = (err, otherwise) => { const detail = err.response?.data?.detail; return typeof detail === 'string' && /[\u0590-\u05FF]/.test(detail) ? detail : otherwise; };
const nameOf = (p) => (p.exists === false ? 'משתמש שנמחק' : p.name || p.phone || 'משתמש');
const about = (p) => [p.role ? getRoleLabel(p.role) : '', p.project ? (p.more_projects > 0 ? `${p.project} ועוד ${p.more_projects}` : p.project) : ''].filter(Boolean).join(' · ');

export default function AssistantBlockedRow() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);   // the list he blocks from is open

  useEffect(() => {
    let alive = true;
    assistantBlockedService.list()
      .then((next) => { if (alive) setData(next); })
      .catch(() => { if (alive) setError('שגיאה בטעינת רשימת החסומים'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const people = Array.isArray(data?.people) ? data.people : [];
  const max = Number.isInteger(data?.max) ? data.max : 200;
  const full = people.length >= max;

  const add = async (person) => {
    if (!person || saving || full) return;
    setSaving(true);
    try {
      const next = await assistantBlockedService.add(person.user_id);
      setData(next);
      toast.success(next.added ? 'נחסם. ויולה עובדת אצלו בלי AI' : 'כבר חסום');
    } catch (err) {
      toast.error(said(err, 'לא נחסם. נסה שוב.'));
    } finally { setSaving(false); }
  };

  const remove = async (person) => {
    setSaving(true);
    try {
      setData(await assistantBlockedService.remove(person.user_id));
      toast.success('שוחרר. ה-AI פתוח לו שוב');
    } catch (err) {
      toast.error(said(err, 'לא שוחרר. נסה שוב.'));
    } finally { setSaving(false); }
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <div className="text-sm font-medium text-slate-800">מי שחסמתי</div>
      {loading ? <Loader2 className="w-5 h-5 mt-2 animate-spin text-slate-500" aria-label="טוען את רשימת החסומים" /> : error ? (
        <div className="text-xs text-red-600 mt-1" role="alert">{error}</div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mt-0.5">{blockedLine(people.length)}</div>
          {people.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {people.map((p) => (
                <li key={p.user_id} className="flex min-h-[60px] items-center gap-2 py-1.5 pl-1 pr-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900">{nameOf(p)}</div>
                    {about(p) && <div className="mt-px text-xs text-slate-500">{about(p)}</div>}
                  </div>
                  <button
                    type="button"
                    aria-label={`שחרור מהחסימה: ${nameOf(p)}`}
                    disabled={saving}
                    onClick={() => remove(p)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <X className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={saving || full}
            onClick={() => setPicking(true)}
            className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-[18px] text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <Ban className="h-[18px] w-[18px]" aria-hidden="true" />
            חסימת משתמש
          </button>
          {full && <div className="text-xs text-slate-400 mt-2">{BLOCK_WORDS.full}</div>}
        </>
      )}
      <AssistantChosenPicker open={picking} onClose={() => setPicking(false)} chosenIds={new Set(people.map((p) => p.user_id))} full={full} saving={saving} onPick={add} words={BLOCK_WORDS} />
    </div>
  );
}
