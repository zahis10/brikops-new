// The AI model behind the assistant (super admin only): its own switch ('off' | 'admin'), which model is used, and whether the server has a key for it.
// Server: GET / PATCH /api/admin/config/assistant-model. The key itself never reaches the browser — only "there is one" / "there is none".
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantModelService = {
  async get() {
    const response = await axios.get(`${API}/admin/config/assistant-model`, { headers: getAuthHeader() });
    return response.data;
  },
  // change = { mode } | { model } | both
  async set(change) {
    const response = await axios.patch(`${API}/admin/config/assistant-model`, change, { headers: getAuthHeader() });
    return response.data;
  },
};
