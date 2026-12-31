// The card of a mark in execution control, inside Viola's answer (reply.kind 'mark'; utils/assistantQcMark.js): what she is about to mark — the items by
// name, and "תקין" or "לא תקין" with its reason — and the items she leaves for the screen. Nothing is written while the card is on the screen:
// the button writes the marks (services/assistantQcMarkService.js) and then the stage screen opens; "ביטול" goes back to the sentence.
import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, ShieldCheck, X } from 'lucide-react';
import { LABEL, MARK_TEXT, MAX_SHOWN, doneNote } from '../../utils/assistantQcMark';
import { markItems } from '../../services/assistantQcMarkService';

const MAKE = 'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-base font-semibold text-white hover:bg-amber-600 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';
const CANCEL = 'min-h-[44px] w-full rounded-xl px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const AssistantQcMark = ({ reply, onDone, onCancel }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const pass = reply.status === 'pass';
  const shown = reply.will.slice(0, MAX_SHOWN), more = reply.will.length - shown.length;

  const press = async () => {
    if (busy) return;
    setBusy(true); setError('');
    const result = await markItems(reply.runId, reply.will.map((i) => i.id), reply.status, reply.note);
    if (!live.current) return;
    if (!result.done) { setBusy(false); setError(MARK_TEXT.failed); return; }
    onDone({ kind: 'go', url: reply.url, where: reply.where, note: doneNote(result.done, reply.status, result.failed) });
  };

  return (
    <div className="mt-3" data-qc-mark={reply.status}>
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {shown.map((item) => (
          <li key={item.id} className="flex min-h-[44px] items-center gap-2 px-3 py-2">
            {pass ? <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <X className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />}
            <span className="min-w-0 flex-1 text-sm font-medium text-slate-900">{item.title}</span>
            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${pass ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{LABEL[reply.status]}</span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-1 text-xs text-slate-600">{MARK_TEXT.more(more)}</p>}
      {!pass && reply.note && <p className="mt-2 text-sm leading-snug text-slate-800"><span className="font-semibold">{MARK_TEXT.why}</span> {reply.note}</p>}
      {reply.wont.length > 0 && <p className="mt-2 text-xs leading-relaxed text-slate-600">{MARK_TEXT.wont} {reply.wont.map((i) => i.title).join(', ')}.</p>}
      {reply.why && <p className="mt-2 text-xs leading-relaxed text-slate-600">{reply.why}.</p>}
      <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        {MARK_TEXT.nothing}
      </p>
      {error && <p className="mt-2 text-xs text-red-600" role="alert">{error}</p>}
      <button type="button" onClick={press} disabled={busy} className={`mt-3 ${MAKE}`}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {`סמן "${LABEL[reply.status]}"`}
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className={`mt-1 ${CANCEL}`}>{MARK_TEXT.cancel}</button>
    </div>
  );
};

export default AssistantQcMark;
