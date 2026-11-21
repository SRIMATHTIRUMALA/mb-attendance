import React, { useState, useEffect } from 'react';
import { getDailyWork } from '../services/work';
import { downloadWeeklyExcel } from '../services/reports';
import WorkEntryForm from '../components/work/WorkEntryForm';
import WorkEntryList from '../components/work/WorkEntryList';
import { Calendar, Info, Download } from 'lucide-react';

export const DailyWork = () => {
  const [selectedDate, setSelectedDate] = useState(
    new Date().toLocaleDateString('en-CA')
  );
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadEntries = async (dateVal) => {
    setLoading(true);
    try {
      const data = await getDailyWork({ work_date: dateVal });
      setEntries(data);
    } catch (err) {
      console.error('Error loading daily work:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadWeekly = async () => {
    try {
      await downloadWeeklyExcel();
    } catch (err) {
      alert('Failed to download weekly Excel report.');
    }
  };

  useEffect(() => {
    loadEntries(selectedDate);
  }, [selectedDate]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Daily Work & Activity Log</h1>
          <p className="text-xs text-slate-500 mt-1">
            Log your daily calls, client follow-ups, or technical activities without separate Excel sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Download Saturday Weekly Excel for WhatsApp */}
          <button
            onClick={handleDownloadWeekly}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
            title="Download full weekly Excel sheet to share with Sir on WhatsApp"
          >
            <Download className="h-4 w-4" />
            <span>Download Weekly Excel (WhatsApp)</span>
          </button>

          {/* Date Selector */}
          <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200">
            <Calendar className="h-4 w-4 text-solar-600" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-xs font-bold text-slate-700 bg-transparent focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2.5">
        <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-amber-950">How Daily & Weekly Work Logging Works at MB Solar Hub:</p>
          <ul className="list-disc list-inside space-y-0.5 text-amber-800">
            <li><b>During the Day:</b> Add tasks slot-by-slot as they happen, or enter all tasks at the end of the day. Every click of <i>Save Activity</i> immediately saves your work to the database.</li>
            <li><b>End of Day:</b> You can click <i>Submit Day's Activities</i> before checkout to lock in your daily tasks.</li>
            <li><b>Saturday (Weekly Submission):</b> Click <b>Download Weekly Excel (WhatsApp)</b> above to get your complete weekly activity sheet (formatted exactly like the Google Sheet) ready to forward to Sir!</li>
          </ul>
        </div>
      </div>

      <WorkEntryForm
        defaultDate={selectedDate}
        onEntryAdded={() => loadEntries(selectedDate)}
      />

      {loading ? (
        <div className="p-8 text-center text-slate-400 text-xs">Loading activities...</div>
      ) : (
        <WorkEntryList
          entries={entries}
          onRefresh={() => loadEntries(selectedDate)}
        />
      )}
    </div>
  );
};

export default DailyWork;
