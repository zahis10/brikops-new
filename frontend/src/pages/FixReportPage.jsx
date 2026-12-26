import React, { Suspense, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Loader2, Send } from 'lucide-react';
import { t } from '../i18n';
import { useAuth } from '../contexts/AuthContext';
import PageHeader from '../components/PageHeader';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { defectNumber } from '../utils/defectNumber';
import { NOTE_MAX, blockedBy, contractorOf, homeOf, returnReason, sourcePhotos } from '../utils/fixReport';
import { useFixReport } from '../components/fixreport/useFixReport';
import FixSource from '../components/fixreport/FixSource';
import FixPhotos from '../components/fixreport/FixPhotos';
import FixDone from '../components/fixreport/FixDone';
import FixNote from '../components/fixreport/FixNote';

const PhotoAnnotation = React.lazy(() => import('../components/PhotoAnnotation'));

// "דיווח תיקון" (/tasks/<id>/fix) — the contractor's own screen for reporting a fix. One job: what has to be fixed (the manager's photo, small), the photos
// of the fix ("צילום עכשיו" / "בחירה מהגלריה"), a note to the manager, and "שליחה לאישור המנהל" at the bottom, where the thumb is.
// Three states the contractor can tell apart: sending, not sent (his photos stay, he tries again), received.
// The server and what it takes are the defect page's: POST /tasks/<id>/contractor-proof. This screen only gathers and sends.
const FixReportPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const r = useFixReport(id);
  const [leaving, setLeaving] = useState(false);
  const [marking, setMarking] = useState(null);

  const { task, phase, photos } = r;
  const mine = contractorOf(task, user);
  const home = homeOf(task, location.state && location.state.returnTo, mine);
  const goHome = () => navigate(home, { replace: true });
  const goDefect = () => navigate(`/tasks/${id}`, { replace: phase === 'sent', state: { returnTo: home } });
  const unsent = photos.length > 0 && phase !== 'sent';
  const back = () => (unsent ? setLeaving(true) : goHome());

  const place = task ? [task.building_name, task.floor_name, task.unit_name ? `${t('taskDetail', 'unit')} ${task.unit_name}` : null].filter(Boolean) : [];
  const name = task && defectNumber(task) ? `${t('fixReport', 'defect')} ${defectNumber(task)}` : null;
  const header = <PageHeader title={t('fixReport', 'title')} crumbs={[name, ...place]} onBack={back} backLabel={t('fixReport', 'back')} maxWidth="max-w-lg" zClass="z-10" />;
  const shell = (body) => <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-surface" dir="rtl" data-fix-report={phase}>{header}{body}</div>;

  if (phase === 'loading') {
    return shell(
      <div className="mx-auto w-full max-w-lg space-y-4 px-4 py-4" aria-busy="true">
        <div className="h-[150px] animate-pulse rounded-2xl bg-surface-2" />
        <div className="h-[140px] animate-pulse rounded-2xl bg-surface-2" />
      </div>
    );
  }
  if (phase === 'missing' || phase === 'unread') return shell(<FixNote kind={phase} mine={mine} onHome={goHome} onRetry={r.load} />);
  if (phase === 'sent') return shell(<FixDone task={task} photo={photos[0] && photos[0].preview} count={photos.length} place={place.join(' · ')} onHome={goHome} onDefect={goDefect} />);
  const blocked = blockedBy(task, user);
  if (blocked) return shell(<FixNote kind={blocked} mine={mine} onHome={goHome} onDefect={goDefect} />);

  const sending = phase === 'sending';
  const ready = photos.length > 0 && r.preparing === 0;
  const source = sourcePhotos(r.updates, user && user.id)[0] || null;
  const failed = r.failure;
  const hint = r.preparing > 0 ? t('fixReport', 'preparing') : photos.length === 0 ? t('fixReport', 'need_photo') : photos.length === 1 ? t('fixReport', 'ready_one') : t('fixReport', 'ready_many').replace('{n}', photos.length);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface" dir="rtl" data-fix-report={phase}>
      {header}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-lg space-y-4 px-4 py-4">
          <FixSource task={task} photo={source} returned={task.status === 'returned_to_contractor'} reason={returnReason(task, r.updates)} onDetails={() => (unsent ? setLeaving('defect') : goDefect())} />
          <FixPhotos photos={photos} preparing={r.preparing} error={r.photoError} locked={sending} onAdd={r.add} onRemove={r.remove} onMark={setMarking} />
          <label className="block">
            <span className="mb-1.5 flex items-baseline gap-1.5 text-body font-bold text-ink">{t('fixReport', 'note_label')}<span className="text-caption font-normal text-ink-3">{t('fixReport', 'optional')}</span></span>
            <textarea value={r.note} onChange={(e) => r.setNote(e.target.value.slice(0, NOTE_MAX))} disabled={sending} rows={2} maxLength={NOTE_MAX} placeholder={t('fixReport', 'note_placeholder')}
              className="block w-full resize-none rounded-xl border border-line-2 bg-white px-3 py-3 text-body text-ink placeholder:text-ink-3 focus:border-action focus:outline-none focus:ring-2 focus:ring-action/30 disabled:opacity-60" />
          </label>
        </div>
      </div>

      <div className="border-t border-line bg-white" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto w-full max-w-lg px-4 pt-3">
          {failed && !sending && (
            <div className="mb-3 flex gap-2.5 rounded-xl border border-red-200 bg-danger-soft p-3" role="alert" data-fix-failure={failed.kind}>
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div className="min-w-0 text-body-sm">
                <p className="font-bold text-red-800">{t('fixReport', 'fail_title')}</p>
                <p className="text-ink">{failed.kind === 'refused' ? failed.detail : t('fixReport', `fail_${failed.kind}`)}</p>
                {failed.kind !== 'refused' && <p className="text-ink-2">{t('fixReport', 'fail_keep')}</p>}
              </div>
            </div>
          )}
          {!failed && <p className="mb-2 text-center text-caption text-ink-2" data-fix-hint>{sending ? t('fixReport', 'sending_hint') : hint}</p>}
          <button type="button" onClick={r.send} disabled={!ready || sending} data-fix-send
            className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-body font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 ${ready ? 'bg-action text-white active:bg-action-2' : 'bg-surface-2 text-ink-3'} ${sending ? 'opacity-90' : ''}`}>
            {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}
            {sending ? t('fixReport', 'sending') : failed ? t('fixReport', 'retry') : t('fixReport', 'send')}
          </button>
        </div>
      </div>

      {marking && (
        <Suspense fallback={<div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black"><Loader2 className="h-8 w-8 animate-spin text-white" /></div>}>
          <PhotoAnnotation imageFile={marking.file} onSave={(file, marked) => { if (marked && file) r.swap(marking.id, file); setMarking(null); }} onDiscard={() => setMarking(null)} />
        </Suspense>
      )}

      <AlertDialog open={!!leaving} onOpenChange={(open) => { if (!open) setLeaving(false); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('fixReport', 'leave_title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('fixReport', 'leave_text')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* the main button keeps him on the screen: the photos are what is at stake */}
            <AlertDialogCancel onClick={() => (leaving === 'defect' ? goDefect() : goHome())}>{t('fixReport', 'leave_go')}</AlertDialogCancel>
            <AlertDialogAction>{t('fixReport', 'leave_stay')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default FixReportPage;
