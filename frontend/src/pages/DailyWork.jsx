import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getDailyWork, submitWorkRange } from '../services/work';
import { downloadWeeklyExcel } from '../services/reports';
import WorkEntryForm from '../components/work/WorkEntryForm';
import WorkEntryList from '../components/work/WorkEntryList';
import { Calendar, Info, Download, Table, ArrowRight } from 'lucide-react';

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

  const handleSubmitDay = async () => {
    await submitWorkRange({ work_date: selectedDate });
  };

  useEffect(() => {
    loadEntries(selectedDate);
  }, [selectedDate]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Daily Work & Activity Log</h1>
          <p className="text-xs text-slate-500 mt-1">
            Log your daily calls, meetings, and activities. Everything is auto-saved to your cloud sheet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Download Saturday Weekly Excel for WhatsApp */}
          <button
            onClick={handleDownloadWeekly}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
            title="Download full weekly Excel sheet to share with Sir on WhatsApp"
          >
            <Download className="h-4 w-4" />
            <span>Download Weekly Excel (WhatsApp)</span>
          </button>

          {/* Date Selector */}
          <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-2xl border border-slate-200">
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

      {/* Saturday Weekly Sheet Banner */}
      <div className="bg-gradient-to-r from-amber-500/15 via-amber-400/10 to-transparent p-5 rounded-3xl border border-amber-300/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-amber-500 text-white rounded-2xl shadow-md shadow-amber-500/20 shrink-0">
            <Table className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Need the Full Google Sheet View for Saturday Submission?
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Review your entire Monday to Saturday sheet with all hourly slots and download the official WhatsApp Excel file.
            </p>
          </div>
        </div>

        <Link
          to="/weekly-sheet"
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md shadow-slate-900/20 transition-all shrink-0 cursor-pointer"
        >
          <span>Open Saturday Weekly Sheet</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Form to log activity */}
      <WorkEntryForm
        defaultDate={selectedDate}
        onEntryAdded={() => loadEntries(selectedDate)}
      />

      {/* Clean Compact List & Bottom Submit Button */}
      {loading ? (
        <div className="p-8 text-center text-slate-400 text-xs">Loading activities...</div>
      ) : (
        <WorkEntryList
          entries={entries}
          onRefresh={() => loadEntries(selectedDate)}
          onSubmitDay={handleSubmitDay}
        />
      )}
    </div>
  );
};

export default DailyWork;
