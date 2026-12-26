import React, { useRef } from 'react';
import { Camera, Image as ImageIcon, Loader2, Pencil, X } from 'lucide-react';
import { t } from '../../i18n';
import { MAX_PHOTOS, roomFor } from '../../utils/fixReport';

const ERRORS = { format: ['toasts', 'format_error'], process: ['toasts', 'process_error'], full: ['fixReport', 'full'] };

// The photos of the fix. With none yet: two wide buttons of 64 px, "צילום עכשיו" (the screen's main action until there is a photo) and "בחירה מהגלריה".
// With photos: the photos themselves — a tap opens the marking screen for the one who wants to mark, the X takes a photo out — and under them two
// quieter buttons for one more. A photo goes straight into the report; while it is being made small a waiting square says so.
const FixPhotos = ({ photos, preparing, error, locked, onAdd, onRemove, onMark }) => {
  const camera = useRef(null), gallery = useRef(null);
  const picked = (e) => { const files = Array.from(e.target.files || []); e.target.value = ''; onAdd(files); };
  const full = roomFor(photos.length + preparing) === 0;
  const empty = photos.length === 0 && preparing === 0;
  const quiet = 'flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-line-2 bg-white px-3 text-body-sm font-medium text-ink disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-action';
  return (
    <section aria-label={t('fixReport', 'photos_title')}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-body font-bold text-ink">{t('fixReport', 'photos_title')}</h2>
        <span className="text-caption text-ink-3">{empty ? t('fixReport', 'photos_need') : t('fixReport', 'photos_count').replace('{n}', photos.length).replace('{max}', MAX_PHOTOS)}</span>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" onChange={picked} className="hidden" data-fix-input="camera" />
      <input ref={gallery} type="file" accept="image/*" multiple onChange={picked} className="hidden" data-fix-input="gallery" />

      {empty ? (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={locked} onClick={() => camera.current && camera.current.click()} className="flex min-h-[64px] items-center justify-center gap-2 rounded-xl bg-action px-2 text-center text-body font-bold leading-tight text-white active:bg-action-2 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2">
            <Camera className="h-6 w-6 shrink-0" aria-hidden="true" />
            {t('fixReport', 'shoot')}
          </button>
          <button type="button" disabled={locked} onClick={() => gallery.current && gallery.current.click()} className="flex min-h-[64px] items-center justify-center gap-2 rounded-xl border border-line-2 bg-white px-2 text-center text-body font-medium leading-tight text-ink disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-action">
            <ImageIcon className="h-6 w-6 shrink-0 text-ink-2" aria-hidden="true" />
            {t('fixReport', 'gallery')}
          </button>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-2">
            {photos.map((p, i) => (
              <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-surface-2">
                <button type="button" disabled={locked} onClick={() => onMark(p)} aria-label={`${t('fixReport', 'mark')} ${i + 1}`} className="block h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action">
                  <img src={p.preview} alt="" className="h-full w-full object-cover" />
                  <span className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-md bg-ink/70 text-white" aria-hidden="true"><Pencil className="h-3.5 w-3.5" /></span>
                </button>
                <button type="button" disabled={locked} onClick={() => onRemove(p.id)} aria-label={`${t('fixReport', 'remove')} ${i + 1}`} className="absolute left-0 top-0 flex h-11 w-11 items-start justify-start p-1 focus:outline-none">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink/80 text-white"><X className="h-4 w-4" aria-hidden="true" /></span>
                </button>
              </li>
            ))}
            {Array.from({ length: preparing }, (_, i) => (
              <li key={`w${i}`} className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-2 bg-white px-1 text-center text-caption text-ink-2" role="status">
                <Loader2 className="h-5 w-5 animate-spin text-ink-3" aria-hidden="true" />
                {t('fixReport', 'preparing')}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={locked || full} onClick={() => camera.current && camera.current.click()} className={quiet}>
              <Camera className="h-5 w-5 text-ink-2" aria-hidden="true" />{t('fixReport', 'shoot_more')}
            </button>
            <button type="button" disabled={locked || full} onClick={() => gallery.current && gallery.current.click()} className={quiet}>
              <ImageIcon className="h-5 w-5 text-ink-2" aria-hidden="true" />{t('fixReport', 'gallery_more')}
            </button>
          </div>
        </>
      )}
      {error && ERRORS[error] && <p className="mt-2 text-body-sm font-medium text-red-700" role="alert">{t(ERRORS[error][0], ERRORS[error][1])}</p>}
    </section>
  );
};

export default FixPhotos;
