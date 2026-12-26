import React from 'react';
import { CircleSlash, Clock, Lock, WifiOff } from 'lucide-react';
import { t } from '../../i18n';

const KINDS = {
  missing: { icon: CircleSlash, defect: false },    // no such defect, or it is not his to see
  unread: { icon: WifiOff, defect: false, retry: true },   // the server did not answer
  waiting: { icon: Clock, defect: true },           // a report was sent already
  closed: { icon: Lock, defect: true },
  not_yours: { icon: CircleSlash, defect: true },
  state: { icon: CircleSlash, defect: true },
};

// The screen "דיווח תיקון" when there is nothing to report on: what is the matter in one short line, and the way on. Never a broken form.
const FixNote = ({ kind, mine, onHome, onDefect, onRetry }) => {
  const k = KINDS[kind] || KINDS.state, Icon = k.icon;
  const home = t('fixReport', mine ? 'back_mine' : 'back');   // "my defects" is a contractor's list
  const main = k.retry ? [t('fixReport', 'retry'), onRetry] : k.defect ? [t('fixReport', 'see_defect'), onDefect] : [home, onHome];
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center px-4 pb-6 pt-12 text-center" role="status" data-fix-note={kind}>
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-2"><Icon className="h-8 w-8 text-ink-2" aria-hidden="true" /></span>
      <h2 className="mt-4 text-subhead text-ink">{t('fixReport', `${kind}_title`)}</h2>
      <p className="mt-1 text-body-sm text-ink-2">{t('fixReport', `${kind}_text`)}</p>
      <div className="mt-8 w-full">
        <button type="button" onClick={main[1]} className="flex h-12 w-full items-center justify-center rounded-xl bg-action text-body font-bold text-white active:bg-action-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2">
          {main[0]}
        </button>
        {(k.retry || k.defect) && (
          <button type="button" onClick={onHome} className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-body-sm font-medium text-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
            {home}
          </button>
        )}
      </div>
    </div>
  );
};

export default FixNote;
