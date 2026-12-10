import React, { useState, useEffect, useMemo } from 'react';
import {
  getCorrectionRequests,
  createCorrectionRequest,
  getLeaveRequests,
  createLeaveRequest,
  deleteLeaveRequest,
  deleteCorrectionRequest,
  getWeeklyOffBalance
} from '../services/requests';
import { formatDate, formatCycleTitle } from '../utils/formatters';
import {
  Calendar,
  Clock,
  PlusCircle,
  CheckCircle2,
  CalendarCheck,
  Sun,
  Timer,
  Wrench,
  AlertCircle,
  Trash2,
  XCircle,
  Hourglass,
  MessageSquareText
} from 'lucide-react';

const REQUEST_CATEGORIES = [
  {
    id: 'full_day',
    title: 'Full Day Leave',
    subtitle: 'Casual, sick or planned',
    icon: Calendar,
    accent: 'text-purple-600 bg-purple-50 border-purple-200',
  },
  {
    id: 'half_day',
    title: 'Half Day',
    subtitle: 'Morning or afternoon',
    icon: Sun,
    accent: 'text-indigo-600 bg-indigo-50 border-indigo-200',
  },
  {
    id: 'permission',
    title: 'Permission (1–2h)',
    subtitle: 'Short personal break',
    icon: Timer,
    accent: 'text-cyan-600 bg-cyan-50 border-cyan-200',
  },
  {
    id: 'weekly_off',
    title: 'Weekly Off',
    subtitle: 'Pick your off day',
    icon: CalendarCheck,
    accent: 'text-sky-600 bg-sky-50 border-sky-200',
  },
  {
    id: 'correction',
    title: 'Punch Fix',
    subtitle: 'Missed or wrong punch',
    icon: Wrench,
    accent: 'text-amber-600 bg-amber-50 border-amber-200',
  },
];

const STATUS_STYLES = {
  approved: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
    label: 'Approved',
  },
  rejected: {
    pill: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: XCircle,
    label: 'Rejected',
  },
  pending: {
    pill: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: Hourglass,
    label: 'Pending Review',
  },
  expired: {
    pill: 'bg-slate-100 text-slate-600 border-slate-300',
    icon: Clock,
    label: 'Expired',
  },
};

