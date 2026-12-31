// The stages of a project's execution control, for Viola (utils/assistantQc.js): GET /api/qc/projects/<project id>/execution-summary — the address the
// dashboard and the execution-control page already read; nothing new on the server. The list is the project's own (its template), so it is read from
// the project and never assumed; it is kept in memory for a few minutes, because a person who documents apartment after apartment asks again and again.
// Any failure — no reception, a slow answer, a user who may not see execution control — is "no list": she says so, and guesses nothing.
import axios from 'axios';
import { API, getAuthHeader } from './api';
import { tidyStages } from '../utils/assistantQc';

const WAIT_MS = 8000;
const KEEP_MS = 5 * 60 * 1000;
const kept = new Map();   // project id -> { at, stages }

export async function readStages(projectId) {
  const have = kept.get(projectId);
  if (have && Date.now() - have.at < KEEP_MS) return have.stages;
  try {
    const response = await axios.get(`${API}/qc/projects/${encodeURIComponent(projectId)}/execution-summary`, { headers: getAuthHeader(), timeout: WAIT_MS });
    const stages = tidyStages(response.data);
    if (stages && stages.length) kept.set(projectId, { at: Date.now(), stages });
    return stages && stages.length ? stages : null;
  } catch (err) {
    return null;
  }
}
