// The managers the super admin chose for the assistant, inside the admin card "הגדרות פלטפורמה", between her two switches: they are the "נבחרים" of both.
// A manager is added by his phone number — the server finds the user — and taken off with the X, after one question, because his consent goes with him.
// Next to each: whether he already agreed to what is sent to the AI model. The row loads and saves by itself (services/assistantChosenService.js).
import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { assistantChosenService } from '../../services/assistantChosenService';
import { getRoleLabel } from '../../utils/roleLabels';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog';

// a message of the server is shown only when it is written for people (in Hebrew); otherwise a plain sentence
const said = (err, otherwise) => { const detail = err.response?.data?.detail; return typeof detail === 'string' && /[\u0590-\u05FF]/.test(detail) ? detail : otherwise; };
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()}.${d.getMonth() + 1}`; };
const nameOf = (p) => (p.exists === false ? 'משתמש שנמחק' : p.name || p.phone || 'משתמש');
const about = (p) => [p.role ? getRoleLabel(p.role) : '', p.project ? (p.more_projects > 0 ? `${p.project} ועוד ${p.more_projects}` : p.project) : ''].filter(Boolean).join(' · ');

export default function AssistantChosenRow() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [phone, setPhone] = useState('');
  const [leaving, setLeaving] = useState(null);   // the person whose X was pressed, while the question is open

  useEffect(() => {
    let alive = true;
    assistantChosenService.list()
      .then((next) => { if (alive) setData(next); })
      .catch(() => { if (alive) setError('שגיאה בטעינת רשימת המנהלים'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const people = Array.isArray(data?.people) ? data.people : [];
  const max = Number.isInteger(data?.max) ? data.max : 10;
  const full = people.length >= max;

  const add = async () => {
    const value = phone.trim();
    if (!value || saving || full) return;
    setSaving(true);
    try {
      const next = await assistantChosenService.add(value);
      setData(next);
      setPhone('');
      toast.success(next.added ? 'נוסף לרשימה' : 'כבר ברשימה');
    } catch (err) {
      toast.error(said(err, 'לא נוסף. נסה שוב.'));
    } finally { setSaving(false); }
  };

  const remove = async (person) => {
    setSaving(true);
    try {
      setData(await assistantChosenService.remove(person.user_id));
      toast.success('הוסר מהרשימה');
    } catch (err) {
      toast.error(said(err, 'לא הוסר. נסה שוב.'));
    } finally { setSaving(false); }
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <div className="text-sm font-medium text-slate-800">המנהלים שבחרתי</div>
      {loading ? <Loader2 className="w-5 h-5 mt-2 animate-spin text-slate-500" aria-label="טוען את רשימת המנהלים" /> : error ? (
        <div className="text-xs text-red-600 mt-1" role="alert">{error}</div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mt-0.5">{people.length} מתוך {max} · אלה ה"נבחרים" של שני המתגים</div>
          {people.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {people.map((p) => (
                <li key={p.user_id} className="flex min-h-[60px] items-center gap-2 py-1.5 pl-1 pr-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900">{nameOf(p)}</div>
                    {about(p) && <div className="mt-px text-xs text-slate-500">{about(p)}</div>}
                  </div>
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${p.consent ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                    {p.consent ? `הסכים ב-${day(p.consent_at)}` : 'עוד לא הסכים'}
                  </span>
                  <button
                    type="button"
                    aria-label={`הסרה מהרשימה: ${nameOf(p)}`}
                    disabled={saving}
                    onClick={() => setLeaving(p)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <X className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={saving || full}
              aria-label="מספר הטלפון של המנהל"
              placeholder="מספר הטלפון של המנהל"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-right text-base text-slate-800 placeholder:text-sm placeholder:text-slate-400 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={saving || full || !phone.trim()}
              className="min-h-[44px] shrink-0 rounded-lg border border-slate-300 bg-white px-[18px] text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              הוספה
            </button>
          </form>
          {full && <div className="text-xs text-slate-400 mt-2">הרשימה מלאה. כדי להוסיף צריך קודם להסיר מישהו.</div>}
        </>
      )}
      <AlertDialog open={!!leaving} onOpenChange={(open) => { if (!open) setLeaving(null); }}>
        <AlertDialogContent dir="rtl" className="w-[calc(100%-2rem)] rounded-xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>להסיר את {leaving ? nameOf(leaving) : ''} מהרשימה?</AlertDialogTitle>
            <AlertDialogDescription>
              הוא לא יהיה עוד אחד מה"נבחרים", וההסכמה שלו נמחקת. אפשר להוסיף אותו שוב בכל רגע.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2 sm:space-x-0">
            <AlertDialogCancel className="min-h-[44px] mt-0">ביטול</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-amber-500 text-white hover:bg-amber-600" onClick={() => { const person = leaving; setLeaving(null); if (person) remove(person); }}>
              הסרה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
