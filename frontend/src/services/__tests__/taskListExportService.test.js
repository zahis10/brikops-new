// Tests of #652 — what the list page sends for the export of its list (services/taskListExportService.js).
// The network, the login header and the saving of the file are stand-ins. Run: CI=true npx craco test --watchAll=false --env=node src/services/__tests__/taskListExportService.test.js
import { Blob as NodeBlob } from 'buffer';
import axios from 'axios';
import { listFields, exportTaskList } from '../taskListExportService';
import { downloadBlob } from '../../utils/fileDownload';

jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../api', () => ({ API: 'https://server.example/api', getAuthHeader: () => ({ Authorization: 'Bearer stand-in' }) }));
jest.mock('../../utils/fileDownload', () => ({ downloadBlob: jest.fn() }));

if (typeof global.Blob === 'undefined') global.Blob = NodeBlob;      // the test runner without a browser has no Blob of its own
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const answer = (disposition) => ({ data: 'FILE', headers: disposition ? { 'content-disposition': disposition } : {} });

beforeEach(() => {
  axios.post.mockReset();
  downloadBlob.mockReset();
  downloadBlob.mockImplementation(async (blob, filename) => ({ success: true, filename }));
});

describe('the fields of the list that are sent', () => {
  test('the page\'s fields go as they are', () => {
    const params = { project_id: 'p1', status: 'open', bucket_key: 'plumbing', assignee_id: 'me', overdue: true, q: 'טיח', building_id: 'b9', company_id: 'c2' };
    expect(listFields(params)).toEqual(params);
    expect(listFields({ project_id: 'p1', status_in: 'open,assigned', unit_id: 'u3' })).toEqual({ project_id: 'p1', status_in: 'open,assigned', unit_id: 'u3' });
  });
  test('a field that says nothing is not sent, and neither is a field the list does not have', () => {
    expect(listFields({ project_id: 'p1', status: '', q: null, building_id: undefined, overdue: false, limit: 50, offset: 100, format: 'pdf', label: 'x', anything: 1 })).toEqual({ project_id: 'p1' });
    expect(listFields(null)).toEqual({});
    expect(listFields(undefined)).toEqual({});
  });
});

describe('the request for the file', () => {
  test('goes to the address of the export of the list with the fields, the kind of file and the page\'s words', async () => {
    axios.post.mockResolvedValue(answer('attachment; filename="defects_list_2026-12-14.xlsx"; filename*=UTF-8\'\'defects_list_x.xlsx'));
    const out = await exportTaskList({ project_id: 'p1', q: 'טיח', building_id: 'b9', limit: 50, offset: 0 }, 'excel', '  בניין 9 · "טיח"  ');
    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body, config] = axios.post.mock.calls[0];
    expect(url).toBe('https://server.example/api/defects/export-list');
    expect(body).toEqual({ project_id: 'p1', q: 'טיח', building_id: 'b9', format: 'excel', label: 'בניין 9 · "טיח"' });
    expect(config).toEqual({ headers: { Authorization: 'Bearer stand-in' }, responseType: 'blob' });
    const [blob, name, mime] = downloadBlob.mock.calls[0];
    expect(name).toBe('defects_list_2026-12-14.xlsx');
    expect(mime).toBe(XLSX);
    expect(blob.type).toBe(XLSX);
    expect(out).toEqual({ success: true, filename: 'defects_list_2026-12-14.xlsx' });
  });
  test('a PDF, no words of the page, no name from the server', async () => {
    axios.post.mockResolvedValue(answer(null));
    await exportTaskList({ project_id: 'p1' }, 'pdf', '');
    expect(axios.post.mock.calls[0][1]).toEqual({ project_id: 'p1', format: 'pdf' });
    const [blob, name, mime] = downloadBlob.mock.calls[0];
    expect(name).toMatch(/^defects_list_\d{4}-\d\d-\d\d\.pdf$/);
    expect(mime).toBe('application/pdf');
    expect(blob.type).toBe('application/pdf');
  });
  test('a kind of file that is not known is an Excel file, and very long words are cut to what the server takes', async () => {
    axios.post.mockResolvedValue(answer(null));
    await exportTaskList({ project_id: 'p1' }, 'csv', 'x'.repeat(400));
    const body = axios.post.mock.calls[0][1];
    expect(body.format).toBe('excel');
    expect(body.label).toHaveLength(300);
    await exportTaskList({ project_id: 'p1' }, 'excel', 7);
    expect(axios.post.mock.calls[1][1]).toEqual({ project_id: 'p1', format: 'excel' });
  });
  test('a refusal of the server is not swallowed: nothing is saved and the caller hears of it', async () => {
    axios.post.mockRejectedValue(new Error('403'));
    await expect(exportTaskList({ project_id: 'p1' }, 'excel', '')).rejects.toThrow('403');
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
