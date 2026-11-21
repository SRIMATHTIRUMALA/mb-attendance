import React, { useState } from 'react';
import { PlusCircle, Clock, CheckCircle2 } from 'lucide-react';
import { createDailyWork } from '../../services/work';

const TIME_SLOTS = [
  { label: 'Select Time Slot (Optional)', start: '', end: '' },
  { label: '9:00 AM - 10:00 AM', start: '09:00', end: '10:00' },
  { label: '10:00 AM - 11:00 AM', start: '10:00', end: '11:00' },
  { label: '11:00 AM - 12:00 PM', start: '11:00', end: '12:00' },
  { label: '12:00 PM - 1:00 PM', start: '12:00', end: '13:00' },
  { label: '2:00 PM - 3:00 PM', start: '14:00', end: '15:00' },
  { label: '3:00 PM - 4:00 PM', start: '15:00', end: '16:00' },
  { label: '4:00 PM - 5:00 PM', start: '16:00', end: '17:00' },
  { label: '5:00 PM - 6:00 PM', start: '17:00', end: '18:00' },
];

export const WorkEntryForm = ({ onEntryAdded, defaultDate }) => {
  const [selectedSlot, setSelectedSlot] = useState('');
  const [description, setDescription] = useState('');
  const [details, setDetails] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const handleSlotSelect = (e) => {
    const val = e.target.value;
    setSelectedSlot(val);
    const found = TIME_SLOTS.find((s) => s.label === val);
    if (found && found.start) {
      setStartTime(found.start);
      setEndTime(found.end);
    }
  };

  const getLocalDateStr = () => {
    return new Date().toLocaleDateString('en-CA');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('Please provide a work activity description.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    const savedDesc = description.trim();
    try {
      await createDailyWork({
        work_date: defaultDate || getLocalDateStr(),
        work_description: savedDesc,
        work_details: details.trim() || null,
        start_time: startTime || null,
        end_time: endTime || null,
        is_submitted: false,
      });

      setDescription('');
      setDetails('');
      setStartTime('');
      setEndTime('');
      setSelectedSlot('');
      setSuccessMsg(`"${savedDesc}" saved successfully! See your entry in Today's Logged Activities below.`);
      setTimeout(() => setSuccessMsg(null), 5000);
      onEntryAdded();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save daily work entry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 mb-6">
      <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
        <PlusCircle className="h-5 w-5 text-amber-600" />
        Log Activity / Work Item
      </h3>

      {error && (
        <div className="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="space-y-4">
        {/* Quick Time Slot Selector matching Google Sheet */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-600" />
            Quick Time Slot (as in MB Solar Hub Activity Sheet)
          </label>
          <select
            value={selectedSlot}
            onChange={handleSlotSelect}
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          >
            {TIME_SLOTS.map((s) => (
              <option key={s.label} value={s.label}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
            Work Description *
          </label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Huddle meet with team, or Called vendors in given district, or Downloaded colleges list..."
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
            Work Details / Feedback / Metrics (Optional)
          </label>
          <textarea
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="e.g. Sent messages and did calls to vendors(33) in the district. Did one vendor onboard (Green tech solar services) - vijayawada"
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Start Time (Optional)
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3.5 py-2 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              End Time (Optional)
            </label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3.5 py-2 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-sm shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            {loading ? 'Saving Entry...' : 'Save Activity to Daily Sheet'}
          </button>
        </div>
      </div>
    </form>
  );
};

export default WorkEntryForm;
