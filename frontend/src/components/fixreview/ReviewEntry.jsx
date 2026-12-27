import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { t } from '../../i18n';
import { reviewAddress } from '../../utils/fixReview';

// The top of the defect page, for a manager, while a fix waits for his approval: what happened, and one button to the screen "בדיקת תיקון".
// `show` is the page's own rule for its decision block (a manager of the project, and the defect waits for approval).
const ReviewEntry = ({ task, show }) => {
  const navigate = useNavigate();
  if (!show || !task || !task.id) return null;
  return (
    <section className="flex items-center gap-3 rounded-2xl border border-line-2 bg-action-soft p-3" role="status" data-review-entry>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-action" aria-hidden="true"><ClipboardCheck className="h-6 w-6" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-bold leading-snug text-ink">{t('fixReview', 'entry_title')}</p>
        <p className="text-body-sm text-ink-2">{t('fixReview', 'entry_text')}</p>
      </div>
      <button type="button" onClick={() => navigate(reviewAddress(task.id), { state: { from: 'defect' } })}
        className="flex h-12 shrink-0 items-center justify-center rounded-xl bg-action px-4 text-body font-bold text-white active:bg-action-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2">
        {t('fixReview', 'entry_go')}
      </button>
    </section>
  );
};

export default ReviewEntry;
