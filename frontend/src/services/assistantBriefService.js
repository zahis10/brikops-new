// Viola's opening brief (#679), from our own server: GET /api/assistant/brief/<project id> -> { lines: [...] }.
// The lines are the server's (contractor_ops/assistant_brief.py: the list of what she looks for is open, and lives there); what the app keeps of an
// answer is decided in utils/assistantBrief.js (tidy). Any failure — no reception, a slow answer, a server that does not know the address yet — is
// simply "no answer": she is as she was.
import axios from 'axios';
import { API, getAuthHeader } from './api';

const WAIT_MS = 6000;

export async function readBrief(projectId) {
  try {
    const response = await axios.get(`${API}/assistant/brief/${encodeURIComponent(projectId)}`, { headers: getAuthHeader(), timeout: WAIT_MS });
    return response.data && typeof response.data === 'object' ? response.data : null;
  } catch (err) {
    return null;
  }
}
