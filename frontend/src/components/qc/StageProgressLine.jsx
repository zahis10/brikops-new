import React from 'react';
import { Eye, Filter } from 'lucide-react';

// The one progress line of a stage of execution control. It stands right under the header of the stage screen (pages/StageDetailPage.js)
// and stays there while the items scroll: how many items are marked, a thin bar, what the state means — and, while something is still
// missing, one button that leaves only what is missing on the screen.
// It only shows what the page already knows. The page counts, filters, saves and sends exactly as before: nothing is decided here.
const StageProgressLine = ({ done, total, pct, failed, pending, barClass, tools, onlyMissing, onToggle }) => {
  const complete = total > 0 && pct === 100 && pending === 0;
  const hint = complete
    ? (failed > 0 ? `${failed} לא תקין — תקן לפני שליחה` : 'ניתן לשלוח לאישור')
    : (failed > 0 ? `${failed} לא תקין` : '');
  return (
    <div className="bg-white text-slate-700 border-b border-slate-200" data-stage-progress>
      <div className="max-w-2xl mx-auto px-4 pt-1 pb-2">
        <div className="flex items-center justify-between gap-3 min-h-[44px]">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-800">{done} מתוך {total} סומנו</div>
            {hint && <div className={`text-xs mt-0.5 ${failed > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{hint}</div>}
          </div>
          {tools && (
            <button type="button" onClick={onToggle} aria-pressed={!!onlyMissing}
              className={`shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-sm font-medium border transition-colors ${
                onlyMissing ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-300 active:bg-slate-100'
              }`}>
              {onlyMissing ? <Eye className="w-4 h-4" aria-hidden="true" /> : <Filter className="w-4 h-4" aria-hidden="true" />}
              {onlyMissing ? 'הצג הכל' : 'רק מה שחסר'}
            </button>
          )}
        </div>
        <div className="w-full bg-slate-100 rounded-full h-1.5 mt-1" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-1.5 rounded-full transition-all ${barClass || 'bg-slate-400'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
};

export default StageProgressLine;
