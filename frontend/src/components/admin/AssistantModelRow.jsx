// The AI model behind the assistant, inside the admin card "הגדרות פלטפורמה": its own switch (off / only the super admins / the super admins and the
// managers they chose / everybody who sees Viola — each of them after he agreed, AssistantConsent.jsx), which model is used,
// and whether the server has a key for it. Viola's own switch is the row above this one; with the model off she works with her fixed rules alone.
// "כולם" (#676b) is turned on after one question, because it opens a model that costs money to many people at once; while it is on, the row
// "מי שחסמתי" comes under this one (AssistantBlockedRow.jsx). What bounds the cost: the cap of the month, below. Without a key on the server the model cannot be turned on.
// Under the line about the key: the connection test, the calls of the month and the cap (AssistantModelCheck.jsx).
// The row loads and saves by itself (services/assistantModelService.js).
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { assistantModelService } from '../../services/assistantModelService';
import AssistantBlockedRow from './AssistantBlockedRow';
import AssistantModelCheck from './AssistantModelCheck';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog';

const MODES = [
  { mode: 'off', label: 'כבוי', status: 'כבוי — ויולה עובדת רק עם הכללים הקבועים שלה', saved: 'המודל כבוי' },
  { mode: 'admin', label: 'רק אני', status: 'רק אני — המודל פועל רק אצל מנהלי המערכת', saved: 'המודל פועל רק אצל מנהלי המערכת' },
  { mode: 'chosen', label: 'נבחרים', status: 'נבחרים — המודל עונה לך ולמנהלים שבחרת, אחרי שהסכימו', saved: 'המודל עונה לך ולמנהלים שבחרת, אחרי שהסכימו' },
  { mode: 'all', label: 'כולם', status: 'כולם — המודל עונה לכל מי שרואה את ויולה, אחרי שהסכים. חוץ ממי שחסמת', saved: 'המודל עונה לכל מי שרואה את ויולה, אחרי שהסכים' },
];
const NAMES = {
  'claude-haiku-5-5': 'Haiku 5.5 — הכי מהיר וזול',
  'claude-sonnet-5-5': 'Sonnet 5.5 — מאוזן',
  'claude-sonnet-5-6': 'Sonnet 5.6 — מאוזן, חדש יותר',
  'claude-opus-5-5': 'Opus 5.5 — חזק יותר, יקר יותר',
  'claude-opus-5-6': 'Opus 5.6 — חזק ויקר יותר, חדש יותר',
  'claude-fable-5-2': 'Fable 5.2 — הכי חזק, הכי יקר',
};

export default function AssistantModelRow() {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);

  useEffect(() => {
    let alive = true;
    assistantModelService.get()
      .then((data) => { if (alive) setConfig(data); })
      .catch(() => { if (alive) setError('שגיאה בטעינת ההגדרות של המודל'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const current = MODES.find((o) => o.mode === config?.mode) || MODES[0];
  const hasKey = !!config?.key_configured;
  const models = Array.isArray(config?.models) ? config.models : [];
  const cap = Number.isInteger(config?.usage?.cap_usd) ? config.usage.cap_usd : null;

  const save = async (change, saved) => {
    setSaving(true);
    try {
      const data = await assistantModelService.set(change);
      setConfig(data);
      toast.success(saved);
    } catch (err) {
      const detail = err.response?.data?.detail;
      // a message of the server is shown only when it is written for people (in Hebrew); otherwise a plain sentence
      toast.error(typeof detail === 'string' && /[\u0590-\u05FF]/.test(detail) ? detail : 'השינוי לא נשמר. נסה שוב.');
    } finally { setSaving(false); }
  };

  const choose = (option) => {
    if (saving || option.mode === current.mode) return;
    if (option.mode === 'all') { setConfirmAll(true); return; }
    save({ mode: option.mode }, option.saved);
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <div className="text-sm font-medium text-slate-800">המודל של ויולה (AI)</div>
      {loading ? <Loader2 className="w-5 h-5 mt-2 animate-spin text-slate-500" aria-label="טוען את ההגדרות של המודל" /> : error ? (
        <div className="text-xs text-red-600 mt-1" role="alert">{error}</div>
      ) : (
        <>
          <div className="text-xs text-slate-500 mt-0.5">{current.status}</div>
          <div role="radiogroup" aria-label="מי משתמש במודל" className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
            {MODES.map((option) => {
              const on = option.mode === current.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={saving || (option.mode !== 'off' && !hasKey)}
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
          <label htmlFor="assistant-model" className="block text-xs text-slate-500 mt-3">איזה מודל</label>
          <select
            id="assistant-model"
            value={config?.model || ''}
            disabled={saving}
            onChange={(e) => save({ model: e.target.value }, 'המודל הוחלף')}
            className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:opacity-60"
          >
            {models.map((id) => <option key={id} value={id}>{(NAMES[id] || id) + (id === config?.default_model ? ' (ברירת המחדל)' : '')}</option>)}
          </select>
          <div className={`mt-3 flex items-start gap-1.5 text-xs ${hasKey ? 'text-slate-600' : 'text-amber-700'}`}>
            {hasKey ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />}
            <span>{hasKey ? 'מפתח בשרת: מוגדר' : 'מפתח בשרת: חסר. בלי מפתח אי אפשר להפעיל את המודל.'}</span>
          </div>
          <AssistantModelCheck
            key={`${config.mode}|${config.model}`}
            config={config}
            busy={saving}
            modelName={(NAMES[config.model] || config.model).split(' — ')[0]}
            onSave={save}
            onUsage={(usage) => setConfig((c) => ({ ...c, usage }))}
          />
          {config?.updated_at && <div className="text-xs text-slate-400 mt-2">עודכן {new Date(config.updated_at).toLocaleString('he-IL')}</div>}
          {current.mode === 'all' && <AssistantBlockedRow />}
        </>
      )}
      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent dir="rtl" className="w-[calc(100%-2rem)] rounded-xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>לפתוח את ה-AI לכל מי שרואה את ויולה?</AlertDialogTitle>
            <AlertDialogDescription>
              המודל יענה לכל משתמש שרואה את ויולה, אחרי שיאשר פעם אחת. {cap ? `התקרה החודשית נשארת בתוקף: $${cap} לחודש. ` : ''}אפשר לחסום משתמשים ברשימה שתופיע מתחת, ולחזור ל"נבחרים" בכל רגע.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2 sm:space-x-0">
            <AlertDialogCancel className="min-h-[44px] mt-0">ביטול</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-amber-500 text-white hover:bg-amber-600" onClick={() => { const all = MODES.find((o) => o.mode === 'all'); save({ mode: all.mode }, all.saved); }}>
              כן, לכולם
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
