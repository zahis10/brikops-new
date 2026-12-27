import React, { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronLeft, Loader2, MessageSquareText, RotateCcw } from 'lucide-react';
import { t } from '../i18n';
import PageHeader from '../components/PageHeader';
import { defectNumber } from '../utils/defectNumber';
import { REASON_MAX, beforePhotos, blockedBy, cleanReason, lastAsked, lastReport, timesReturned, waitingList } from '../utils/fixReview';
import { useFixReview } from '../components/fixreview/useFixReview';
import ReviewCompare from '../components/fixreview/ReviewCompare';
import ReviewDone from '../components/fixreview/ReviewDone';
import ReviewNote from '../components/fixreview/ReviewNote';

// the day and the hour of a report, as two short pieces (a date and an hour joined by a comma read badly in a right-to-left line)
const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? [] : [d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }), d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })]; };
const ring = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2';
const MAIN = `flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-action text-body font-bold text-white active:bg-action-2 disabled:bg-surface-2 disabled:text-ink-3 ${ring}`;
const SIDE = `flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line-2 bg-white text-body font-bold text-ink active:bg-surface-2 disabled:opacity-60 ${ring}`;

// "בדיקת תיקון" (/tasks/<id>/review) — the manager's own screen for deciding on a fix. One job: what the defect was ("לפני"), what the contractor sent
// ("אחרי") side by side, his note, and at the bottom, where the thumb is, the two decisions: "אישור התיקון" and "החזרה לקבלן".
// A return asks for its reason on a step of its own. A phone's keyboard covers the bottom of the screen, so in that step the field is at the top and
// its two buttons are right under it — in reach while he types — and the bar at the bottom is not shown. The field is two rows high (a longer
// reason scrolls inside it), so the buttons stay above the keyboard in a phone's browser too.
// The server and what it takes are the defect page's: POST /tasks/<id>/manager-decision. This screen only shows and sends.
const FixReviewPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const r = useFixReview(id);
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');

  const { task, phase } = r;
  const fromDefect = !!(location.state && location.state.from === 'defect');   // the defect page is one step back, with its own way home
  const goDefect = () => (fromDefect ? navigate(-1) : navigate(`/tasks/${id}`, { replace: true }));
  const goList = () => navigate(waitingList(task), { replace: true });
  const back = () => (returning && phase === 'ready' ? setReturning(false) : goDefect());

  const place = task ? [task.building_name, task.floor_name, task.unit_name ? `${t('taskDetail', 'unit')} ${task.unit_name}` : null].filter(Boolean) : [];
  const name = task && defectNumber(task) ? `${t('fixReview', 'defect')} ${defectNumber(task)}` : null;
  const header = <PageHeader title={t('fixReview', 'title')} crumbs={[name, ...place]} onBack={back} backLabel={t('fixReview', 'back')} maxWidth="max-w-lg" zClass="z-10" />;
  const shell = (body) => <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-surface" dir="rtl" data-fix-review={phase}>{header}{body}</div>;

  if (phase === 'loading') {
    return shell(
      <div className="mx-auto w-full max-w-lg space-y-3 px-4 py-4" aria-busy="true">
        <div className="h-[92px] animate-pulse rounded-2xl bg-surface-2" />
        <div className="h-[230px] animate-pulse rounded-2xl bg-surface-2" />
      </div>
    );
  }
  if (phase === 'missing' || phase === 'unread') return shell(<ReviewNote kind={phase} onBack={back} onRetry={r.load} />);
  if (phase === 'approved' || phase === 'returned') return shell(<ReviewDone kind={phase} task={task} place={place.join(' · ')} reason={cleanReason(reason)} onList={goList} onDefect={goDefect} />);
  const blocked = blockedBy(task);
  if (blocked) return shell(<ReviewNote kind={blocked} onBack={back} onDefect={goDefect} />);

  const report = lastReport(r.updates);
  const after = report ? report.photos : [];
  const times = timesReturned(r.updates), asked = lastAsked(r.updates);
  const deciding = phase === 'deciding';
  const failed = r.failure;
  const who = [report && report.by ? t('fixReview', 'reported_by').replace('{name}', report.by) : null, task.company_name, ...(report ? when(report.at) : [])].filter(Boolean).join(' · ');
  // what went wrong with the last decision, in the screen's own words; `space` is the margin its place asks for
  const failure = (space) => failed && !deciding && (
    <div className={`flex gap-2.5 rounded-xl border border-red-200 bg-danger-soft p-3${space ? ` ${space}` : ''}`} role="alert" data-review-failure={failed}>
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
      <div className="min-w-0 text-body-sm">
        <p className="font-bold text-red-800">{t('fixReview', 'fail_title')}</p>
        <p className="text-ink">{t('fixReview', `fail_${failed}`)}</p>
        {failed !== 'forbidden' && <p className="text-ink-2">{t('fixReview', 'fail_again')}</p>}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface" dir="rtl" data-fix-review={returning ? 'reason' : phase}>
      {header}
      <div className="flex-1 overflow-y-auto">
        {returning ? (
          <div className="mx-auto w-full max-w-lg space-y-3 px-4 py-4">
            <label className="block">
              <span className="mb-1.5 block text-body font-bold text-ink">{t('fixReview', 'reason_label')}</span>
              <textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))} disabled={deciding} rows={2} maxLength={REASON_MAX} placeholder={t('fixReview', 'reason_placeholder')} data-review-reason
                className="block w-full resize-none rounded-xl border border-line-2 bg-white px-3 py-3 text-body text-ink placeholder:text-ink-3 focus:border-action focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => r.decide('reject', reason)} disabled={deciding || !cleanReason(reason)} className={MAIN} data-review-send>
                {deciding ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-5 w-5" aria-hidden="true" />}
                {deciding ? t('fixReview', 'returning') : t('fixReview', 'send_back')}
              </button>
              <button type="button" onClick={() => setReturning(false)} disabled={deciding} className={SIDE}>{t('fixReview', 'cancel')}</button>
            </div>
            {failure('')}
            <p className="text-caption text-ink-2">{t('fixReview', 'reason_hint')}</p>
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
              {after[0] && <img src={after[0]} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-line object-cover" />}
              <div className="min-w-0">
                <p className="truncate text-body-sm font-bold text-ink">{task.title}</p>
                <p className="truncate text-caption text-ink-3">{[name, ...place].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-lg space-y-3 px-4 py-4">
            <section className="rounded-2xl border border-line bg-white p-3" aria-label={t('fixReview', 'defect')}>
              <h2 className="text-body font-bold leading-snug text-ink line-clamp-2">{task.title}</h2>
              {task.description && <p className="mt-1 text-body-sm text-ink-2 line-clamp-2">{task.description}</p>}
              {who && <p className="mt-2 text-caption text-ink-3">{who}</p>}
            </section>
            {times > 0 && (
              <section className="flex gap-2.5 rounded-2xl border border-line-2 bg-warn-soft p-3" data-review-earlier>
                <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-body-sm font-bold text-ink">{times === 1 ? t('fixReview', 'earlier_one') : t('fixReview', 'earlier_many').replace('{n}', times)}</p>
                  {asked && <p className="mt-0.5 whitespace-pre-wrap break-words text-body-sm text-ink-2">{t('fixReview', 'earlier_text')} {asked}</p>}
                </div>
              </section>
            )}
            <ReviewCompare before={beforePhotos(r.updates)} after={after} />
            {report && report.note && (
              <section className="flex gap-2.5 rounded-2xl border border-line bg-white p-3" data-review-note-of-contractor>
                <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-ink-3" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-caption font-medium text-ink-3">{t('fixReview', 'note_title')}</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-body-sm text-ink">{report.note}</p>
                </div>
              </section>
            )}
            <button type="button" onClick={goDefect} className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-1 text-body-sm font-medium text-ink-2 ${ring}`}>
              <span>{t('fixReview', 'all_details')}</span>
              <ChevronLeft className="h-4 w-4 text-ink-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {!returning && (
        <div className="border-t border-line bg-white" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
          <div className="mx-auto w-full max-w-lg px-4 pt-3">
            {failure('mb-3')}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => r.decide('approve')} disabled={deciding} className={MAIN} data-review-approve>
                {deciding ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                {deciding ? t('fixReview', 'approving') : t('fixReview', 'approve')}
              </button>
              <button type="button" onClick={() => setReturning(true)} disabled={deciding} className={SIDE} data-review-return>
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                {t('fixReview', 'send_back')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FixReviewPage;
