import React, { useState } from 'react';
import { LogIn, LogOut, AlertCircle, CheckCircle2, Clock, MapPin } from 'lucide-react';
import { checkIn, checkOut } from '../../services/attendance';
import { formatTime } from '../../utils/formatters';

const getBrowserCoordinates = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Your browser does not support GPS location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) => {
        if (err.code === 1) {
          reject(new Error('Location permission denied. Please allow Location access in your browser to punch at the office.'));
        } else {
          reject(new Error('Could not get your GPS location. Please turn on Location/GPS and try again.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });

export const AttendancePunchWidget = ({ todayStatus, onRefresh, onRequestCorrection }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const att = todayStatus?.attendance;
  const isCheckedIn = !!att?.check_in_time;
  const isCheckedOut = !!att?.check_out_time;
  const canCheckIn = todayStatus?.can_check_in;
  const leaveCtx = todayStatus?.day_leave_context;
  const isFullDayOff = !!leaveCtx?.is_full_day_off;
  const isMorningHalfOff = leaveCtx?.off_kind === 'half_day_morning';
  const isPermission = leaveCtx?.off_kind === 'permission';

  const geofenceEnabled = !!todayStatus?.geofence_enabled;

  const handleCheckIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const coords = geofenceEnabled ? await getBrowserCoordinates() : null;
      await checkIn(coords);
      onRefresh();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to record check-in.';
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

  const handleCheckOut = async () => {
    setLoading(true);
    setError(null);
    try {
      const coords = geofenceEnabled ? await getBrowserCoordinates() : null;
      await checkOut(coords);
      onRefresh();
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to record check-out.';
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
          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
            <span>Shift: 9:00 AM – 6:00 PM IST (MB Solar Hub Office)</span>
            {geofenceEnabled && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                <MapPin className="h-3 w-3" />
                Office GPS Lock
              </span>
            )}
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
            {att.status}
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
      {todayStatus?.testing_mode && !isFullDayOff && (
        <div className="mt-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            <b>Attendance Window is OPEN for Testing:</b> You can punch Check In and Check Out right now!
          </span>
        </div>
      )}

      {/* Notice if on approved full-day leave / weekly off / holiday */}
      {isFullDayOff && (
        <div className="mt-4 p-3.5 rounded-2xl bg-purple-50 border border-purple-200 text-purple-900 text-xs flex items-start gap-2">
          <AlertCircle className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {leaveCtx.off_kind === 'weekly_off'
                ? 'Approved Weekly Off Today'
                : leaveCtx.off_kind === 'holiday'
                ? `Holiday Today: ${leaveCtx.reason || 'Company Holiday'}`
                : 'Approved Full-Day Leave Today'}
            </p>
            <p className="text-purple-800 mt-0.5">
              Attendance check-in and daily activity logging are disabled for today.
            </p>
          </div>
        </div>
      )}

      {/* Notice if on morning half-day leave */}
      {!isFullDayOff && !isCheckedIn && isMorningHalfOff && (
        <div className="mt-4 p-3 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs flex items-start gap-2">
          <Clock className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Morning Half-Day Leave Approved (9:00 AM – 1:30 PM)</p>
            <p className="text-indigo-800 mt-0.5">
              {canCheckIn
                ? 'Afternoon check-in is open now. On-time until 1:30 PM IST.'
                : 'Afternoon shift check-in opens at 1:00 PM IST.'}
            </p>
          </div>
        </div>
      )}

      {/* Notice if approved 1-2h permission */}
      {!isFullDayOff && isPermission && (
        <div className="mt-4 p-3 rounded-2xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs flex items-center gap-2 font-medium">
          <Clock className="h-4 w-4 text-cyan-600 shrink-0" />
          <span>
            <b>Approved Permission ({leaveCtx.permission_start || '--'} – {leaveCtx.permission_end || '--'}):</b> Check-in is open for your working hours.
          </span>
        </div>
      )}

      {/* Notice if before 8:45 AM window and not checked in */}
      {!isFullDayOff && !isMorningHalfOff && !isCheckedIn && !canCheckIn && !todayStatus?.testing_mode && (
        <div className="mt-4 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
          <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Check-in opens at 8:45 AM IST.</p>
            <p className="text-amber-800 mt-0.5">
              You can punch Check In anytime from 8:45 AM onwards (arrivals after 9:00 AM are marked Late).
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
          <p className="text-[11px] text-slate-500 mt-1">Opens 8:45 AM • On-time until 9:00 AM</p>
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
            disabled={loading || isFullDayOff || (isMorningHalfOff && !canCheckIn)}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-sm shadow-md shadow-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            {loading
              ? 'Processing...'
              : isFullDayOff
              ? 'Check-In Disabled (On Leave / Off)'
              : isMorningHalfOff && !canCheckIn
              ? 'Check-In Opens at 1:00 PM'
              : 'Punch Check In'}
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
