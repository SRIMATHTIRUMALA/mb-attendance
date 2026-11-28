import React, { useState, useEffect } from 'react';
import {
  getCorrectionRequests,
  createCorrectionRequest,
  getLeaveRequests,
  createLeaveRequest,
  deleteLeaveRequest,
  deleteCorrectionRequest
} from '../services/requests';
import StatusBadge from '../components/common/StatusBadge';
import { formatDate } from '../utils/formatters';
import {
  Calendar,
  Clock,
  PlusCircle,
  CheckCircle2,
  CalendarCheck,
  Sun,
  ShieldCheck,
  AlertCircle,
  Trash2
} from 'lucide-react';

export const Requests = () => {
  // Tab category: 'full_day' | 'half_day' | 'permission' | 'correction'
  const [category, setCategory] = useState('full_day');

  // Unified requests state
  const [corrections, setCorrections] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const todayStr = new Date().toLocaleDateString('en-CA');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [leaveSubtype, setLeaveSubtype] = useState('casual'); // 'casual', 'sick', 'personal'
  const [halfDaySession, setHalfDaySession] = useState('morning'); // 'morning', 'afternoon'
  const [permFromTime, setPermFromTime] = useState('09:00');
  const [permToTime, setPermToTime] = useState('11:00');
  const [correctionType, setCorrectionType] = useState('check_in');
  const [actualTime, setActualTime] = useState('');
  const [reason, setReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [submitMsg, setSubmitMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadAllRequests = async () => {
    setLoading(true);
    try {
      const [corrData, leaveData] = await Promise.all([
        getCorrectionRequests(),
        getLeaveRequests(),
      ]);
      setCorrections(corrData || []);
      setLeaves(leaveData || []);
    } catch (err) {
      console.error('Error loading employee requests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllRequests();
  }, []);

  const handleDeleteRequest = async (item) => {
    const typeLabel = item.kind === 'leave' ? 'leave/permission' : 'punch correction';
    if (!window.confirm(`Are you sure you want to delete this ${typeLabel} request for ${item.dateDisplay}?`)) {
      return;
    }
    setDeletingId(item.id);
    setErrorMsg(null);
    try {
      if (item.kind === 'leave') {
        await deleteLeaveRequest(item.id);
      } else {
        await deleteCorrectionRequest(item.id);
      }
      setSubmitMsg('Request deleted successfully.');
      setTimeout(() => setSubmitMsg(null), 3500);
      loadAllRequests();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to delete request.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!reason.trim()) {
      setErrorMsg('Please specify a valid reason for this request.');
      return;
    }

    setSubmitting(true);
    try {
      if (category === 'full_day') {
        await createLeaveRequest({
          leave_type: `full_day_${leaveSubtype}`,
          start_date: startDate,
          end_date: endDate || startDate,
          reason: `[${leaveSubtype.toUpperCase()} LEAVE] ${reason.trim()}`,
        });
        setSubmitMsg('Full day leave request submitted to Sir for review!');
      } else if (category === 'half_day') {
        const sessionLabel = halfDaySession === 'morning' ? 'First Half (9:00 AM - 1:30 PM)' : 'Second Half (1:30 PM - 6:00 PM)';
        await createLeaveRequest({
          leave_type: `half_day_${halfDaySession}`,
          start_date: startDate,
          end_date: startDate,
          reason: `[HALF DAY - ${sessionLabel}] ${reason.trim()}`,
        });
        setSubmitMsg('Half-day request submitted to Sir for review!');
      } else if (category === 'permission') {
        await createLeaveRequest({
          leave_type: 'permission',
          start_date: startDate,
          end_date: startDate,
          reason: `[PERMISSION: ${permFromTime} to ${permToTime}] ${reason.trim()}`,
        });
        setSubmitMsg('Permission request (1-2 hrs) submitted to Sir for review!');
      } else if (category === 'correction') {
        await createCorrectionRequest({
          request_type: correctionType,
          target_date: startDate,
          requested_time: actualTime ? `${startDate}T${actualTime}:00+05:30` : null,
          reason: reason.trim(),
        });
        setSubmitMsg('Punch correction submitted to Sir for review!');
      }

      setReason('');
      setActualTime('');
      loadAllRequests();
      setTimeout(() => setSubmitMsg(null), 4000);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Combine and sort all requests by date / created_at
  const combinedHistory = [
    ...leaves.map((l) => ({
      id: l.id,
      kind: 'leave',
      leave_type: l.leave_type,
      dateDisplay: l.start_date === l.end_date ? formatDate(l.start_date) : `${formatDate(l.start_date)} to ${formatDate(l.end_date)}`,
      rawDate: l.start_date,
      reason: l.reason,
      status: l.status,
      notes: l.review_notes,
      createdAt: l.created_at,
    })),
    ...corrections.map((c) => ({
      id: c.id,
      kind: 'correction',
      correction_type: c.request_type,
      dateDisplay: formatDate(c.target_date),
      rawDate: c.target_date,
      reason: c.reason,
      status: c.status,
      notes: c.review_notes,
      createdAt: c.created_at,
    })),
  ].sort((a, b) => new Date(b.createdAt || b.rawDate) - new Date(a.createdAt || a.rawDate));

  const formatRequestTypeBadge = (item) => {
    if (item.kind === 'leave') {
      const lt = (item.leave_type || '').toLowerCase();
      if (lt.includes('half')) {
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Half Day</span>;
      }
      if (lt.includes('permission')) {
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">Permission</span>;
      }
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">Full Day Leave</span>;
    }
    return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">Punch: {item.correction_type?.replace('_', ' ')}</span>;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-black text-slate-900">Leaves, Permissions & Requests</h1>
        <p className="text-xs text-slate-500 mt-1">
          Apply for Full Day Leaves, 1-2 Hours Permissions, Half Days, or Punch Corrections for Sir's review.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Application Form */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-1">
          <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-solar-600" />
            <span>New Request Application</span>
          </h3>

          {/* Category Selector Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl mb-5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => { setCategory('full_day'); setErrorMsg(null); }}
              className={`py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                category === 'full_day'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              🏖️ Full Day
            </button>
            <button
              type="button"
              onClick={() => { setCategory('half_day'); setErrorMsg(null); }}
              className={`py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                category === 'half_day'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              🌗 Half Day
            </button>
            <button
              type="button"
              onClick={() => { setCategory('permission'); setErrorMsg(null); }}
              className={`py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                category === 'permission'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              ⏱️ Permission (1-2h)
            </button>
            <button
              type="button"
              onClick={() => { setCategory('correction'); setErrorMsg(null); }}
              className={`py-2 px-2.5 rounded-xl transition-all cursor-pointer ${
                category === 'correction'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              🕒 Punch Fix
            </button>
          </div>

          {submitMsg && (
            <div className="mb-4 p-3.5 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-2xl border border-emerald-200 flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{submitMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 bg-rose-50 text-rose-700 text-xs rounded-2xl border border-rose-200 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* 1. Full Day Leave Fields */}
            {category === 'full_day' && (
              <>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Leave Type
                  </label>
                  <select
                    value={leaveSubtype}
                    onChange={(e) => setLeaveSubtype(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="casual">Casual Leave</option>
                    <option value="sick">Sick / Medical Leave</option>
                    <option value="personal">Planned Personal Leave</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                      From Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (e.target.value > endDate) setEndDate(e.target.value);
                      }}
                      className="w-full px-3 py-2 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                      To Date *
                    </label>
                    <input
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>
              </>
            )}

            {/* 2. Half Day Fields */}
            {category === 'half_day' && (
              <>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Half-Day Session *
                  </label>
                  <select
                    value={halfDaySession}
                    onChange={(e) => setHalfDaySession(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="morning">First Half (Morning: 9:00 AM - 1:30 PM)</option>
                    <option value="afternoon">Second Half (Afternoon: 1:30 PM - 6:00 PM)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              </>
            )}

            {/* 3. Permission (1-2 Hours) Fields */}
            {category === 'permission' && (
              <>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                      From Time (IST) *
                    </label>
                    <input
                      type="time"
                      required
                      value={permFromTime}
                      onChange={(e) => setPermFromTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                      To Time (IST) *
                    </label>
                    <input
                      type="time"
                      required
                      value={permToTime}
                      onChange={(e) => setPermToTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">
                  Standard permission window: up to 1-2 hours for doctor visits, bank, or personal errands.
                </p>
              </>
            )}

            {/* 4. Punch Correction Fields */}
            {category === 'correction' && (
              <>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Correction Type *
                  </label>
                  <select
                    value={correctionType}
                    onChange={(e) => setCorrectionType(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="check_in">Late Check-in (after 10:00 AM)</option>
                    <option value="check_out">Late Checkout (after 7:00 PM)</option>
                    <option value="lunch_out">Lunch Out Correction</option>
                    <option value="lunch_in">Lunch In Correction</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Actual Time (IST) *
                  </label>
                  <input
                    type="time"
                    required
                    value={actualTime}
                    onChange={(e) => setActualTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              </>
            )}

            {/* Common Reason Field */}
            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Reason *
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Specify details for Sir (e.g. Doctor appointment, client site work, urgent errand)..."
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting ? 'Submitting to Sir...' : 'Submit to Sir'}
            </button>
          </form>
        </div>

        {/* Requests History List */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-solar-600" />
              <span>My Submitted Requests ({combinedHistory.length})</span>
            </h3>
            <span className="text-[11px] text-slate-400">Reviewed by Sir</span>
          </div>

          {loading ? (
            <p className="text-xs text-slate-400 py-6 text-center">Loading requests...</p>
          ) : combinedHistory.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              No leave, permission, or correction requests submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Details / Reason</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Sir's Notes</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {combinedHistory.map((item) => (
                    <tr key={`${item.kind}-${item.id}`} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {item.dateDisplay}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatRequestTypeBadge(item)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">
                        {item.reason}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-500 italic">
                        {item.notes || '--'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDeleteRequest(item)}
                          disabled={deletingId === item.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                          title="Delete / cancel this request"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Requests;
