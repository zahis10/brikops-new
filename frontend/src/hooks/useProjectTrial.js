// Is this project in a trial? Asked the way the server decides it: by the subscription of the project's organization (#649-fix1).
// GET /api/billing/project/{id} is an existing address (the billing tab of the project reads it); nothing on the server changes.
// Until the server answers - and when it does not (no network, no permission, billing switched off) - the answer is what the screens went by
// before this batch: the status of the logged-in user's own organization. So a screen is never worse off than it was.
import { useEffect, useState } from 'react';
import axios from 'axios';
import { API, getAuthHeader } from '../services/api';
import { useBilling } from '../contexts/BillingContext';
import { trialOf, trialNow, askOnce } from '../utils/projectTrial';

const ask = (projectId) => axios.get(`${API}/billing/project/${projectId}`, { headers: getAuthHeader() }).then((res) => res.data);

//   -> true | false
export function useProjectTrial(projectId) {
  const { billing } = useBilling();
  const [answer, setAnswer] = useState(null);   // { projectId, trial } - the server's answer, and the project it is about
  useEffect(() => {
    if (!projectId) return undefined;
    let alive = true;
    askOnce(projectId, ask).then((data) => { if (alive) setAnswer({ projectId, trial: trialOf(data) }); }, () => {});
    return () => { alive = false; };
  }, [projectId]);
  return trialNow(answer && answer.projectId === projectId ? answer.trial : null, billing);
}
