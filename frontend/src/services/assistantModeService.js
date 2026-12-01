// The assistant's switch for the whole platform (super admin only): 'off' | 'admin' | 'all'.
// Server: GET / PATCH /api/admin/config/assistant-mode. Everybody else reads the mode from /api/config/features (feature_flags.assistant_mode).
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantModeService = {
  async get() {
    const response = await axios.get(`${API}/admin/config/assistant-mode`, { headers: getAuthHeader() });
    return response.data;
  },
  async set(mode) {
    const response = await axios.patch(`${API}/admin/config/assistant-mode`, { mode }, { headers: getAuthHeader() });
    return response.data;
  },
};
