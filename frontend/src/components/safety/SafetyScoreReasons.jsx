// What lowers the safety score (#678b): under the score, a row for each of its four parts — the points it took out of the most it can
// take, the same bar as before, and one line that says what those points are made of. Zahi, 26.12: "חשוב שיובן למשתמש מה מוריד לו את באחוזי בטיחות".
// A tap on a row opens the tab of the safety page that holds its list. The numbers and the words come from utils/safetyScoreReasons.js;
// nothing is asked of the server here — the page already holds the score.
import React from 'react';
import { pointsLine, reasons, share } from '../../utils/safetyScoreReasons';

export default function SafetyScoreReasons({ breakdown, onOpen }) {
  return (
    <div className="flex-1 w-full">
      <p className="text-sm font-medium text-slate-800">מה מוריד את הציון</p>
      <p className="text-xs text-slate-500 mt-0.5">הציון הוא 100 פחות הנקודות שירדו. לחיצה על שורה פותחת את הרשימה שלה.</p>
      <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4">
        {reasons(breakdown).map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => onOpen(r.tab)} className="w-full py-2 text-right hover:bg-slate-50">
              <span className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-800">{r.label}</span>
                <span className="text-xs text-slate-600 shrink-0">{pointsLine(r.points, r.max)}</span>
              </span>
              <span className="block h-2 bg-slate-200 rounded-full overflow-hidden mt-1">
                <span className={`block h-full ${r.color} transition-all duration-500`} style={{ width: `${share(r.points, r.max)}%` }} />
              </span>
              <span className="block text-xs text-slate-500 mt-1">{r.why}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
