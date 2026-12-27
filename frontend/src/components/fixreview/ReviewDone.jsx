import React from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { t } from '../../i18n';
import { defectNumber } from '../../utils/defectNumber';

// The decision is in: one clear moment, which defect it was, and the way on to the other fixes that wait.
// kind: 'approved' (the defect is closed) | 'returned' (it went back to the contractor, with the reason the manager wrote)
const ReviewDone = ({ kind, task, place, reason, onList, onDefect }) => {
  const approved = kind === 'approved';
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center px-4 pb-6 pt-10 text-center" role="status" data-review-done={kind}>
      <span className={`flex h-20 w-20 items-center justify-center rounded-full ${approved ? 'bg-ok-soft' : 'bg-surface-2'}`}>
        {approved ? <CheckCircle2 className="h-12 w-12 text-ok" aria-hidden="true" /> : <RotateCcw className="h-10 w-10 text-ink-2" aria-hidden="true" />}
      </span>
      <h2 className="mt-4 text-title text-ink">{t('fixReview', approved ? 'approved_title' : 'returned_title')}</h2>
      <p className="mt-1 text-body text-ink-2">{t('fixReview', approved ? 'approved_text' : 'returned_text')}</p>

      <div className="mt-6 w-full rounded-2xl border border-line bg-white p-3 text-right">
        <p className="text-body-sm font-bold text-ink line-clamp-2">{[defectNumber(task), task.title].filter(Boolean).join(' · ')}</p>
        {place && <p className="mt-0.5 truncate text-caption text-ink-3">{place}</p>}
        {!approved && reason && <p className="mt-2 whitespace-pre-wrap break-words border-t border-line pt-2 text-body-sm text-ink">{reason}</p>}
      </div>

      <div className="mt-auto w-full pt-8">
        <button type="button" onClick={onList} className="flex h-12 w-full items-center justify-center rounded-xl bg-action text-body font-bold text-white active:bg-action-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2">
          {t('fixReview', 'to_list')}
        </button>
        <button type="button" onClick={onDefect} className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-body-sm font-medium text-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
          {t('fixReview', 'see_defect')}
        </button>
      </div>
    </div>
  );
};

export default ReviewDone;
