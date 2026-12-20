// The managers the super admin chose for the assistant (super admin only): the row "המנהלים שבחרתי" of the admin page.
// Server: GET /api/admin/assistant/chosen; POST the same address { user_id }; DELETE /api/admin/assistant/chosen/<user id>.
// Every answer carries the whole list: { people: [{ user_id, name, phone, role, project, more_projects, consent, consent_at, exists }], max }.
// The list he chooses from (#664): GET /api/admin/assistant/candidates?q=<a name or a phone> -> { people: [{ user_id, name, role, project, more_projects }], more }.
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantChosenService = {
  async list() {
    const response = await axios.get(`${API}/admin/assistant/chosen`, { headers: getAuthHeader() });
    return response.data;
  },
  async candidates(q) {
    const response = await axios.get(`${API}/admin/assistant/candidates`, { headers: getAuthHeader(), params: q ? { q } : {} });
    return response.data;
  },
  async add(userId) {
    const response = await axios.post(`${API}/admin/assistant/chosen`, { user_id: userId }, { headers: getAuthHeader() });
    return response.data;
  },
  async remove(userId) {
    const response = await axios.delete(`${API}/admin/assistant/chosen/${encodeURIComponent(userId)}`, { headers: getAuthHeader() });
    return response.data;
  },
};
