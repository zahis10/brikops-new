// The users the super admin closed the AI model for (super admin only): the row "מי שחסמתי" of the admin page, under the model's switch on "כולם".
// Server (#676a): GET /api/admin/assistant/blocked; POST the same address { user_id }; DELETE /api/admin/assistant/blocked/<user id>.
// Every answer carries the whole list: { people: [{ user_id, name, phone, role, project, more_projects, exists }], max }.
// The list he blocks from is the one the chosen managers are chosen from: assistantChosenService.candidates (#664).
import axios from 'axios';
import { API, getAuthHeader } from './api';

export const assistantBlockedService = {
  async list() {
    const response = await axios.get(`${API}/admin/assistant/blocked`, { headers: getAuthHeader() });
    return response.data;
  },
  async add(userId) {
    const response = await axios.post(`${API}/admin/assistant/blocked`, { user_id: userId }, { headers: getAuthHeader() });
    return response.data;
  },
  async remove(userId) {
    const response = await axios.delete(`${API}/admin/assistant/blocked/${encodeURIComponent(userId)}`, { headers: getAuthHeader() });
    return response.data;
  },
};
