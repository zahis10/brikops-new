import { useEffect, useRef, useState } from 'react';
import { readBrief } from '../../services/assistantBriefService';
import { tidy } from '../../utils/assistantBrief';

// What is relevant now for this user in this project (#679; the server decides it: services/assistantBriefService.js). It is read when he enters the
// project — her greeting says how many things wait — and again every time her window opens, so that what stands there is of that moment; until the new
// answer comes, and when it does not come, the last lines stay. One light request each time.
// With no answer, and with an answer that has no lines, there is no brief: she is as she was.
//   -> { rows, settled }   settled: the first reading of this project has ended, one way or another — her greeting waits for it, but not for long
const SETTLE_MS = 2500;

export default function useBrief(projectId, open) {
  const [rows, setRows] = useState([]);
  const [settled, setSettled] = useState(false);
  const seen = useRef(null);   // the project that was read last
  useEffect(() => {
    const first = seen.current !== projectId;
    if (!first && !open) return undefined;   // her window has closed: nothing is read
    seen.current = projectId;
    if (first) { setRows([]); setSettled(false); }
    let alive = true;
    const giveUp = first ? setTimeout(() => { if (alive) setSettled(true); }, SETTLE_MS) : null;
    readBrief(projectId).then((answer) => {
      if (!alive) return;
      if (answer) setRows(tidy(answer, projectId));
      setSettled(true);
    });
    return () => { alive = false; if (giveUp) clearTimeout(giveUp); };
  }, [projectId, open]);
  return { rows, settled };
}
