import { useCallback, useEffect, useRef, useState } from 'react';
import { taskService } from '../../services/api';
import { WAITING, arrived, cleanReason, failureOf } from '../../utils/fixReview';

const READ_MS = 15000;     // the defect did not come within this: the screen says so and offers to try again
const RECHECK_MS = 8000;   // after a decision that failed, the wait for the defect as the server has it now

// `promise`, or a refusal when it takes longer than `ms`
const within = (ms, promise) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

// The state of the screen "בדיקת תיקון" for one defect: the defect and its updates as the server has them, and the manager's decision.
// phase: 'loading' | 'missing' (no such defect, or not his to see) | 'unread' (the server did not answer) | 'ready' | 'deciding'
//        | 'approved' | 'returned' (his decision is in).
// `doing` is the decision on its way ('approve' | 'reject'). `failure` is set when a decision failed: nothing is lost, and he may decide again.
export const useFixReview = (id) => {
  const [task, setTask] = useState(null);
  const [updates, setUpdates] = useState([]);
  const [phase, setPhase] = useState('loading');
  const [doing, setDoing] = useState(null);
  const [failure, setFailure] = useState(null);
  const alive = useRef(true);
  const busy = useRef(false);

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

  useEffect(() => {
    alive.current = true;
    setFailure(null); setDoing(null);
    load();
    return () => { alive.current = false; };
  }, [load]);

  // 'approve', or 'reject' with the reason the contractor will read
  const decide = useCallback(async (decision, reason = '') => {
    if (busy.current) return;
    busy.current = true;
    setFailure(null);
    setDoing(decision);
    setPhase('deciding');
    try {
      await taskService.managerDecision(id, decision, decision === 'reject' ? cleanReason(reason) : '');
      if (!alive.current) return;
      setPhase(decision === 'approve' ? 'approved' : 'returned');
    } catch (err) {
      const why = failureOf(err);
      const now = await within(RECHECK_MS, taskService.get(id)).catch(() => null);   // the defect as the server has it after the failure
      if (!alive.current) return;
      if (now) setTask(now);
      const landed = (why === 'timeout' || why === 'offline') ? arrived(decision, now) : null;   // the decision arrived although its answer did not
      if (landed) { setPhase(landed); return; }
      // a defect that no longer waits was decided by someone else meanwhile: the screen then says what state it is in, and there is nothing to retry
      setFailure(now && now.status !== WAITING ? null : why);
      setPhase('ready');
    } finally {
      busy.current = false;
    }
  }, [id]);

  return { task, updates, phase, doing, failure, load, decide };
};
