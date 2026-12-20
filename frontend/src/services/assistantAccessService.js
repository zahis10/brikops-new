// The assistant and THIS user: is he one of the chosen managers, is the AI model open to him, did he agree — and his consent itself.
// Server: GET /api/assistant/access -> { chosen, model, consent }; POST /api/assistant/consent { version } ("מסכים, אפשר להתחיל");
// DELETE /api/assistant/consent ("ביטול ההסכמה"). utils/assistantAccess.js reads the answers.
import axios from 'axios';
import { API, getAuthHeader } from './api';
import { CONSENT_VERSION } from '../utils/assistantAccess';

const WAIT_MS = 8000;

export const assistantAccessService = {
  async read() {
    const response = await axios.get(`${API}/assistant/access`, { headers: getAuthHeader(), timeout: WAIT_MS });
    return response.data;
  },
  async agree() {
    const response = await axios.post(`${API}/assistant/consent`, { version: CONSENT_VERSION }, { headers: getAuthHeader(), timeout: WAIT_MS });
    return response.data;
  },
  async withdraw() {
    const response = await axios.delete(`${API}/assistant/consent`, { headers: getAuthHeader(), timeout: WAIT_MS });
    return response.data;
  },
};
