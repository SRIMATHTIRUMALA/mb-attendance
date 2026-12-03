import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDashboardSummary, downloadAttendanceExcel } from '../../services/reports';
import { getEmployees } from '../../services/employees';
import { getGeofenceSettings, updateGeofenceSettings } from '../../services/attendance';
import StatusBadge from '../../components/common/StatusBadge';
import { formatDate, formatTime } from '../../utils/formatters';
import {
  Users,
  CheckCircle2,
  Clock,
  Calendar,
  AlertTriangle,
  Download,
  Search,
  RefreshCw,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ExternalLink,
  Table,
  MapPin
} from 'lucide-react';

const getInitials = (name) => {
  if (!name) return 'EM';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const getAvatarBg = (name) => {
  const styles = [
    'bg-amber-100 text-amber-900 border-amber-300',
    'bg-blue-100 text-blue-900 border-blue-300',
    'bg-emerald-100 text-emerald-900 border-emerald-300',
    'bg-purple-100 text-purple-900 border-purple-300',
    'bg-rose-100 text-rose-900 border-rose-300',
    'bg-indigo-100 text-indigo-900 border-indigo-300',
    'bg-cyan-100 text-cyan-900 border-cyan-300',
  ];
  if (!name) return styles[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return styles[Math.abs(hash) % styles.length];
};

export const AdminDashboard = () => {
  // Current date in IST format YYYY-MM-DD
  const getTodayStr = () => {
    const now = new Date();
    return now.toLocaleDateString('en-CA');
  };

  const todayStr = getTodayStr();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [searchRoster, setSearchRoster] = useState('');
  const [rosterFilter, setRosterFilter] = useState('all'); // all | present | late | leave | not_in
  const [geoConfig, setGeoConfig] = useState({ enabled: false, latitude: null, longitude: null, radius_meters: 150 });
  const [geoSaving, setGeoSaving] = useState(false);
  const [geoMsg, setGeoMsg] = useState(null);
  const navigate = useNavigate();

  const isViewingToday = selectedDate === todayStr;

  const loadDashboard = async (targetDate = selectedDate) => {
    setLoading(true);
    try {
      const [sumData, empData] = await Promise.all([
        getDashboardSummary(targetDate),
        getEmployees(),
      ]);
      setSummary(sumData);
      const staffOnly = (empData || []).filter((e) => e.role !== 'admin');
      setEmployees(staffOnly.length > 0 ? staffOnly : empData);
    } catch (err) {
      console.error('Error loading dashboard summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    getGeofenceSettings().then(setGeoConfig).catch(() => {});
  }, []);

  const handleSetOfficeHere = () => {
    if (!navigator.geolocation) {
      alert('Your browser does not support GPS location.');
      return;
    }
    setGeoSaving(true);
    setGeoMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const updated = await updateGeofenceSettings({
            enabled: true,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            radius_meters: geoConfig.radius_meters || 150,
          });
          setGeoConfig(updated);
          setGeoMsg('Office GPS location saved & enabled! Employees can now punch only at the office.');
          setTimeout(() => setGeoMsg(null), 5000);
        } catch (err) {
          alert(err.response?.data?.detail || 'Failed to save office location.');
        } finally {
          setGeoSaving(false);
        }
      },
      () => {
        setGeoSaving(false);
        alert('Please allow Location access in your browser while standing at the office.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleToggleGeo = async (nextEnabled) => {
    setGeoSaving(true);
    setGeoMsg(null);
    try {
      const updated = await updateGeofenceSettings({ ...geoConfig, enabled: nextEnabled });
      setGeoConfig(updated);
      setGeoMsg(nextEnabled ? 'Office GPS Lock turned ON.' : 'Office GPS Lock turned OFF.');
      setTimeout(() => setGeoMsg(null), 4000);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update Office GPS Lock.');
    } finally {
      setGeoSaving(false);
    }
  };

  const handleRadiusChange = async (newRadius) => {
    setGeoSaving(true);
    try {
      const updated = await updateGeofenceSettings({ ...geoConfig, radius_meters: Number(newRadius) });
      setGeoConfig(updated);
    } catch (err) {
      alert('Failed to update radius.');
    } finally {
      setGeoSaving(false);
    }
  };

  const handleShiftDate = (days) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toLocaleDateString('en-CA'));
  };

  const handleDownloadExcel = async () => {
    setDownloading(true);
    try {
      await downloadAttendanceExcel();
    } catch (err) {
      alert('Failed to download attendance Excel report.');
    } finally {
      setDownloading(false);
    }
  };

  // Compile full roster for selected date (punched + unpunched staff)
  const fullRoster = useMemo(() => {
    if (!summary) return [];
    const rosterList = summary.today_roster || [];
    const punchedIds = new Set(rosterList.map((r) => r.employee_id));

    // Combine with employees who have not punched on this date
    const unpunched = employees
      .filter((emp) => !punchedIds.has(emp.id))
      .map((emp) => ({
        id: `unpunched-${emp.id}`,
        employee_id: emp.id,
        employee_name: emp.full_name,
        employee_code: emp.employee_id,
        designation: emp.designation,
        status: 'not_checked_in',
        check_in_time: null,
        check_out_time: null,
        late_minutes: 0,
        check_in_mode: 'pending',
      }));

    return [...rosterList, ...unpunched];
  }, [summary, employees]);

  // Filter roster by search & status
  const filteredRoster = useMemo(() => {
    return fullRoster.filter((r) => {
      const s = (r.status || '').toLowerCase();
      if (rosterFilter === 'present' && s !== 'present' && s !== 'late' && s !== 'half_day') return false;
      if (rosterFilter === 'late' && s !== 'late') return false;
      if (rosterFilter === 'leave' && s !== 'on_leave') return false;
      if (rosterFilter === 'not_in' && s !== 'not_checked_in') return false;

      if (searchRoster.trim()) {
        const q = searchRoster.toLowerCase();
        const name = (r.employee_name || '').toLowerCase();
        const code = (r.employee_code || '').toLowerCase();
        const desig = (r.designation || '').toLowerCase();
        if (!name.includes(q) && !code.includes(q) && !desig.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [fullRoster, rosterFilter, searchRoster]);

  const totalStaff = summary?.total_employees || employees.length || 0;
  const presentCount = summary?.present_count || 0;
  const lateCount = summary?.late_count || 0;
  const leaveCount = summary?.on_leave_count || 0;
  const notCheckedIn = summary?.not_checked_in ?? Math.max(0, totalStaff - presentCount - leaveCount);
  const pendingApprovals = summary?.pending_approvals_total || (summary?.pending_corrections_count || 0) + (summary?.pending_leaves_count || 0);

  const presentPercent = totalStaff > 0 ? Math.round((presentCount / totalStaff) * 100) : 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Executive Welcome Banner with Date Navigator */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 rounded-3xl p-6 sm:p-7 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-solar-500 text-white shadow-sm shadow-amber-500/30 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Management Control Portal
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-slate-300 border border-white/10">
                Active Staff: {totalStaff} Employees
              </span>
              {isViewingToday ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live (Today)
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Viewing: {formatDate(selectedDate)}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              MB Solar Hub — Operations & Attendance Headquarters
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-2xl leading-relaxed">
              Real-time office presence monitoring, attendance punctuality, and staff task management for executive oversight.
            </p>
          </div>

          {/* Date Selector & Download Excel */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Quick Date Navigator */}
            <div className="flex items-center bg-white/10 border border-white/20 rounded-2xl p-1 gap-1">
              <button
                onClick={() => handleShiftDate(-1)}
                className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Previous Day"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs font-bold px-2 py-1 bg-slate-900/80 border border-white/20 rounded-xl text-white focus:outline-none cursor-pointer"
              />
              <button
                onClick={() => handleShiftDate(1)}
                className="p-1.5 rounded-xl hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Next Day"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {!isViewingToday && (
                <button
                  onClick={() => setSelectedDate(todayStr)}
                  className="px-2.5 py-1 text-xs font-bold bg-solar-500 hover:bg-solar-600 text-white rounded-xl transition-colors cursor-pointer"
                >
                  Today
                </button>
              )}
            </div>

            {/* Download Excel Button */}
            <button
              onClick={handleDownloadExcel}
              disabled={downloading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? 'Downloading...' : 'Download Excel'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Pending Approvals Alert Banner */}
      {pendingApprovals > 0 && (
        <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800 border border-amber-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-950">
                {pendingApprovals} Pending Management Approval{pendingApprovals > 1 ? 's' : ''} Awaiting Review
              </h4>
              <p className="text-xs text-amber-800 mt-0.5">
                Staff submitted leave, permission, or punch correction requests that need your decision.
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/admin/attendance')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            <span>Review Requests Now</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 5 Enterprise Executive Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Present Today */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-emerald-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              {isViewingToday ? 'Present Today' : `Present (${formatDate(selectedDate)})`}
            </span>
            <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">{presentCount}</div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
            <span>{presentPercent}% in office</span>
            <span className="text-slate-300 font-normal">({presentCount}/{totalStaff})</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, presentPercent)}%` }}
            />
          </div>
        </div>

        {/* Late Arrivals */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-amber-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Late Arrivals</span>
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">{lateCount}</div>
          <div className="text-[11px] text-amber-700 font-medium mt-1">Punched after 9:00 AM</div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-amber-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${totalStaff > 0 ? (lateCount / totalStaff) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* Leaves & Permissions */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-purple-300 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">On Leave / Off</span>
            <div className="p-1.5 rounded-lg bg-purple-50 text-purple-600">
              <Calendar className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">{leaveCount}</div>
          <div className="text-[11px] text-purple-700 font-medium mt-1">Approved leaves</div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-purple-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${totalStaff > 0 ? (leaveCount / totalStaff) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* Not Checked In */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-slate-400 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Not Checked In</span>
            <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-700 mt-2">{notCheckedIn}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-1">Yet to punch or off</div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-slate-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${totalStaff > 0 ? (notCheckedIn / totalStaff) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* Pending Approvals */}
        <div
          onClick={() => navigate('/admin/attendance')}
          className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs hover:border-amber-400 cursor-pointer transition-all col-span-2 sm:col-span-1"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Pending Approvals</span>
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-800 mt-2">{pendingApprovals}</div>
          <div className="text-[11px] text-amber-700 font-bold mt-1 flex items-center gap-1">
            <span>Review in Review</span>
            <ArrowRight className="h-3 w-3" />
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <div
              className="bg-amber-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${pendingApprovals > 0 ? 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* Office Attendance & Presence Roster (The Centerpiece) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Roster Top Control Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              {isViewingToday && <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />}
              <h3 className="text-base font-bold text-slate-900">
                {isViewingToday ? "Today's Live Office Presence Roster" : `Office Presence Roster (${formatDate(selectedDate)})`}
              </h3>
              <span className="text-xs text-slate-400 font-normal">
                ({filteredRoster.length} of {totalStaff} staff)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isViewingToday
                ? "Real-time check-in timestamps, late arrival flags, and active office roster for today."
                : `Verified attendance timestamps and employee statuses for ${formatDate(selectedDate)}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Quick Status Filters */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-bold">
              <button
                onClick={() => setRosterFilter('all')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  rosterFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({fullRoster.length})
              </button>
              <button
                onClick={() => setRosterFilter('present')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  rosterFilter === 'present' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Present ({presentCount})
              </button>
              <button
                onClick={() => setRosterFilter('late')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  rosterFilter === 'late' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Late ({lateCount})
              </button>
              <button
                onClick={() => setRosterFilter('leave')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  rosterFilter === 'leave' ? 'bg-purple-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Leave ({leaveCount})
              </button>
              <button
                onClick={() => setRosterFilter('not_in')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  rosterFilter === 'not_in' ? 'bg-slate-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Not In ({notCheckedIn})
              </button>
            </div>

            {/* Quick Search in Roster */}
            <div className="relative min-w-[180px]">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Find staff member..."
                value={searchRoster}
                onChange={(e) => setSearchRoster(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-1 focus:ring-solar-500"
              />
            </div>

            <button
              onClick={() => loadDashboard(selectedDate)}
              className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              title="Refresh Roster"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Roster Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50/80 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Employee Name & ID</th>
                <th className="px-4 py-3.5">Designation</th>
                <th className="px-4 py-3.5">Attendance Status</th>
                <th className="px-4 py-3.5">Check In Time</th>
                <th className="px-4 py-3.5">Check Out Time</th>
                <th className="px-5 py-3.5 text-right">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {loading ? (
                <tr>
                  <td colSpan="6" className="px-5 py-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin text-solar-500" />
                      <span>Loading presence roster...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredRoster.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-8 text-center text-slate-400">
                    No employee records match the filter "{rosterFilter}".
                  </td>
                </tr>
              ) : (
                filteredRoster.map((item) => {
                  const initials = getInitials(item.employee_name);
                  const avatarColor = getAvatarBg(item.employee_name);
                  const isNotIn = item.status === 'not_checked_in';
                  const isOnLeave = item.status === 'on_leave';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Employee Info */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`h-8 w-8 rounded-full border flex items-center justify-center font-bold text-xs shrink-0 ${avatarColor}`}
                          >
                            {initials}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-xs">
                              {item.employee_name || 'Staff Member'}
                            </div>
                            <div className="font-mono text-[11px] font-semibold text-slate-400">
                              {item.employee_code || 'MB-EMP'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Designation */}
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {item.designation || 'Staff'}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isNotIn ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-slate-100 text-slate-600 border-slate-200">
                            Not Checked In
                          </span>
                        ) : (
                          <StatusBadge status={item.status} />
                        )}
                      </td>

                      {/* Check In */}
                      <td className="px-4 py-3.5 font-mono text-slate-700 whitespace-nowrap">
                        {isOnLeave || isNotIn ? '--' : formatTime(item.check_in_time)}
                      </td>

                      {/* Check Out */}
                      <td className="px-4 py-3.5 font-mono text-slate-700 whitespace-nowrap">
                        {isOnLeave || isNotIn ? '--' : formatTime(item.check_out_time)}
                      </td>

                      {/* Action */}
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          onClick={() => navigate('/admin/attendance')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-solar-600 hover:text-solar-700 hover:underline cursor-pointer"
                        >
                          <span>Review</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Roster Bottom Bar */}
        <div className="p-3.5 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Office standard timing: <strong>9:00 AM IST</strong>. Check-ins after 9:00 AM are automatically flagged.
          </span>
          <button
            onClick={() => navigate('/admin/attendance')}
            className="font-bold text-solar-700 hover:text-solar-800 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Open Full Attendance Console</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Office Location Lock (Stop Home Punch-In) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className={`p-2.5 rounded-xl border shrink-0 ${geoConfig.enabled && geoConfig.latitude != null ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Office GPS Lock (Stop Home Punch-In)</h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${geoConfig.enabled && geoConfig.latitude != null ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                {geoConfig.enabled && geoConfig.latitude != null ? `Active • ${geoConfig.radius_meters}m` : 'Off'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {geoConfig.latitude != null
                ? `Office coordinates saved. Employees must be within ${geoConfig.radius_meters}m of the office to punch in/out.`
                : 'Click "Set Current Location as Office" while you are at MB Solar Hub Office to block home punch-ins.'}
            </p>
            {geoMsg && <p className="text-xs font-bold text-emerald-700 mt-1.5">{geoMsg}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={geoConfig.radius_meters || 150}
            onChange={(e) => handleRadiusChange(e.target.value)}
            disabled={geoSaving}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
          >
            <option value={100}>100m radius</option>
            <option value={150}>150m radius</option>
            <option value={250}>250m radius</option>
            <option value={500}>500m radius</option>
          </select>

          <button
            type="button"
            onClick={handleSetOfficeHere}
            disabled={geoSaving}
            className="px-4 py-2 rounded-xl bg-solar-500 hover:bg-solar-600 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {geoSaving ? 'Saving...' : 'Set Current Location as Office'}
          </button>

          {geoConfig.latitude != null && (
            <button
              type="button"
              onClick={() => handleToggleGeo(!geoConfig.enabled)}
              disabled={geoSaving}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                geoConfig.enabled
                  ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              {geoConfig.enabled ? 'Turn Off' : 'Turn On'}
            </button>
          )}
        </div>
      </div>

      {/* Enterprise Operations Quick Hub */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Attendance Review */}
        <div
          onClick={() => navigate('/admin/attendance')}
          className="group cursor-pointer bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-solar-400 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-solar-50 text-solar-600 group-hover:bg-solar-500 group-hover:text-white transition-colors">
                <Clock className="h-5 w-5" />
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-solar-600 transition-colors" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 group-hover:text-solar-600 transition-colors">
              Attendance & Punch Review
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Verify daily check-ins, approve punch corrections, manage employee leaves, and export official reports.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-solar-700">
            <span>Open Attendance Review</span>
            <span>→</span>
          </div>
        </div>

        {/* Card 2: Weekly Activity Sheets */}
        <div
          onClick={() => navigate('/admin/weekly-sheets')}
          className="group cursor-pointer bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-solar-400 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                <Table className="h-5 w-5" />
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-600 transition-colors" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 group-hover:text-emerald-600 transition-colors">
              Employee Weekly Sheets (Saturday Review)
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Inspect full Monday-Saturday hourly task submissions in Google Sheet format and download WhatsApp Excel files.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-700">
            <span>Review Weekly Sheets</span>
            <span>→</span>
          </div>
        </div>

        {/* Card 3: Employee Management */}
        <div
          onClick={() => navigate('/admin/employees')}
          className="group cursor-pointer bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-solar-400 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                <Users className="h-5 w-5" />
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 transition-colors" />
            </div>
            <h3 className="font-bold text-sm text-slate-900 group-hover:text-indigo-600 transition-colors">
              Employee Roster & Profile Management
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Register new team members, manage custom designations without department limits, and assign weekly offs.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-indigo-700">
            <span>Manage Staff Roster</span>
            <span>→</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
