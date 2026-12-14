// #652 — "ייצוא" on the list of the defects: the list as it is filtered right now, as an Excel or a PDF file.
// The button stands next to the search box; the window is the one of the export of a building (ExportModal.js) — the same look and the same words —
// and says what goes into the file with the page's own words ("מסונן לפי: …") and with the number of defects the list has.
// Props: params = what the page sends to the server for its list; total = how many defects the list has; filterLabel = the page's "מסונן לפי" text
// (empty when nothing is filtered); projectName.
import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { Download, Loader2, FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { exportTaskList } from '../services/taskListExportService';

const CHOICE = 'flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium border transition-colors';
const CHOSEN = 'border-amber-400 bg-amber-50 text-amber-700';
const OTHER = 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50';

const TaskListExport = ({ params, total, filterLabel, projectName }) => {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState('excel');
  const [busy, setBusy] = useState(false);
  const count = typeof total === 'number' ? total : 0;

  const run = async () => {
    setBusy(true);
    try {
      await exportTaskList(params, format, filterLabel);
      toast.success('הקובץ הורד בהצלחה');
      setOpen(false);
    } catch (err) {
      toast.error('שגיאה בייצוא. נסה שוב.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!count}
        className="shrink-0 h-11 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors flex items-center gap-1.5 text-sm font-medium text-slate-600 disabled:opacity-50"
      >
        <Download className="w-4 h-4" />
        ייצוא
      </button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className="sm:max-w-[380px] p-0" dir="rtl">
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-slate-200">
            <DialogTitle className="text-right text-base font-bold text-slate-800">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4" />
                ייצוא ליקויים
              </div>
            </DialogTitle>
            <DialogDescription className="sr-only">ייצוא הליקויים שברשימה לקובץ</DialogDescription>
          </DialogHeader>

          <div className="px-5 py-4 space-y-4">
            <div className="flex gap-2">
              <button type="button" onClick={() => setFormat('excel')} className={`${CHOICE} ${format === 'excel' ? CHOSEN : OTHER}`}>
                <FileSpreadsheet className="w-4 h-4" />
                Excel
              </button>
              <button type="button" onClick={() => setFormat('pdf')} className={`${CHOICE} ${format === 'pdf' ? CHOSEN : OTHER}`}>
                <FileText className="w-4 h-4" />
                PDF
              </button>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm text-slate-700">
                {format === 'pdf' ? <FileText className="w-4 h-4 text-amber-500" /> : <FileSpreadsheet className="w-4 h-4 text-amber-500" />}
                <span className="font-medium">{format === 'pdf' ? 'PDF (.pdf)' : 'Excel (.xlsx)'}</span>
              </div>
              <div className="text-xs text-slate-500">
                {projectName ? <span>{projectName} · </span> : null}
                {count === 1 ? 'ליקוי אחד' : `${count} ליקויים`}
              </div>
              {format === 'pdf' && <div className="text-xs text-amber-600">כולל תמונות מוטמעות</div>}
            </div>

            {filterLabel ? (
              <div className="bg-amber-50 border border-amber-100 rounded-lg p-3">
                <div className="text-xs font-medium text-amber-700 mb-1">סינון פעיל:</div>
                <div className="text-xs text-amber-600">{filterLabel}</div>
              </div>
            ) : (
              <div className="text-xs text-slate-400 text-center">ייצוא כל הליקויים (ללא סינון)</div>
            )}
          </div>

          <div className="border-t border-slate-200 px-5 py-3 flex gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
              className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-300 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={run}
              disabled={busy}
              className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  מייצא...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  ייצוא
                </>
              )}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default TaskListExport;
