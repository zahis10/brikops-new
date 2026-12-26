import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { t } from '../../i18n';
import { defectNumber } from '../../utils/defectNumber';

// The report arrived: one clear moment, what was sent, and the way back to the contractor's list. The defect now waits for the manager.
const FixDone = ({ task, photo, count, place, onHome, onDefect }) => (
  <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center px-4 pb-6 pt-10 text-center" role="status" data-fix-done>
    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-ok-soft"><CheckCircle2 className="h-12 w-12 text-ok" aria-hidden="true" /></span>
    <h2 className="mt-4 text-title text-ink">{t('fixReport', 'done_title')}</h2>
    <p className="mt-1 text-body text-ink-2">{t('fixReport', 'done_text')}</p>

    <div className="mt-6 flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-right">
      {photo && <img src={photo} alt="" className="h-16 w-16 shrink-0 rounded-xl border border-line object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-bold text-ink line-clamp-2">{[defectNumber(task), task.title].filter(Boolean).join(' · ')}</p>
        {place && <p className="mt-0.5 truncate text-caption text-ink-3">{place}</p>}
        <p className="mt-0.5 text-caption text-ink-3">{count === 1 ? t('fixReport', 'sent_one') : t('fixReport', 'sent_many').replace('{n}', count)}</p>
      </div>
    </div>

    <div className="mt-auto w-full pt-8">
      <button type="button" onClick={onHome} className="flex h-12 w-full items-center justify-center rounded-xl bg-action text-body font-bold text-white active:bg-action-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2">
        {t('fixReport', 'back_mine')}
      </button>
      <button type="button" onClick={onDefect} className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-body-sm font-medium text-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
        {t('fixReport', 'see_defect')}
      </button>
    </div>
  </div>
);

export default FixDone;
