import { useCallback, useEffect, useRef, useState } from 'react';
import { taskService } from '../../services/api';
import { compressImage } from '../../utils/imageCompress';
import { MAX_PHOTOS, failureOf, isWaiting, mayHaveArrived } from '../../utils/fixReport';

const READ_MS = 15000;     // the defect did not come within this: the screen says so and offers to try again
const RECHECK_MS = 8000;   // after a sending that failed, the wait for the defect as the server has it now

// `promise`, or a refusal when it takes longer than `ms`
const within = (ms, promise) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

// The state of the screen "דיווח תיקון" for one defect: the defect and its updates as the server has them, the photos the contractor took (kept in
// memory until they are sent), his note, and the sending itself.
// phase: 'loading' | 'missing' (no such defect, or not his to see) | 'unread' (the server did not answer) | 'ready' | 'sending' | 'sent'.
// `failure` is set when a sending failed: the photos and the note stay as they are, and he may send again.
// `photoError`: 'format' | 'process' (a photo could not be prepared) | 'full' (the report has all the photos it takes).
export const useFixReport = (id) => {
  const [task, setTask] = useState(null);
  const [updates, setUpdates] = useState([]);
  const [phase, setPhase] = useState('loading');
  const [photos, setPhotos] = useState([]);
  const [note, setNote] = useState('');
  const [preparing, setPreparing] = useState(0);
  const [failure, setFailure] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const alive = useRef(true);
  const made = useRef([]);          // the addresses of the previews made here: freed when the screen closes
  const inReport = useRef(new Set());   // the photos that are in the report now
  const onTheWay = useRef(0);       // photos that are being prepared now
  const sending = useRef(false);

  const load = useCallback(async () => {
    setPhase('loading');
    try {
      const [one, all] = await within(READ_MS, Promise.all([taskService.get(id), taskService.getUpdates(id).catch(() => [])]));
      if (!alive.current) return;
      setTask(one);
      setUpdates(Array.isArray(all) ? all : []);
      setPhase('ready');
    } catch (err) {
      if (!alive.current) return;
      const status = err && err.response && err.response.status;
      setPhase(status === 404 || status === 403 ? 'missing' : 'unread');
    }
  }, [id]);

  // one defect, one report: whatever was gathered for another defect is not carried over
  useEffect(() => {
    alive.current = true;
    inReport.current = new Set();
    onTheWay.current = 0;
    setPhotos([]); setNote(''); setPreparing(0); setFailure(null); setPhotoError(null);
    load();
    return () => { alive.current = false; made.current.forEach((u) => URL.revokeObjectURL(u)); made.current = []; };
  }, [load]);

  const preview = (file) => { const url = URL.createObjectURL(file); made.current.push(url); return url; };

  // photos from the camera or the gallery: each is made small, read into memory (a picked file can go stale on a phone), and joins the report
  const add = useCallback(async (files) => {
    const picked = Array.from(files || []);
    if (!picked.length) return;
    setPhotoError(null);
    for (const file of picked) {
      if (inReport.current.size + onTheWay.current >= MAX_PHOTOS) { setPhotoError('full'); break; }
      onTheWay.current += 1;
      setPreparing(onTheWay.current);
      try {
        const small = await compressImage(file);
        const kept = small._fromCompress ? small : new File([await small.arrayBuffer()], small.name, { type: small.type });
        kept._fromCompress = true;
        if (!alive.current) return;
        const photoId = `${Date.now()}-${Math.random()}`;
        inReport.current.add(photoId);
        const url = preview(kept);
        setPhotos((now) => [...now, { id: photoId, file: kept, preview: url }]);
      } catch (err) {
        if (alive.current) setPhotoError(err && err.code === 'UNSUPPORTED_FORMAT' ? 'format' : 'process');
      } finally {
        onTheWay.current = Math.max(0, onTheWay.current - 1);
        if (alive.current) setPreparing(onTheWay.current);
      }
    }
  }, []);

  const remove = useCallback((photoId) => {
    inReport.current.delete(photoId);
    setPhotos((now) => now.filter((p) => p.id !== photoId));
    setPhotoError(null);
  }, []);

  // a photo that was marked on: the marked picture takes its place
  const swap = useCallback((photoId, file) => {
    if (!inReport.current.has(photoId)) return;
    const url = preview(file);
    setPhotos((now) => now.map((p) => (p.id === photoId ? { ...p, file, preview: url } : p)));
  }, []);

  const send = useCallback(async () => {
    if (sending.current || !photos.length) return;
    sending.current = true;
    setFailure(null);
    setPhase('sending');
    try {
      const answer = await taskService.submitContractorProof(id, photos.map((p) => p.file), note.trim());
      if (!alive.current) return;
      if (answer && answer.task && answer.task.status) setTask((now) => ({ ...(now || {}), status: answer.task.status }));
      setPhase('sent');
    } catch (err) {
      const why = failureOf(err);
      const now = await within(RECHECK_MS, taskService.get(id)).catch(() => null);   // the defect as the server has it after the failure
      if (!alive.current) return;
      if (now) setTask(now);
      if (mayHaveArrived(why) && isWaiting(now)) { setPhase('sent'); return; }   // the report arrived although its answer did not
      setFailure(why);
      setPhase('ready');
    } finally {
      sending.current = false;
    }
  }, [id, photos, note]);

  return { task, updates, phase, photos, note, setNote, preparing, failure, photoError, load, add, remove, swap, send };
};
