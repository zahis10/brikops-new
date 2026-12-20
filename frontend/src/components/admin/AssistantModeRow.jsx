// The assistant's switch inside the admin card "הגדרות פלטפורמה": who sees the assistant (Viola) — nobody, only the super admins, the super admins and
// the managers they chose (the row under this one, AssistantChosenRow.jsx), or everybody.
// Turning it off is immediate; opening it to everybody asks once first. The row loads and saves by itself (services/assistantModeService.js).
import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { assistantModeService } from '../../services/assistantModeService';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog';

const OPTIONS = [
  { mode: 'off', label: 'כבוי', status: 'כבוי — ויולה לא מופיעה לאף אחד', saved: 'העוזרת כבויה לכולם' },
  { mode: 'admin', label: 'רק אני', status: 'רק אני — ויולה מופיעה רק למנהלי המערכת', saved: 'העוזרת מופיעה רק למנהלי המערכת' },
  { mode: 'chosen', label: 'נבחרים', status: 'נבחרים — ויולה מופיעה לך ולמנהלים שבחרת', saved: 'העוזרת מופיעה לך ולמנהלים שבחרת' },
  { mode: 'all', label: 'כולם', status: 'כולם — ויולה מופיעה לכל המשתמשים', saved: 'העוזרת מופיעה לכל המשתמשים' },
];

export default function AssistantModeRow() {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);

  useEffect(() => {
    let alive = true;
    assistantModeService.get()
      .then((data) => { if (alive) setConfig(data); })
      .catch(() => { if (alive) setError('שגיאה בטעינת המתג של העוזרת'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const current = OPTIONS.find((o) => o.mode === config?.mode) || OPTIONS[0];

  const save = async (option) => {
    setSaving(true);
    try {
      const data = await assistantModeService.set(option.mode);
      setConfig(data);
      toast.success(option.saved);
    } catch (err) {
      const detail = err.response?.data?.detail;
      // a message of the server is shown only when it is written for people (in Hebrew, e.g. "too many requests"); otherwise a plain sentence
      toast.error(typeof detail === 'string' && /[\u0590-\u05FF]/.test(detail) ? detail : 'השינוי לא נשמר. נסה שוב.');
    } finally { setSaving(false); }
  };

  const choose = (option) => {
    if (saving || option.mode === current.mode) return;
    if (option.mode === 'all') { setConfirmAll(true); return; }
    save(option);
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <div className="text-sm font-medium text-slate-800">העוזרת האישית (ויולה)</div>
      {loading ? <Loader2 className="w-5 h-5 mt-2 animate-spin text-slate-500" aria-label="טוען את המתג של העוזרת" /> : error ? (
        <div className="text-xs text-red-600 mt-1" role="alert">{error}</div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mt-0.5">{current.status}</div>
          <div role="radiogroup" aria-label="מי רואה את העוזרת" className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
            {OPTIONS.map((option) => {
              const on = option.mode === current.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={saving}
                  onClick={() => choose(option)}
                  className={`min-h-[44px] rounded-lg text-sm transition-colors touch-manipulation disabled:opacity-60 ${
                    on ? 'bg-white text-slate-900 font-bold shadow-sm' : 'text-slate-600 font-medium hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {config?.updated_at && <div className="text-xs text-slate-400 mt-2">עודכן {new Date(config.updated_at).toLocaleString('he-IL')}</div>}
        </>
      )}
      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent dir="rtl" className="w-[calc(100%-2rem)] rounded-xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>להציג את העוזרת לכל המשתמשים?</AlertDialogTitle>
            <AlertDialogDescription>
              כל מי שמשתמש באפליקציה יראה את הכפתור של ויולה. אפשר לכבות אותה בכל רגע.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2 sm:space-x-0">
            <AlertDialogCancel className="min-h-[44px] mt-0">ביטול</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-amber-500 text-white hover:bg-amber-600" onClick={() => save(OPTIONS.find((o) => o.mode === 'all'))}>
              כן, לכולם
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
