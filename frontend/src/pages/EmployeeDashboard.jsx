import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getTodayStatus } from '../services/attendance';
import { getWeeklyReport, downloadWeeklyExcel } from '../services/reports';
import { getDailyWork } from '../services/work';
import AttendancePunchWidget from '../components/attendance/AttendancePunchWidget';
import LunchPunchWidget from '../components/attendance/LunchPunchWidget';
import StatCard from '../components/common/StatCard';
import Modal from '../components/common/Modal';
import { createCorrectionRequest } from '../services/requests';
import {
  Calendar,
  Clock,
  Briefcase,
  Download,
  AlertCircle,
  CheckCircle2,
  PlusCircle,
  ExternalLink
} from 'lucide-react';

export const EmployeeDashboard = () => {
  const { user } = useAuth();
  const [todayStatus, setTodayStatus] = useState(null);
  const [weeklyData, setWeeklyData] = useState(null);
  const [todayWorkEntries, setTodayWorkEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [weeklyLoading, setWeeklyLoading] = useState(true);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [correctionType, setCorrectionType] = useState('check_in');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionTime, setCorrectionTime] = useState('');
  const [correctionMsg, setCorrectionMsg] = useState(null);

  const getLocalDateStr = () => {
    return new Date().toLocaleDateString('en-CA');
  };

  const loadTodayData = async () => {
    try {
      const status = await getTodayStatus();
      setTodayStatus(status);
    } catch (err) {
      console.error('Error fetching today status:', err);
    } finally {
      // Unblock the dashboard view immediately so user sees their punch widgets right away!
      setLoading(false);
    }

    // Load today's saved work entries so employee sees "hudlle meet" etc. right on the dashboard
    try {
      const todayDate = getLocalDateStr();
      const works = await getDailyWork({ work_date: todayDate });
      setTodayWorkEntries(works || []);
    } catch (err) {
      console.error('Error fetching today work entries:', err);
    }
  };

  const loadWeeklyData = async () => {
    setWeeklyLoading(true);
    try {
      const week = await getWeeklyReport();
      setWeeklyData(week);
    } catch (err) {
      console.error('Error fetching weekly data:', err);
    } finally {
      setWeeklyLoading(false);
    }
  };

  useEffect(() => {
    loadTodayData();
    loadWeeklyData();
  }, []);

  const handleDownloadWeekly = async () => {
    try {
      await downloadWeeklyExcel();
    } catch (err) {
      alert('Failed to download weekly Excel report.');
    }
  };

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    try {
      await createCorrectionRequest({
        request_type: correctionType,
        target_date: todayStatus?.work_date || getLocalDateStr(),
        requested_time: correctionTime ? `${todayStatus?.work_date || getLocalDateStr()}T${correctionTime}:00` : null,
        reason: correctionReason,
      });
      setCorrectionMsg('Correction request submitted for management review.');
      setCorrectionReason('');
      setCorrectionTime('');
      setTimeout(() => {
        setIsCorrectionOpen(false);
        setCorrectionMsg(null);
        loadTodayData();
      }, 1500);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to submit correction request.');
    }
  };

  if (loading && !todayStatus) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center p-8 text-center text-slate-500">
        <div className="h-8 w-8 border-4 border-solar-500 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-semibold text-slate-700">Connecting to MB Solar Hub Attendance System...</p>
        <p className="text-xs text-slate-400 mt-1">Loading your shift details and today's status...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-3xl p-6 sm:p-8 text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-md">
        <div>
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-solar-500/20 text-solar-300 border border-solar-500/30">
            MB Solar Hub Portal
          </span>
          <h1 className="text-2xl font-black mt-2">
            Welcome back, {user?.full_name}!
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Designation: <span className="font-semibold text-white">{user?.designation}</span> &nbsp;|&nbsp; ID: {user?.employee_id}
          </p>
        </div>

        {/* WhatsApp ready download button */}
        <button
          onClick={handleDownloadWeekly}
          className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition-all shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>Download Weekly Excel (WhatsApp)</span>
        </button>
      </div>

      {/* Week Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Scheduled Days"
          value={weeklyLoading ? '...' : (weeklyData?.scheduled_working_days ?? 6)}
          subtitle="This week"
          icon={Calendar}
          color="slate"
        />
        <StatCard
          title="Present Days"
          value={weeklyLoading ? '...' : (weeklyData?.present_days ?? 0)}
          subtitle="Completed shifts"
          icon={CheckCircle2}
          color="emerald"
        />
        <StatCard
          title="Late Arrivals"
          value={weeklyLoading ? '...' : (weeklyData?.late_days ?? 0)}
          subtitle="After 9:00 AM IST"
          icon={Clock}
          color="amber"
        />
        <StatCard
          title="Total Hours"
          value={weeklyLoading ? '...' : `${weeklyData?.total_work_hours || '0.00'} hrs`}
          subtitle="Working duration"
          icon={Briefcase}
          color="sky"
        />
      </div>

      {/* Unresolved correction banner */}
      {todayStatus?.has_unresolved_correction && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
          <span>
            You have a pending attendance correction request under management review for today.
          </span>
        </div>
      )}

      {/* Punch Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AttendancePunchWidget
          todayStatus={todayStatus}
          onRefresh={loadTodayData}
          onRequestCorrection={() => setIsCorrectionOpen(true)}
        />
        <LunchPunchWidget
          todayStatus={todayStatus}
          onRefresh={loadTodayData}
          onRequestCorrection={() => setIsCorrectionOpen(true)}
        />
      </div>

      {/* Today's Saved Work & Activity Log Widget */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-amber-600" />
              Today's Saved Work & Activities
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Activities logged into your MB Solar Hub Daily Activity Sheet for {todayStatus?.work_date || 'today'}
            </p>
          </div>
          <Link
            to="/work"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 transition-all shrink-0"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Open Daily Sheet & Add Work</span>
          </Link>
        </div>

        {todayWorkEntries.length === 0 ? (
          <div className="py-8 text-center text-slate-400">
            <p className="text-sm font-medium text-slate-600">No work activities recorded for today yet.</p>
            <p className="text-xs text-slate-400 mt-1">
              Click <b className="text-slate-600">Open Daily Sheet & Add Work</b> above to log your morning huddle, vendor calls, or meetings.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {todayWorkEntries.map((w) => (
              <div
                key={w.id}
                className="p-4 rounded-2xl border border-slate-100 bg-slate-50/70 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">{w.work_description}</p>
                    {w.is_submitted ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Submitted to Management
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        Saved in Daily Sheet (Draft)
                      </span>
                    )}
                  </div>
                  {w.work_details && (
                    <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-line bg-white/90 p-2.5 rounded-xl border border-slate-200/60">
                      {w.work_details}
                    </p>
                  )}
                  {(w.start_time || w.end_time) && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mt-2">
                      <Clock className="h-3.5 w-3.5 text-amber-600" />
                      <span>Time Slot: {w.start_time || '--'} to {w.end_time || '--'}</span>
                    </div>
                  )}
                </div>
                <Link
                  to="/work"
                  className="inline-flex items-center gap-1 text-xs font-bold text-solar-600 hover:text-solar-700 shrink-0 self-start sm:self-center"
                >
                  <span>Edit in Sheet</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Correction Request Modal */}
      <Modal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        title="Submit Attendance Correction"
      >
        {correctionMsg ? (
          <div className="p-4 bg-emerald-50 text-emerald-800 text-xs rounded-xl font-bold flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {correctionMsg}
          </div>
        ) : (
          <form onSubmit={handleCorrectionSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-700 mb-1">
                Correction Type
              </label>
              <select
                value={correctionType}
                onChange={(e) => setCorrectionType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="check_in">Late Check-in (after 10:00 AM)</option>
                <option value="check_out">Late Checkout (after 7:00 PM)</option>
                <option value="lunch_out">Lunch Out Correction</option>
                <option value="lunch_in">Lunch In Correction</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-700 mb-1">
                Actual Time (IST)
              </label>
              <input
                type="time"
                required
                value={correctionTime}
                onChange={(e) => setCorrectionTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-700 mb-1">
                Reason for Delay / Correction *
              </label>
              <textarea
                required
                rows={3}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Explain the reason (e.g. Vendor site visit, technical connectivity, client meeting)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCorrectionOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-solar-500 text-white font-bold"
              >
                Submit Request
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default EmployeeDashboard;
