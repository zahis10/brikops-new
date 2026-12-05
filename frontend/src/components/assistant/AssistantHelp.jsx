import React from 'react';

// What Viola can do today, inside her answer box (#640): a short list, and next to each thing one sentence to try.
// Pressing a sentence puts it in her field — as the examples under the field do — and the manager sends it.
const TRY = 'mt-1.5 min-h-[44px] rounded-full border border-amber-300 bg-white px-3.5 text-sm text-slate-800 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

const AssistantHelp = ({ items, note, onTry }) => (
  <div className="mt-3" data-assistant-help>
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.text} className="flex gap-2">
          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug text-slate-800">{item.text}</p>
            {item.example && <button type="button" onClick={() => onTry(item.example)} className={TRY}>{item.example}</button>}
          </div>
        </li>
      ))}
    </ul>
    {note && <p className="mt-3 border-t border-amber-200 pt-2.5 text-xs leading-snug text-slate-600">{note}</p>}
  </div>
);

export default AssistantHelp;