export const Requests = () => {
  // Tab category: 'full_day' | 'half_day' | 'permission' | 'correction'
  const [category, setCategory] = useState('full_day');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'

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
  const [woBalance, setWoBalance] = useState(null);

  const loadWeeklyOffBalance = async (refDate = startDate) => {
    try {
      const bal = await getWeeklyOffBalance(refDate);
      setWoBalance(bal);
    } catch (err) {
      console.error('Error loading weekly off balance:', err);
    }
  };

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
    loadWeeklyOffBalance();
  }, []);

  useEffect(() => {
    if (category === 'weekly_off' && startDate) {
      loadWeeklyOffBalance(startDate);
    }
  }, [category, startDate]);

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
      loadWeeklyOffBalance(startDate);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to delete request.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);

    if (category !== 'weekly_off' && !reason.trim()) {
      setErrorMsg('Please specify a valid reason for this request.');
      return;
    }

    setSubmitting(true);
    try {
      if (category === 'full_day') {
        const isWeeklyOff = leaveSubtype === 'weekly_off';
        await createLeaveRequest({
          leave_type: isWeeklyOff ? 'weekly_off' : `full_day_${leaveSubtype}`,
          start_date: startDate,
          end_date: endDate || startDate,
          reason: isWeeklyOff
            ? `[WEEKLY OFF] ${reason.trim()}`
            : `[${leaveSubtype.toUpperCase()} LEAVE] ${reason.trim()}`,
        });
        setSubmitMsg(
          isWeeklyOff
            ? 'Weekly off request submitted to Admin for review!'
            : 'Full day leave request submitted to Admin for review!'
        );
      } else if (category === 'half_day') {
        const sessionLabel =
          halfDaySession === 'morning'
            ? 'First Half (9:00 AM - 1:30 PM)'
            : 'Second Half (1:30 PM - 6:00 PM)';
        await createLeaveRequest({
          leave_type: `half_day_${halfDaySession}`,
          start_date: startDate,
          end_date: startDate,
          reason: `[HALF DAY - ${sessionLabel}] ${reason.trim()}`,
        });
        setSubmitMsg('Half-day request submitted to Admin for review!');
      } else if (category === 'permission') {
        await createLeaveRequest({
          leave_type: 'permission',
          start_date: startDate,
          end_date: startDate,
          reason: `[PERMISSION: ${permFromTime} to ${permToTime}] ${reason.trim()}`,
        });
        setSubmitMsg('Permission request (1-2 hrs) submitted to Admin for review!');
      } else if (category === 'weekly_off') {
        await createLeaveRequest({
          leave_type: 'weekly_off',
          start_date: startDate,
          end_date: startDate,
          reason: reason.trim() ? `[WEEKLY OFF] ${reason.trim()}` : 'Weekly Off',
        });
        setSubmitMsg('Weekly Off approved automatically! (1 balance used)');
      } else if (category === 'correction') {
        await createCorrectionRequest({
          request_type: correctionType,
          target_date: startDate,
          requested_time: actualTime ? `${startDate}T${actualTime}:00+05:30` : null,
          reason: reason.trim(),
        });
        setSubmitMsg('Punch correction submitted to Admin for review!');
      }

      setReason('');
      setActualTime('');
      loadAllRequests();
      loadWeeklyOffBalance(startDate);
      setTimeout(() => setSubmitMsg(null), 4000);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Combine and sort all requests by date / created_at
  const combinedHistory = useMemo(() => {
    return [
      ...leaves.map((l) => ({
        id: l.id,
        kind: 'leave',
        leave_type: l.leave_type,
        dateDisplay:
          l.start_date === l.end_date
            ? formatDate(l.start_date)
            : `${formatDate(l.start_date)} – ${formatDate(l.end_date)}`,
        rawDate: l.start_date,
        reason: l.reason,
        status: (l.status || 'pending').toLowerCase(),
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
        status: (c.status || 'pending').toLowerCase(),
        notes: c.review_notes,
        createdAt: c.created_at,
      })),
    ].sort((a, b) => new Date(b.createdAt || b.rawDate) - new Date(a.createdAt || a.rawDate));
  }, [leaves, corrections]);

  const statusCounts = useMemo(() => {
    return combinedHistory.reduce(
      (acc, item) => {
        acc.all += 1;
        if (item.status === 'pending') acc.pending += 1;
        else if (item.status === 'approved') acc.approved += 1;
        else if (item.status === 'rejected') acc.rejected += 1;
        else if (item.status === 'expired') acc.expired += 1;
        return acc;
      },
      { all: 0, pending: 0, approved: 0, rejected: 0, expired: 0 }
    );
  }, [combinedHistory]);

  const filteredHistory = useMemo(() => {
    if (statusFilter === 'all') return combinedHistory;
    return combinedHistory.filter((item) => item.status === statusFilter);
  }, [combinedHistory, statusFilter]);

  const formatRequestTypeBadge = (item) => {
    if (item.kind === 'leave') {
      const lt = (item.leave_type || '').toLowerCase();
      if (lt.includes('weekly_off')) {
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
            <Calendar className="h-3 w-3" />
            Weekly Off
          </span>
        );
      }
      if (lt.includes('half')) {
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Sun className="h-3 w-3" />
            Half Day
          </span>
        );
      }
      if (lt.includes('permission')) {
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">
            <Timer className="h-3 w-3" />
            Permission
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          <Calendar className="h-3 w-3" />
          Full Day Leave
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <Wrench className="h-3 w-3" />
        Punch: {item.correction_type?.replace('_', ' ')}
      </span>
    );
  };

  // Calculate number of days for full day leave preview
  const fullDayCount = useMemo(() => {
    if (!startDate || !endDate) return 1;
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (isNaN(s) || isNaN(e) || e < s) return 1;
    return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  }, [startDate, endDate]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 mb-2">
            Employee Self-Service
          </span>
          <h1 className="text-xl font-black text-slate-900">Leaves, Permissions & Requests</h1>
          <p className="text-xs text-slate-500 mt-1">
            Select a request type below to apply for Full Day Leaves, Half Days, Short Permissions (1–2 hrs), or Punch Corrections.
          </p>
        </div>

        {/* Quick Summary Counters */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-200/80 text-center min-w-[76px]">
            <p className="text-lg font-black text-amber-700 leading-none">{statusCounts.pending}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 mt-1">Pending</p>
          </div>
          <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-center min-w-[76px]">
            <p className="text-lg font-black text-emerald-700 leading-none">{statusCounts.approved}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 mt-1">Approved</p>
          </div>
          <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-center min-w-[76px]">
            <p className="text-lg font-black text-slate-700 leading-none">{statusCounts.all}</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1">Total</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Application Form */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-solar-600" />
              <span>New Request Application</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">
              {category === 'weekly_off' ? 'Auto-Approved' : 'Sent to Admin'}
            </span>
          </div>

          {/* 4 Clear Category Cards */}
          <div className="grid grid-cols-2 gap-2.5 mb-5">
            {REQUEST_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isSelected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    setErrorMsg(null);
                  }}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                    isSelected
                      ? 'border-solar-500 bg-amber-50/60 ring-2 ring-amber-500/20 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className={`p-2 rounded-xl border shrink-0 ${cat.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className={`text-xs font-bold leading-tight ${isSelected ? 'text-slate-900' : 'text-slate-700'}`}>
                      {cat.title}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                      {cat.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {submitMsg && (
            <div className="mb-4 p-3.5 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-2xl border border-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{submitMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3.5 bg-rose-50 text-rose-700 text-xs font-medium rounded-2xl border border-rose-200 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* 1. Full Day Leave Fields */}
            {category === 'full_day' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Leave Type
                  </label>
                  <select
                    value={leaveSubtype}
                    onChange={(e) => setLeaveSubtype(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="casual">Casual Leave</option>
                    <option value="sick">Sick / Medical Leave</option>
                    <option value="personal">Planned Personal Leave</option>
                    <option value="weekly_off">Weekly Off (Flexible Off Day)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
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
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      To Date *
                    </label>
                    <input
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-purple-50/70 border border-purple-100 text-[11px] font-semibold text-purple-800 flex items-center justify-between">
                  <span>Selected Duration</span>
                  <span>{fullDayCount} {fullDayCount === 1 ? 'Day' : 'Days'}</span>
                </div>
              </>
            )}

            {/* 2. Half Day Fields */}
            {category === 'half_day' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Half-Day Session *
                  </label>
                  <select
                    value={halfDaySession}
                    onChange={(e) => setHalfDaySession(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="morning">First Half (Morning: 9:00 AM – 1:30 PM)</option>
                    <option value="afternoon">Second Half (Afternoon: 1:30 PM – 6:00 PM)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              </>
            )}

            {/* 3. Permission (1-2 Hours) Fields */}
            {category === 'permission' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      From Time (IST) *
                    </label>
                    <input
                      type="time"
                      required
                      value={permFromTime}
                      onChange={(e) => setPermFromTime(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      To Time (IST) *
                    </label>
                    <input
                      type="time"
                      required
                      value={permToTime}
                      onChange={(e) => setPermToTime(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 bg-cyan-50/60 border border-cyan-100 rounded-xl px-3 py-2">
                  Standard permission window: up to 1–2 hours for doctor visits, bank, or personal errands.
                </p>
              </>
            )}

            {/* 4. Weekly Off Fields */}
            {category === 'weekly_off' && (
              <div className="space-y-3">
                {woBalance && (
                  <div className="p-3 rounded-2xl bg-sky-50/80 border border-sky-200 text-[11px]">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700 mb-2">
                      {formatCycleTitle(woBalance.cycle_start, woBalance.cycle_end)}
                    </p>
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="bg-white rounded-xl py-1.5 px-1 border border-sky-100">
                        <p className="font-black text-slate-700">{woBalance.carried_forward}</p>
                        <p className="text-[9px] font-bold text-slate-400 uppercase">Carry Fwd</p>
                      </div>
                      <div className="bg-white rounded-xl py-1.5 px-1 border border-sky-100">
                        <p className="font-black text-slate-700">{woBalance.cycle_earned}</p>
                        <p className="text-[9px] font-bold text-slate-400 uppercase">Cycle Quota</p>
                      </div>
                      <div className="bg-white rounded-xl py-1.5 px-1 border border-sky-100">
                        <p className="font-black text-sky-700">{woBalance.used}</p>
                        <p className="text-[9px] font-bold text-sky-500 uppercase">Used</p>
                      </div>
                      <div className="bg-white rounded-xl py-1.5 px-1 border border-emerald-200">
                        <p className="font-black text-emerald-700">{woBalance.remaining}</p>
                        <p className="text-[9px] font-bold text-emerald-600 uppercase">Remaining</p>
                      </div>
                    </div>
                    <p className="text-[10px] text-sky-800 mt-2 font-medium">
                      Only 1 Weekly Off allowed per week (Mon–Sun). Unused week-offs save into Remaining Week Offs and carry forward.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Weekly Off Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                {woBalance && woBalance.remaining <= 0 && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                    0 Weekly Offs remaining for this cycle. Please apply under Full Day Leave instead.
                  </div>
                )}
              </div>
            )}

            {/* 5. Punch Correction Fields */}
            {category === 'correction' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Correction Type *
                  </label>
                  <select
                    value={correctionType}
                    onChange={(e) => setCorrectionType(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    <option value="check_in">Missed / Wrong Check-in Time</option>
                    <option value="check_out">Late Checkout (after 7:00 PM)</option>
                    <option value="lunch_out">Lunch Out Correction</option>
                    <option value="lunch_in">Lunch In Correction</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Actual Time (IST) *
                    </label>
                    <input
                      type="time"
                      required
                      value={actualTime}
                      onChange={(e) => setActualTime(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Common Reason Field (not needed for Weekly Off) */}
            {category !== 'weekly_off' && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Reason / Details *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Specify clear details for Admin (e.g. Doctor appointment, client site work, urgent errand)..."
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || (category === 'weekly_off' && woBalance && woBalance.remaining <= 0)}
              className="w-full py-3 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting
                ? 'Submitting...'
                : category === 'weekly_off'
                ? 'Take Weekly Off (Auto-Approve)'
                : 'Submit Request to Admin'}
            </button>
          </form>
        </div>

        {/* Right: Submitted Requests History */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-7">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-solar-600" />
                <span>My Submitted Requests ({filteredHistory.length})</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Track approval status and Admin's review notes
              </p>
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: `All (${statusCounts.all})` },
                { key: 'pending', label: `Pending (${statusCounts.pending})` },
                { key: 'approved', label: `Approved (${statusCounts.approved})` },
                { key: 'rejected', label: `Rejected (${statusCounts.rejected})` },
                { key: 'expired', label: `Expired (${statusCounts.expired})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    statusFilter === tab.key
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading requests...</div>
          ) : filteredHistory.length === 0 ? (
            <div className="py-12 text-center">
              <div className="mx-auto w-10 h-10 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                <CalendarCheck className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-slate-600">
                {statusFilter === 'all'
                  ? 'No requests submitted yet'
                  : `No ${statusFilter} requests`}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {statusFilter === 'all'
                  ? 'Use the form on the left to apply for leave, permission, or punch correction.'
                  : 'Try switching to "All" to view your other requests.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-2">
              {filteredHistory.map((item) => {
                const statusCfg = STATUS_STYLES[item.status] || STATUS_STYLES.pending;
                const StatusIcon = statusCfg.icon;
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="py-4 first:pt-2 last:pb-1 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/50 rounded-2xl px-2 -mx-2 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          {item.dateDisplay}
                        </span>
                        {formatRequestTypeBadge(item)}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusCfg.pill}`}
                        >
                          <StatusIcon className="h-3 w-3" />
                          {statusCfg.label}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed break-words">
                        {item.reason}
                      </p>

                      {item.notes && (
                        <div className="inline-flex items-start gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100/80 text-[11px] text-slate-600">
                          <MessageSquareText className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>
                            <strong className="text-slate-700">Admin's Note:</strong> {item.notes}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center sm:pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteRequest(item)}
                        disabled={deletingId === item.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                        title="Delete / cancel this request"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Requests;
