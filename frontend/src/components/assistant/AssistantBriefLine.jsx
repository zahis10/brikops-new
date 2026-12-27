import React from 'react';
import { ChevronDown } from 'lucide-react';
import { lineOf } from '../../utils/assistantBrief';

// Her opening brief, folded into one line under her field (#684): "3 דברים מחכים לך · הצג". A tap opens the list in her answer box — the same answer
// she gives to "מה מחכה לי?" (#683). Zahi, 27.12, of her window as it opened, with the list above the field: "יש המון מידע והמון פרטים שאתה כבר שוכח
// בכלל מה אתה רוצה ואיפה ללחוץ על הצט בוקס כדי לדבר איתה". So her field comes first, and what waits is one line, in the colour of her answers and not
// of her field. With no lines nothing is drawn. One button of 48 px; only classes the app's CSS already has.
const AssistantBriefLine = ({ brief, onOpen }) => {
  const said = lineOf(brief && brief.rows);
  if (!said) return null;
  return (
    <button type="button" data-assistant-brief-line onClick={onOpen} className="flex min-h-[48px] w-full items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 text-right hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
      <span className="min-w-0 flex-1 text-sm font-bold text-slate-900">{said}</span>
      <span className="shrink-0 text-sm font-medium text-slate-700">הצג</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
    </button>
  );
};

export default AssistantBriefLine;
