// The managers the super admin chose for the assistant (super admin only): the row "המנהלים שבחרתי" of the admin page.
// Server: GET /api/admin/assistant/chosen; POST the same address { phone }; DELETE /api/admin/assistant/chosen/<user id>.
// Every answer carries the whole list: { people: [{ user_id, name, phone, role, project, more_projects, consent, consent_at, exists }], max }.
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantChosenService = {
  async list() {
    const response = await axios.get(`${API}/admin/assistant/chosen`, { headers: getAuthHeader() });
    return response.data;
  },
  async add(phone) {
    const response = await axios.post(`${API}/admin/assistant/chosen`, { phone }, { headers: getAuthHeader() });
    return response.data;
  },
  async remove(userId) {
    const response = await axios.delete(`${API}/admin/assistant/chosen/${encodeURIComponent(userId)}`, { headers: getAuthHeader() });
    return response.data;
  },
};
