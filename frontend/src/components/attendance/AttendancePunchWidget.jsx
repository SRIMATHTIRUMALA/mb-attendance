import React, { useState } from 'react';
import { LogIn, LogOut, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { checkIn, checkOut } from '../../services/attendance';
import { formatTime } from '../../utils/formatters';

export const AttendancePunchWidget = ({ todayStatus, onRefresh, onRequestCorrection }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const att = todayStatus?.attendance;
  const isCheckedIn = !!att?.check_in_time;
  const isCheckedOut = !!att?.check_out_time;
  const canCheckIn = todayStatus?.can_check_in;

  const handleCheckIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await checkIn();
      onRefresh();
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to record check-in.';
      setError(msg);
      if (msg.includes('Correction Request') || msg.includes('window closed') || !canCheckIn) {
        // Automatically open the correction modal to make it effortless for the employee!
        setTimeout(() => {
          onRequestCorrection();
        }, 600);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setLoading(true);
    setError(null);
    try {
      await checkOut();
      onRefresh();
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to record check-out.';
      setError(msg);
      if (msg.includes('Correction Request') || msg.includes('window closed')) {
        setTimeout(() => {
          onRequestCorrection();
        }, 600);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 overflow-hidden">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-5 w-5 text-solar-600" />
            Office Attendance Punch
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shift: 9:00 AM – 6:00 PM IST (MB Solar Hub Office)
          </p>
        </div>
        {att?.status && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
              att.status === 'present'
                ? 'bg-emerald-100 text-emerald-800'
                : att.status === 'late'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {att.status} {att.late_minutes > 0 ? `(${att.late_minutes}m late)` : ''}
          </span>
        )}
      </div>

      {error && (
        <div className="mt-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">{error}</p>
            <button
              onClick={onRequestCorrection}
              className="mt-1.5 inline-flex items-center text-xs font-bold underline hover:text-rose-900"
            >
              Click here to submit an Attendance Correction Request &rarr;
            </button>
          </div>
        </div>
      )}

      {/* Notice if testing mode is active */}
      {todayStatus?.testing_mode && (
        <div className="mt-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            <b>Attendance Window is OPEN for Testing:</b> You can punch Check In and Check Out right now!
          </span>
        </div>
      )}

      {/* Notice if after 10:00 AM window and not checked in */}
      {!isCheckedIn && !canCheckIn && !todayStatus?.testing_mode && (
        <div className="mt-4 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Standard morning check-in window (8:45 AM – 10:00 AM) has passed.</p>
            <p className="text-amber-800 mt-0.5">
              Click <b className="text-amber-900 font-bold">Punch Check In</b> below or <b>Submit Correction</b> to record your late arrival for approval.
            </p>
          </div>
        </div>
      )}

      {/* Punch status grid */}
      <div className="grid grid-cols-2 gap-4 my-6">
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Check In</p>
          <p className="text-xl font-black text-slate-900 mt-1">
            {isCheckedIn ? formatTime(att.check_in_time) : '--:--'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Normal Window: 8:45 AM – 10:00 AM</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Check Out</p>
          <p className="text-xl font-black text-slate-900 mt-1">
            {isCheckedOut ? formatTime(att.check_out_time) : '--:--'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Normal Window: 6:00 PM – 7:00 PM</p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex flex-col sm:flex-row gap-3">
        {!isCheckedIn ? (
          <button
            onClick={handleCheckIn}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-sm shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Processing...' : (canCheckIn ? 'Punch Check In' : 'Punch Check In (Late Arrival)')}
          </button>
        ) : !isCheckedOut ? (
          <button
            onClick={handleCheckOut}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-md shadow-slate-900/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            {loading ? 'Processing...' : 'Punch Check Out'}
          </button>
        ) : (
          <div className="flex-1 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-center text-xs font-bold text-emerald-800 flex items-center justify-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Attendance completed for today! (Hours: {att.work_hours || '--'})
          </div>
        )}

        <button
          onClick={onRequestCorrection}
          className="px-4 py-3 rounded-2xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors cursor-pointer"
        >
          Submit Correction
        </button>
      </div>
    </div>
  );
};

export default AttendancePunchWidget;
