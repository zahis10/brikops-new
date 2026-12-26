import React, { useState } from 'react';
import { ChevronLeft, Maximize2, RotateCcw, X } from 'lucide-react';
import { t } from '../../i18n';

// The top of the screen "דיווח תיקון": what has to be fixed. The photo the defect was opened with, small — a tap shows it on the whole screen, so the
// contractor can photograph the same spot — the defect's title and description, and a way to the defect's own page. When the manager sent a fix back,
// his reason is right under it.
const FixSource = ({ task, photo, reason, returned, onDetails }) => {
  const [big, setBig] = useState(false);
  return (
    <>
      <section className="rounded-2xl border border-line bg-white p-3" aria-label={t('fixReport', 'what')}>
        <div className="flex gap-3">
          {photo && (
            <button type="button" onClick={() => setBig(true)} aria-label={t('fixReport', 'enlarge')} className="relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl border border-line bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
              <img src={photo} alt="" className="h-full w-full object-cover" />
              <span className="absolute bottom-1 left-1 flex h-6 w-6 items-center justify-center rounded-md bg-ink/70 text-white" aria-hidden="true"><Maximize2 className="h-3.5 w-3.5" /></span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-caption font-medium text-ink-3">{t('fixReport', 'what')}</p>
            <h2 className="mt-0.5 text-body font-bold leading-snug text-ink line-clamp-2">{task.title}</h2>
            {task.description && <p className="mt-1 text-body-sm text-ink-2 line-clamp-3">{task.description}</p>}
          </div>
        </div>
        <button type="button" onClick={onDetails} className="mt-2 flex min-h-[44px] w-full items-center justify-between border-t border-line pt-2 text-body-sm font-medium text-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
          <span>{t('fixReport', 'all_details')}</span>
          <ChevronLeft className="h-4 w-4 text-ink-3" aria-hidden="true" />
        </button>
      </section>

      {returned && (
        <section className="flex gap-2.5 rounded-2xl border border-red-200 bg-danger-soft p-3" role="status">
          <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-body-sm font-bold text-red-800">{t('fixReport', 'returned_title')}</p>
            {reason && <p className="mt-0.5 whitespace-pre-wrap break-words text-body-sm text-ink">{reason}</p>}
          </div>
        </section>
      )}

      {big && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black" role="dialog" aria-modal="true" aria-label={t('fixReport', 'what')} onClick={() => setBig(false)}>
          <img src={photo} alt={task.title} className="max-h-full max-w-full object-contain" />
          <button type="button" onClick={() => setBig(false)} aria-label={t('fixReport', 'close')} className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white" style={{ top: 'max(12px, env(safe-area-inset-top))' }}>
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
    </>
  );
};

export default FixSource;
