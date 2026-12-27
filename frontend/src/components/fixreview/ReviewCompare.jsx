import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Maximize2, X } from 'lucide-react';
import { t } from '../../i18n';

const SIDES = ['before', 'after'];
const count = (n, total) => t('fixReview', 'of').replace('{n}', n).replace('{total}', total);
const ring = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2';

// One side of the comparison: its name, the picture, and — when the side has several — which one, and small pictures to move between them.
// The count ("1 מתוך 2") sets its own direction: the app is laid out right to left in every language, and "1 of 2" would come out reversed.
// A side with no picture, or a picture that did not load, says so in the picture's place.
const Tile = ({ side, photos, index, onPick, onOpen }) => {
  const [failed, setFailed] = useState({});
  const [tries, setTries] = useState(0);
  const photo = photos[index] || null;
  return (
    <div className="min-w-0" data-review-side={side}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={`rounded-md px-2 py-0.5 text-caption font-bold ${side === 'after' ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-ink-2'}`}>{t('fixReview', side)}</span>
        {photos.length > 1 && <span dir="auto" className="text-caption text-ink-3">{count(index + 1, photos.length)}</span>}
      </div>
      {photo && !failed[photo] ? (
        <button type="button" onClick={() => onOpen(side)} aria-label={`${t('fixReview', 'enlarge')}: ${t('fixReview', side)}`} className={`relative block aspect-square w-full overflow-hidden rounded-xl border border-line bg-surface-2 ${ring}`}>
          <img key={`${photo}-${tries}`} src={photo} alt="" onError={() => setFailed((now) => ({ ...now, [photo]: true }))} className="h-full w-full object-cover" />
          <span className="absolute bottom-1.5 left-1.5 flex h-7 w-7 items-center justify-center rounded-md bg-ink/70 text-white" aria-hidden="true"><Maximize2 className="h-4 w-4" /></span>
        </button>
      ) : (
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-2 bg-surface-2 px-2 text-center" data-review-empty={photo ? 'failed' : 'none'}>
          <ImageOff className="h-6 w-6 text-ink-3" aria-hidden="true" />
          <p className="text-caption text-ink-2">{photo ? t('fixReview', 'photo_failed') : t('fixReview', side === 'after' ? 'no_after' : 'no_before')}</p>
          {photo && (
            <button type="button" onClick={() => { setFailed((now) => ({ ...now, [photo]: false })); setTries((n) => n + 1); }} className={`min-h-[44px] rounded-lg px-3 text-caption font-bold text-action ${ring}`}>
              {t('fixReview', 'try_again')}
            </button>
          )}
        </div>
      )}
      {photos.length > 1 && (
        <div className="mt-2 flex gap-2">
          {photos.slice(0, 3).map((p, i) => {
            const more = i === 2 && photos.length > 3;
            return (
              <button key={`${p}-${i}`} type="button" onClick={() => (more ? onOpen(side, 2) : onPick(i))} aria-label={count(i + 1, photos.length)} aria-pressed={i === index}
                className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 bg-surface-2 ${i === index ? 'border-action' : 'border-line'} ${ring}`}>
                <img src={p} alt="" className="h-full w-full object-cover" />
                {more && <span className="absolute inset-0 flex items-center justify-center bg-ink/60 text-caption font-bold text-white">+{photos.length - 3}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

// A picture on the whole screen, and at the bottom "לפני" / "אחרי": one tap moves between the two, so the eye stays on the same spot.
const Viewer = ({ sets, start, onClose }) => {
  const [side, setSide] = useState(start.side);
  const [at, setAt] = useState(start.at);
  const photos = sets[side], i = Math.min(at[side] || 0, Math.max(0, photos.length - 1));
  const move = (step) => setAt((now) => ({ ...now, [side]: (i + step + photos.length) % photos.length }));
  const arrow = `absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white ${ring}`;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={t('fixReview', side)} dir="rtl" data-review-viewer={side}>
      <div className="flex items-center justify-between px-3 pt-3">
        <span dir="auto" className="text-body-sm font-medium text-white">{t('fixReview', side)}{photos.length > 1 ? ` · ${count(i + 1, photos.length)}` : ''}</span>
        <button type="button" onClick={onClose} aria-label={t('fixReview', 'close')} className={`flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white ${ring}`}><X className="h-5 w-5" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        {photos[i] ? <img key={photos[i]} src={photos[i]} alt="" className="max-h-full max-w-full object-contain" /> : <p className="px-6 text-center text-body-sm text-white/80">{t('fixReview', side === 'after' ? 'no_after' : 'no_before')}</p>}
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => move(-1)} aria-label={t('fixReview', 'prev')} className={`${arrow} right-2`}><ChevronRight className="h-6 w-6" /></button>
            <button type="button" onClick={() => move(1)} aria-label={t('fixReview', 'next')} className={`${arrow} left-2`}><ChevronLeft className="h-6 w-6" /></button>
          </>
        )}
      </div>
      <div className="px-4 pt-3" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto grid max-w-sm grid-cols-2 gap-1 rounded-xl bg-white/15 p-1" role="tablist">
          {SIDES.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={side === s} onClick={() => setSide(s)} className={`h-12 rounded-lg text-body font-bold ${side === s ? 'bg-white text-ink' : 'text-white'} ${ring}`}>
              {t('fixReview', s)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// "לפני" and "אחרי" side by side: what the defect was opened with, and what the contractor sent. A tap on either opens it on the whole screen.
const ReviewCompare = ({ before, after }) => {
  const [at, setAt] = useState({ before: 0, after: 0 });
  const [big, setBig] = useState(null);
  const sets = { before, after };
  const open = (side, index) => setBig({ side, at: index === undefined ? at : { ...at, [side]: index } });
  return (
    <section className="rounded-2xl border border-line bg-white p-3" aria-label={t('fixReview', 'compare')}>
      <div className="grid grid-cols-2 gap-3">
        {SIDES.map((side) => <Tile key={side} side={side} photos={sets[side]} index={Math.min(at[side], Math.max(0, sets[side].length - 1))} onPick={(i) => setAt((now) => ({ ...now, [side]: i }))} onOpen={open} />)}
      </div>
      {big && <Viewer sets={sets} start={big} onClose={() => setBig(null)} />}
    </section>
  );
};

export default ReviewCompare;
