// One safety list (#677): inside the tab "ליקויים" of the safety page, above the safety area's own defects — the regular defects of the project that
// are marked "בטיחות" and still open. The group opens with its first three; "הצג את כל" opens the rest. Until now a defect that was marked so in the defects page did not show in the safety page at all.
// Nothing is copied and nothing is edited here: a tap opens the defect's own page, and "back" returns to this tab. The safety score is not touched.
// The page reads them once, when it opens (useSafetyFlagged), so that the number on the tab is right before the tab is opened; this component only shows them.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Badge } from '../ui/badge';
import DefectNumber from '../DefectNumber';
import { taskService } from '../../services/api';
import { tCategory } from '../../i18n';
import { FIRST_SHOWN, PRIORITY_COLOR, PRIORITY_HE, STATUS_HE, backToSafety, dayOf, flaggedLine, flaggedParams, shownOf, tidyFlagged } from '../../utils/safetyFlagged';

const NONE = { items: [], total: 0 };

export function useSafetyFlagged(projectId) {
  const [flagged, setFlagged] = useState(NONE);
  useEffect(() => {
    if (!projectId) return undefined;
    let alive = true;
    taskService.list(flaggedParams(projectId))
      .then((data) => { if (alive) setFlagged(tidyFlagged(data)); })
      .catch(() => { if (alive) setFlagged(NONE); });   // the safety page works without them
    return () => { alive = false; };
  }, [projectId]);
  return flagged;
}

export default function SafetyFlaggedDefects({ projectId, flagged }) {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const items = flagged && Array.isArray(flagged.items) ? flagged.items : [];
  if (items.length === 0) return null;
  const total = flagged.total > items.length ? flagged.total : items.length;
  return (
    <section aria-label="ליקויים רגילים שסומנו בטיחות" className="border-b border-slate-200">
      <div className="px-4 py-2 border-b border-slate-100 bg-slate-50">
        <p className="text-sm font-medium text-slate-800">ליקויים רגילים שסומנו "בטיחות" · {flaggedLine(total)}</p>
        <p className="text-xs text-slate-500 mt-0.5">נפתחו בדף הליקויים. לחיצה פותחת את הליקוי.</p>
      </div>
      <ul className="divide-y divide-slate-100">
        {shownOf(items, all).map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => navigate(`/tasks/${t.id}`, { state: { returnTo: backToSafety(projectId) } })}
              className="w-full px-4 py-3 flex items-start gap-3 text-right hover:bg-slate-50"
            >
              <Badge className={PRIORITY_COLOR[t.priority] || 'bg-slate-100 text-slate-700'}>
                {PRIORITY_HE[t.priority] || '—'}
              </Badge>
              <span className="flex-1 min-w-0">
                <span className="block font-medium text-slate-900 truncate">{t.title}</span>
                <span className="flex items-center gap-2 mt-1 flex-wrap">
                  <Badge className="bg-slate-100 text-slate-700 font-normal">
                    {STATUS_HE[t.status] || t.status}
                  </Badge>
                  <DefectNumber task={t} />
                  {t.category && <span className="text-xs text-slate-500 truncate">{tCategory(t.category)}</span>}
                  {dayOf(t.created_at) && <time className="text-xs text-slate-400">{dayOf(t.created_at)}</time>}
                </span>
              </span>
              <ChevronLeft className="w-4 h-4 mt-1 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {items.length > FIRST_SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="w-full min-h-[44px] border-t border-slate-100 text-sm font-medium text-blue-600 hover:bg-slate-50">
          {all ? 'הצג פחות' : `הצג את כל ${items.length}`}
        </button>
      )}
      {all && total > items.length && <p className="px-4 py-2 text-xs text-slate-400">מוצגים {items.length} מתוך {total}.</p>}
    </section>
  );
}
