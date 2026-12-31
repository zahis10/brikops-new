import React, { useEffect, useRef, useState } from 'react';
import { PAGES } from '../../utils/assistantAsk';
import { TEXT as FIX } from '../../utils/assistantFix';
import VIOLA from './violaPicture';
import AssistantHelp from './AssistantHelp';
import AssistantDraft from './AssistantDraft';
import AssistantBrief from './AssistantBrief';
import AssistantMemory from './AssistantMemory';
import AssistantQcMark from './AssistantQcMark';

// What Viola says back inside her window — always in the same clear box, with her face, so that it is not missed.
// When she could not place a word she asks: first whether she guessed right ("לפתוח את …?"), and if not, or when she has no guess —
// what was meant: a page, or a building. The button that is pressed is the answer; the window teaches it to her (AssistantSheet).
// There is always a way out of her question: "אף אחד מאלה" — she learns nothing, and says what she can do meanwhile.
// Her question about a sentence she was corrected on (reply.fixing — assistantFix.js) is the same question, and the page that is pointed at she remembers for
// that sentence; right after "לא נכון" (reply.wrong) it opens with "סליחה, טעיתי.".
// Asked what waits for the user (#683, reply.kind 'brief') she answers with the lines of her brief, in this same box: a tap on a line opens its page.
// Her notebook of the user (reply.kind 'memory') is in this same box too: what she was asked to remember, each line with the button that deletes it.
const CHIP = 'min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';
const YES = 'min-h-[44px] rounded-xl bg-amber-500 px-5 text-sm font-semibold text-white hover:bg-amber-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2';
const NONE = 'min-h-[44px] rounded-xl border border-dashed border-slate-400 px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const AssistantReply = ({ reply, onGo, onAnswer, onTry, onBack, onShow, onFix, onForget, structure }) => {
  const box = useRef(null);
  const [refused, setRefused] = useState(null);   // the question whose guess was answered "no, something else"
  const other = refused === reply;
  // a new answer, or a list that just opened, must be seen whole
  useEffect(() => { if (box.current && box.current.scrollIntoView) box.current.scrollIntoView({ block: 'nearest' }); }, [reply, other]);

  const ask = reply.kind === 'ask';
  const guessing = ask && !!reply.guess && !other;
  const kinds = ask ? reply.kinds : [];
  const both = kinds.length > 1;
  const head = !ask ? reply.head || null : reply.wrong ? FIX.sorry : reply.said ? `לא הכרתי את "${reply.said}".` : reply.guess ? 'לא בטוחה שהבנתי.' : 'לא הבנתי לאן.';
  const body = !ask ? reply.text
    : guessing ? `לפתוח את ${reply.guess.where}?`
      : !reply.said && !reply.fixing ? (kinds[0] === 'building' ? 'איזה בניין?' : 'לאיזה דף לקחת אותך?')
        : `${both ? 'לאן התכוונת?' : kinds[0] === 'building' ? 'לאיזה בניין התכוונת?' : 'לאיזה דף התכוונת?'} בחר, ואזכור לפעם הבאה.`;

  return (
    <div ref={box} role="status" aria-live="polite" data-assistant-reply={reply.kind} className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-3">
      <div className="flex items-center gap-3">
        <img src={VIOLA} alt="" draggable={false} className="h-10 w-10 shrink-0 rounded-full border border-amber-300 bg-white object-cover object-top" />
        <div className="min-w-0 flex-1">
          {head && <p className="text-base font-bold leading-snug text-slate-900">{head}</p>}
          <p className={head ? 'text-sm leading-snug text-slate-700' : 'text-sm font-semibold leading-snug text-slate-900'}>{body}</p>
        </div>
      </div>

      {reply.kind === 'help' && <AssistantHelp items={reply.items} note={reply.note} onTry={onTry} />}
      {reply.kind === 'brief' && <div className="mt-3"><AssistantBrief brief={{ rows: reply.rows }} onGo={onGo} /></div>}
      {reply.kind === 'memory' && <AssistantMemory rows={reply.rows} ask={reply.ask} onForget={onForget} />}
      {reply.kind === 'draft' && <AssistantDraft key={reply.said} reply={reply} structure={structure} onMake={() => onGo(reply)} onCancel={() => onBack(reply.said)} onFix={onFix} />}
      {reply.kind === 'mark' && <AssistantQcMark key={reply.said} reply={reply} onDone={onGo} onCancel={() => onBack(reply.said)} />}
      {reply.kind === 'pick' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {reply.options.map((option) => <button key={option.url || option.label} type="button" onClick={() => (option.kind && onShow ? onShow(option) : onGo(option))} className={CHIP}>{option.label}</button>)}
        </div>
      )}
      {reply.kind === 'later' && reply.guess && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => onGo(reply.guess)} className={CHIP}>{`לפתוח את ${reply.guess.where}`}</button>
        </div>
      )}
      {guessing && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => onAnswer({ kind: 'guess' })} className={YES}>כן, לפתוח</button>
          <button type="button" onClick={() => setRefused(reply)} className={CHIP}>לא, משהו אחר</button>
        </div>
      )}
      {ask && !guessing && kinds.includes('page') && (
        <div className="mt-3">
          {both && <p className="mb-1.5 text-xs font-medium text-slate-600">דף:</p>}
          <div className="flex flex-wrap gap-2">
            {PAGES.map(([key, label]) => <button key={key} type="button" onClick={() => onAnswer({ kind: 'page', key })} className={CHIP}>{label}</button>)}
          </div>
        </div>
      )}
      {ask && !guessing && kinds.includes('building') && (
        <div className="mt-3">
          {both && <p className="mb-1.5 text-xs font-medium text-slate-600">בניין:</p>}
          <div className="flex flex-wrap gap-2">
            {reply.buildings.map((b) => <button key={b.id} type="button" onClick={() => onAnswer({ kind: 'building', id: b.id })} className={CHIP}>{b.label}</button>)}
          </div>
        </div>
      )}
      {ask && !guessing && (
        <div className="mt-3">
          <button type="button" onClick={() => onAnswer({ kind: 'none' })} className={NONE}>אף אחד מאלה</button>
        </div>
      )}
    </div>
  );
};

export default AssistantReply;
