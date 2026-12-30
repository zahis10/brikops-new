// Where Viola did not do well (utils/assistantMiss.js): the app reports a miss, and the super admin reads the list on the admin page.
// Server: POST /api/assistant/miss { kind, why?, text?, did? } — of a regular user only the kind is ever sent (utils/assistantMiss.forUser);
//         GET /api/admin/assistant/misses -> { days, counts: { wrong, silent, cannot }, items: [{ id, at, kind, text, did }] }.
// A report is sent once and forgotten: when it does not arrive nothing is shown and nothing is tried again — her window never waits for it.
import axios from 'axios';
import { API, getAuthHeader } from './api';

const WAIT_MS = 4000;

export const assistantMissService = {
  report(miss) {
    if (!miss) return;
    axios.post(`${API}/assistant/miss`, miss, { headers: getAuthHeader(), timeout: WAIT_MS }).catch(() => { /* a report that did not arrive is simply not counted */ });
  },
  async list() {
    const response = await axios.get(`${API}/admin/assistant/misses`, { headers: getAuthHeader() });
    return response.data;
  },
};
