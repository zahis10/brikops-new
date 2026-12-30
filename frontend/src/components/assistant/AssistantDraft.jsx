import React, { useState } from 'react';
import { Pencil, ShieldCheck } from 'lucide-react';
import { DRAFT_TEXT, MAX_TITLE, choicesOf } from '../../utils/assistantDraft';
import { usedNote } from '../../utils/assistantUsedReading';

// "זה מה שהבנתי" (#655): what Viola read in a sentence that asks for a new defect — a row for each field of the form — inside her answer box.
// A row she got wrong, or that the sentence did not say, is fixed by itself: a press on the row opens what it can be — the app's own categories and
// priorities, the companies and the buildings of this project, or the text — and the choice changes that row only (onFix: assistantDraft.amend).
// The rows are text only: words the person typed and names of his own project. Nothing is kept or sent while this is on the screen; "הכן את הליקוי" opens
// the regular new-defect form of that apartment with these fields in it, and "ביטול" goes back to the sentence.
// One main button here: while her draft is shown, the window's own "המשך" is not (AssistantSheet).
// #673: the row "קבלן" — the contractor the defect will be assigned to. It is pressed only when the company has several registered contractors to choose
// from; otherwise it is a line of text: the only contractor of the company, or her note that nobody is registered and no message will be sent.
// Her memory, stage 2: when a line of her notebook told the building (reply.leaned — assistantOwnPlace.js), that line stands under the place, in small
// letters: 'לפי מה שרשמתי: "…"'. It is her own text and the user's own words; a press on the row fixes the place as always.
const MAKE = 'min-h-[48px] w-full rounded-xl bg-amber-500 px-5 text-base font-semibold text-white hover:bg-amber-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';
const CANCEL = 'min-h-[44px] w-full rounded-xl px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
const CHIP = 'min-h-[44px] rounded-xl border px-3.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
const OFF = 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100', ON = 'border-amber-500 bg-amber-50 text-slate-900';
const FIELD = 'block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200';

const AssistantDraft = ({ reply, structure, onMake, onCancel, onFix }) => {
  const [open, setOpen] = useState(null);       // the row that is being fixed
  const [typed, setTyped] = useState('');       // the text of the row "מה", or the number of the apartment, while it is typed
  const [building, setBuilding] = useState(null);
  const [error, setError] = useState(null);
  const fields = reply.fields || {};
  const choices = choicesOf(reply, structure);
  const press = (row) => {
    setError(null);
    if (open === row.key) { setOpen(null); return; }
    setOpen(row.key); setBuilding(fields.buildingId); setTyped(row.key === 'title' ? row.value || '' : '');
  };
  const fix = (change) => { const next = onFix(change); if (next && next.error) { setError(next.error); return; } setError(null); setOpen(null); };
  const chips = (list, current, pick) => (
    <div className="flex flex-wrap gap-2">
      {list.map((option) => <button key={String(option.id)} type="button" aria-pressed={option.id === current} onClick={() => pick(option.id)} className={`${CHIP} ${option.id === current ? ON : OFF}`}>{option.label}</button>)}
    </div>
  );

  return (
    <div className="mt-3" data-assistant-draft>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {reply.rows.map((row) => (
          <div key={row.key}>
            {row.key === 'safety' || row.fixed ? (
              <div className="flex min-h-[44px] items-center gap-3 px-3 py-2" data-assistant-row={row.key}>
                <span className="w-14 shrink-0 text-xs text-slate-500">{row.label}</span>
                <span className={`min-w-0 flex-1 break-words text-sm ${row.quiet ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{row.value}</span>
              </div>
            ) : (
              <button type="button" onClick={() => press(row)} aria-expanded={open === row.key} data-assistant-row={row.key} className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-right hover:bg-slate-50 ring-inset focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                <span className="w-14 shrink-0 text-xs text-slate-500">{row.label}</span>
                <span className={`min-w-0 flex-1 break-words text-sm ${!row.value ? 'text-slate-500' : row.quiet ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                  {row.value || DRAFT_TEXT.empty}
                  {row.key === 'place' && reply.leaned && <span data-assistant-leaned className="mt-0.5 block text-xs font-normal text-slate-500">{usedNote(reply.leaned)}</span>}
                </span>
                <Pencil className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            )}
            {open === row.key && (
              <div className="space-y-2 border-t border-slate-100 bg-slate-50 px-3 py-3">
                {row.key === 'category' && chips(choices.category, fields.category, (id) => fix({ category: id }))}
                {row.key === 'priority' && chips(choices.priority, fields.priority, (id) => fix({ priority: id }))}
                {row.key === 'company' && chips(choices.company, fields.companyId, (id) => fix({ companyId: id }))}
                {row.key === 'person' && chips(choices.person, fields.assigneeId || null, (id) => fix({ assigneeId: id }))}
                {row.key === 'title' && (
                  <div className="flex gap-2">
                    <input type="text" value={typed} maxLength={MAX_TITLE} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fix({ title: typed }); } }} aria-label={row.label} className={FIELD} />
                    <button type="button" onClick={() => fix({ title: typed })} className={`${CHIP} ${OFF} shrink-0`}>{DRAFT_TEXT.ok}</button>
                  </div>
                )}
                {row.key === 'place' && (
                  <>
                    {chips(choices.building, building, (id) => { setBuilding(id); setError(null); })}
                    <div className="flex gap-2">
                      <input type="text" inputMode="numeric" value={typed} maxLength={12} placeholder={DRAFT_TEXT.unit} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fix({ buildingId: building, unitNo: typed }); } }} aria-label={DRAFT_TEXT.unit} className={FIELD} />
                      <button type="button" onClick={() => fix({ buildingId: building, unitNo: typed })} className={`${CHIP} ${OFF} shrink-0`}>{DRAFT_TEXT.ok}</button>
                    </div>
                  </>
                )}
                {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        {DRAFT_TEXT.note}
      </p>
      <button type="button" onClick={onMake} className={`mt-3 ${MAKE}`}>{DRAFT_TEXT.make}</button>
      <button type="button" onClick={onCancel} className={`mt-1 ${CANCEL}`}>{DRAFT_TEXT.cancel}</button>
    </div>
  );
};

export default AssistantDraft;
