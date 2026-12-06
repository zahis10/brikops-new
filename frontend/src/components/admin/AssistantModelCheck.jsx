// The connection test and the money of the month, inside the row of the model on the admin page (AssistantModelRow.jsx).
// "בדיקת חיבור" sends one small fixed request to the model that is chosen now: the only thing on this page that costs money, and very little.
// Under it: the calls of this month and what they cost, against the cap of the month, and the list the cap is chosen from.
// The server refuses a test when the model is off, when it has no key, when tests come too fast and when the cap is reached: here its sentence is shown.
import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { assistantModelService } from '../../services/assistantModelService';

// a sum too small for four digits is not shown as "$0.0000": it is not nothing
const money = (usd) => (usd > 0 && usd < 0.00005 ? 'פחות מ-$0.0001' : '$' + (usd > 0 && usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)));
const calls = (n) => (n === 1 ? 'קריאה אחת' : `${n} קריאות`);
const hebrew = (text) => typeof text === 'string' && /[א-ת]/.test(text);

export default function AssistantModelCheck({ config, busy, modelName, onSave, onUsage }) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  // the month is shown only when the server sent it whole (a server of before this block does not send it at all)
  const usage = config.usage && typeof config.usage.cost_usd === 'number' && Array.isArray(config.usage.caps) ? config.usage : null;
  const canTest = config.mode !== 'off' && !!config.key_configured;

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const data = await assistantModelService.test();
      if (data.usage) onUsage(data.usage);
      if (data.ok) {
        const seconds = (data.duration_ms / 1000).toFixed(1);
        setResult({ ok: true, text: `המודל ענה תוך ${seconds} שניות · ${modelName} · עלות הבדיקה ${money(data.cost_usd)}` });
      } else {
        const p = data.provider || {};
        setResult({ ok: false, text: hebrew(data.message) ? data.message : 'הבדיקה נכשלה.', detail: [p.error, p.status, p.message].filter(Boolean).join(' · ') });
      }
    } catch (err) {
      const detail = err.response?.data?.detail;
      // a message of the server is shown only when it is written for people (in Hebrew); otherwise a plain sentence
      setResult({ ok: false, text: hebrew(detail) ? detail : 'הבדיקה לא יצאה לדרך. נסה שוב.' });
    } finally { setTesting(false); }
  };

  return (
    <div className="mt-3 pt-3 border-t border-slate-100">
      <button
        type="button"
        onClick={test}
        disabled={testing || busy || !canTest}
        className={'inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white '
          + 'text-sm font-medium text-slate-800 hover:bg-slate-50 touch-manipulation disabled:opacity-60'}
      >
        {testing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {testing ? 'בודק…' : 'בדיקת חיבור'}
      </button>
      {config.mode === 'off' && !!config.key_configured && <div className="text-xs text-slate-500 mt-1">כדי לבדוק חיבור צריך להדליק "רק אני".</div>}
      {result && (
        <div role="status" className={`mt-2 flex items-start gap-1.5 text-xs ${result.ok ? 'text-slate-600' : 'text-amber-700'}`}>
          {result.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span>
            {result.text}
            {result.detail && <span dir="ltr" className="block text-slate-500 break-words">{result.detail}</span>}
          </span>
        </div>
      )}
      {usage && (
        <>
          <div className="text-xs text-slate-600 mt-3">החודש: {calls(usage.calls)} · {money(usage.cost_usd)} מתוך ${usage.cap_usd}</div>
          {usage.cost_usd >= usage.cap_usd && (
            <div className="text-xs text-amber-700 mt-1">הגעת לתקרה החודשית. השרת לא פונה למודל עד שהחודש יתחלף או שהתקרה תעלה.</div>
          )}
          <label htmlFor="assistant-model-cap" className="block text-xs text-slate-500 mt-3">תקרה חודשית</label>
          <select
            id="assistant-model-cap"
            value={usage.cap_usd}
            disabled={busy || testing}
            onChange={(e) => onSave({ cap_usd: Number(e.target.value) }, 'התקרה עודכנה')}
            className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:opacity-60"
          >
            {usage.caps.map((cap) => <option key={cap} value={cap}>{`$${cap} לחודש`}</option>)}
          </select>
        </>
      )}
    </div>
  );
}
