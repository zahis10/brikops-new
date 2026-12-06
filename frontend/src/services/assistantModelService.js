// The AI model behind the assistant (super admin only): its own switch ('off' | 'admin'), which model is used, and whether the server has a key for it.
// Also: the cap of the month, the calls of the month, and a connection test (one small real request to the model).
// Server: GET / PATCH /api/admin/config/assistant-model, POST …/test. The key itself never reaches the browser — only "there is one" / "there is none".
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantModelService = {
  async get() {
    const response = await axios.get(`${API}/admin/config/assistant-model`, { headers: getAuthHeader() });
    return response.data;
  },
  // change = { mode } | { model } | { cap_usd }, or several of them
  async set(change) {
    const response = await axios.patch(`${API}/admin/config/assistant-model`, change, { headers: getAuthHeader() });
    return response.data;
  },
  // one small fixed request to the model that is chosen now: did the provider answer, and what did it cost
  async test() {
    const response = await axios.post(`${API}/admin/config/assistant-model/test`, {}, { headers: getAuthHeader() });
    return response.data;
  },
};
