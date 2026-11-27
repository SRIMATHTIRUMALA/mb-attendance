import React, { useState, useEffect, useMemo } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/common/StatusBadge';
import { formatDate, formatTime } from '../../utils/formatters';
import {
  downloadAttendanceExcel,
  getCycleSummary,
  downloadCycleExcel,
} from '../../services/reports';
import { getEmployees } from '../../services/employees';
import { deleteAttendanceRecord } from '../../services/attendance';
import {
  Clock,
  Check,
  X,
  AlertTriangle,
  Download,
  Filter,
  Users,
  Trash2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  UserCheck,
  Building,
  RefreshCw,
  Eye,
  Briefcase,
  GraduationCap,
  XCircle,
  FileSpreadsheet,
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

export const AttendanceReview = () => {
  // Current date in IST format YYYY-MM-DD
  const getTodayStr = () => {
    const now = new Date();
    return now.toLocaleDateString('en-CA'); // YYYY-MM-DD
  };

  // Main Mode: 'single' (Daily) | 'cycle' (Monthly Attendance) | 'leaves' (Leave Approvals) | 'all' (All History)
  const [dateMode, setDateMode] = useState('cycle');
  const [selectedDate, setSelectedDate] = useState(getTodayStr());

  // Daily & History state
  const [corrections, setCorrections] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [deletingAttId, setDeletingAttId] = useState(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, present, late, on_leave, half_day
  const [selectedEmpId, setSelectedEmpId] = useState('');

  // Pagination for Daily view
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // -------------------------------------------------------------
  // MONTHLY ATTENDANCE CYCLE STATE
  // -------------------------------------------------------------
  const [cycleType, setCycleType] = useState('employee');
  const [cycleMonth, setCycleMonth] = useState(() => {
    const d = new Date();
    let y = d.getFullYear();
    let m = d.getMonth() + 1;
    // If today is on or past the 21st, the active cycle belongs to next month (e.g. Nov 21 - Dec 20 is December cycle)
    if (d.getDate() >= 21) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return `${y}-${String(m).padStart(2, '0')}`;
  });
  const [cycleData, setCycleData] = useState(null);
  const [cycleLoading, setCycleLoading] = useState(false);
  const [selectedStaffDetail, setSelectedStaffDetail] = useState(null); // Eye button popup

  // Load Daily / History data
  const loadData = async () => {
    setLoading(true);
    try {
      const historyParams = {};
      if (dateMode === 'single' && selectedDate) {
        historyParams.start_date = selectedDate;
        historyParams.end_date = selectedDate;
      }
      if (selectedEmpId) {
        historyParams.employee_id = selectedEmpId;
      }

      const [corrRes, leaveRes, attRes, empData] = await Promise.all([
        api.get('/requests/corrections?status_filter=pending'),
        api.get('/requests/leave?status_filter=pending'),
        api.get('/attendance/history', { params: historyParams }),
        getEmployees(),
      ]);

      setCorrections(corrRes.data || []);
      setLeaves(leaveRes.data || []);
      setAttendance(attRes.data || []);
      const staff = (empData || []).filter((e) => e.role !== 'admin');
      setEmployees(staff.length > 0 ? staff : empData);
    } catch (err) {
      console.error('Error loading attendance review data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Load Monthly Attendance Cycle data
  const loadCycleData = async () => {
    setCycleLoading(true);
    try {
      const data = await getCycleSummary({
        staff_type: cycleType,
        month_str: cycleMonth,
      });
      setCycleData(data);
    } catch (err) {
      console.error('Error loading cycle data:', err);
    } finally {
      setCycleLoading(false);
    }
  };

  useEffect(() => {
    if (dateMode === 'cycle') {
      loadCycleData();
    } else {
      loadData();
    }
  }, [dateMode, selectedDate, selectedEmpId, cycleType, cycleMonth]);

  // Navigate date for daily view
  const handleShiftDate = (days) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toLocaleDateString('en-CA'));
    setDateMode('single');
    setCurrentPage(1);
  };

  const handleSetToday = () => {
    setSelectedDate(getTodayStr());
    setDateMode('single');
    setCurrentPage(1);
  };

  // Review pending actions
  const handleReviewCorrection = async (id, status) => {
    const notes = prompt(`Optional management note for ${status}:`);
    setActionLoading(`corr-${id}`);
    try {
      await api.patch(`/requests/corrections/${id}/review`, {
        status,
        review_notes: notes || null,
      });
      loadData();
      if (dateMode === 'cycle') loadCycleData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to review request');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReviewLeave = async (id, status) => {
    const notes = prompt(`Optional management note for ${status}:`);
    setActionLoading(`leave-${id}`);
    try {
      await api.patch(`/requests/leave/${id}/review`, {
        status,
        review_notes: notes || null,
      });
      loadData();
      if (dateMode === 'cycle') loadCycleData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to review leave request');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteRequest = async (type, id) => {
    if (window.confirm('Delete this request permanently?')) {
      try {
        if (type === 'leave') {
          await api.delete(`/requests/leave/${id}`);
        } else {
          await api.delete(`/requests/corrections/${id}`);
        }
        loadData();
        if (dateMode === 'cycle') loadCycleData();
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete request');
      }
    }
  };

  const handleDownloadDailyExcel = async () => {
    setDownloading(true);
    try {
      await downloadAttendanceExcel();
    } catch (err) {
      alert('Failed to download attendance Excel report.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadCycle = async (empId = null) => {
    setDownloading(true);
    try {
      await downloadCycleExcel({
        staff_type: cycleType,
        month_str: cycleMonth,
        employee_id: empId,
      });
    } catch (err) {
      alert('Failed to download cycle attendance report.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDeleteAttendance = async (record) => {
    if (
      window.confirm(
        `Are you sure you want to permanently delete this attendance record for "${record.employee_name || 'Staff Member'}" on ${formatDate(record.work_date)}?`
      )
    ) {
      setDeletingAttId(record.id);
      try {
        await deleteAttendanceRecord(record.id);
        loadData();
        if (dateMode === 'cycle') loadCycleData();
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete attendance record.');
      } finally {
        setDeletingAttId(null);
      }
    }
  };

  // Stats calculation for the daily view
  const stats = useMemo(() => {
    const totalRecords = attendance.length;
    let presentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let halfDayCount = 0;

    attendance.forEach((r) => {
      const s = (r.status || '').toLowerCase();
      if (s === 'on_leave') leaveCount++;
      else if (s === 'half_day') {
        halfDayCount++;
        presentCount++;
      } else if (s === 'late') {
        lateCount++;
        presentCount++;
      } else if (s === 'present') {
        presentCount++;
      }
    });

    const totalStaff = employees.length;
    const notCheckedIn = Math.max(0, totalStaff - presentCount - leaveCount);

    return {
      totalStaff,
      totalRecords,
      presentCount,
      lateCount,
      leaveCount,
      halfDayCount,
      notCheckedIn,
    };
  }, [attendance, employees]);

  // Filtering records for daily view
  const filteredRecords = useMemo(() => {
    return attendance.filter((r) => {
      if (statusFilter !== 'all') {
        const s = (r.status || '').toLowerCase();
        if (statusFilter === 'present' && s !== 'present') return false;
        if (statusFilter === 'late' && s !== 'late') return false;
        if (statusFilter === 'on_leave' && s !== 'on_leave') return false;
        if (statusFilter === 'half_day' && s !== 'half_day') return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const name = (r.employee_name || '').toLowerCase();
        const code = (r.employee_code || '').toLowerCase();
        const desig = (r.designation || '').toLowerCase();
        if (!name.includes(q) && !code.includes(q) && !desig.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [attendance, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-solar-50 text-solar-700 border border-solar-200">
              Office Attendance Console
            </span>
            <span className="text-xs text-slate-400">
              Total Staff: <strong className="text-slate-700">{employees.length}</strong>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Attendance & Office Presence Review
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Review monthly attendance cycles for Employees & Interns, inspect individual records, and approve leaves.
          </p>
        </div>

        {/* Main Mode Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold">
            <button
              onClick={() => setDateMode('cycle')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                dateMode === 'cycle'
                  ? 'bg-white text-solar-900 shadow-sm font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-solar-600" />
              <span>Monthly Attendance</span>
            </button>

            <button
              onClick={() => {
                setDateMode('single');
                setSelectedDate(getTodayStr());
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                dateMode === 'single'
                  ? 'bg-white text-slate-900 shadow-sm font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <span>Daily View</span>
            </button>

            <button
              onClick={() => setDateMode('leaves')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                dateMode === 'leaves'
                  ? 'bg-white text-purple-900 shadow-sm font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-purple-600" />
              <span>Leave Approvals</span>
              {leaves.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-600 text-white">
                  {leaves.length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setDateMode('all');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                dateMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All History
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 1. MONTHLY ATTENDANCE CYCLE VIEW (EMPLOYEES vs INTERNS)         */}
      {/* ============================================================== */}
      {dateMode === 'cycle' && (
        <div className="space-y-5">
          {/* Controls Bar: Employees vs Interns + Month Selector + Download */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 bg-white rounded-2xl border border-slate-200 shadow-xs">
            {/* Side-by-Side Category Tabs */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold">
              <button
                onClick={() => setCycleType('employee')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all cursor-pointer ${
                  cycleType === 'employee'
                    ? 'bg-white text-slate-900 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Briefcase className="h-4 w-4 text-solar-600" />
                <span>Employees</span>
              </button>

              <button
                onClick={() => setCycleType('intern')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all cursor-pointer ${
                  cycleType === 'intern'
                    ? 'bg-white text-purple-900 shadow-sm font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="h-4 w-4 text-purple-600" />
                <span>Interns</span>
              </button>
            </div>

            {/* Month Selector & Download All */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
                <Calendar className="h-4 w-4 text-slate-500" />
                <span>Month:</span>
                <input
                  type="month"
                  value={cycleMonth}
                  onChange={(e) => setCycleMonth(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none cursor-pointer"
                />
              </div>

              <button
                onClick={() => handleDownloadCycle(null)}
                disabled={downloading}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloading ? 'Downloading...' : `Download ${cycleType === 'intern' ? 'Interns' : 'Employees'} Excel`}</span>
              </button>
            </div>
          </div>

          {/* Cycle Info Ribbon */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800">
                Attendance Cycle:
              </span>
              <span className="font-mono font-bold text-slate-900 bg-white px-2.5 py-0.5 rounded-lg border border-slate-200">
                {cycleData?.cycle_label || 'Calculating...'}
              </span>
              <span className="text-slate-500 font-semibold">
                ({cycleData?.total_days || 0} total days in cycle)
              </span>
            </div>
            <div className="text-slate-500">
              {cycleType === 'intern'
                ? 'Intern Timeline: 15th of prev month to 14th of selected month'
                : 'Employee Timeline: 21st of prev month to 20th of selected month'}
            </div>
          </div>

          {/* Main Cycle Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                    <th className="px-5 py-3.5">Staff Member</th>
                    <th className="px-5 py-3.5">Designation</th>
                    <th className="px-5 py-3.5 text-center">Cycle Days</th>
                    <th className="px-5 py-3.5 text-center">Present</th>
                    <th className="px-5 py-3.5 text-center">Weekly Off</th>
                    <th className="px-5 py-3.5 text-center">Approved Leaves</th>
                    <th className="px-5 py-3.5 text-center">Late Arrivals</th>
                    <th className="px-5 py-3.5 text-center">Absent / No Punch</th>
                    <th className="px-5 py-3.5 text-right">Individual Reports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cycleLoading ? (
                    <tr>
                      <td colSpan="9" className="px-6 py-12 text-center text-slate-400">
                        <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-solar-500" />
                        <span>Loading {cycleType} attendance records...</span>
                      </td>
                    </tr>
                  ) : !cycleData?.staff || cycleData.staff.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="px-6 py-12 text-center text-slate-400">
                        No active {cycleType} accounts found in this cycle.
                      </td>
                    </tr>
                  ) : (
                    cycleData.staff.map((emp) => (
                      <tr key={emp.employee_id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-4 font-bold text-slate-900">
                          <div className="flex items-center gap-3">
                            <div
                              className={`h-9 w-9 rounded-xl flex items-center justify-center font-bold text-xs border shrink-0 ${getAvatarBg(
                                emp.full_name
                              )}`}
                            >
                              {getInitials(emp.full_name)}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{emp.full_name}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {emp.employee_code}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4 font-medium text-slate-700">
                          {emp.designation}
                        </td>

                        <td className="px-5 py-4 text-center font-bold text-slate-800">
                          {emp.total_days}
                        </td>

                        <td className="px-5 py-4 text-center">
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {emp.present_count}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-center font-medium text-slate-600">
                          {emp.weekly_off_count}
                        </td>

                        <td className="px-5 py-4 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              emp.leave_count > 0
                                ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                : 'text-slate-400'
                            }`}
                          >
                            {emp.leave_count}
                          </span>
                          {emp.leave_dates_str && emp.leave_dates_str !== 'None' && (
                            <div
                              className="text-[10px] text-purple-700 font-semibold mt-1 max-w-[120px] mx-auto truncate"
                              title={`Approved Leave Dates: ${emp.leave_dates_str}`}
                            >
                              {emp.leave_dates_str}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              emp.late_count > 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'text-slate-400'
                            }`}
                          >
                            {emp.late_count}{' '}
                            {emp.late_minutes_total > 0 && `(${emp.late_minutes_total}m)`}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              emp.absent_count > 0
                                ? 'bg-rose-100 text-rose-800 border border-rose-200 font-black'
                                : 'text-slate-400'
                            }`}
                          >
                            {emp.absent_count}
                          </span>
                          {emp.absent_dates_str && emp.absent_dates_str !== 'None' && (
                            <div
                              className="text-[10px] text-rose-600 font-medium mt-1 max-w-[130px] mx-auto truncate"
                              title={`Absent Dates: ${emp.absent_dates_str}`}
                            >
                              {emp.absent_dates_str}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                          {/* Eye Button: View Attendance */}
                          <button
                            onClick={() => setSelectedStaffDetail(emp)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs shadow-xs transition-colors cursor-pointer"
                            title="View complete day-by-day attendance"
                          >
                            <Eye className="h-3.5 w-3.5 text-solar-600" />
                            <span>View Attendance</span>
                          </button>

                          {/* Download Button */}
                          <button
                            onClick={() => handleDownloadCycle(emp.employee_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                            title="Download individual report"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. LEAVE APPROVALS DEDICATED VIEW                               */}
      {/* ============================================================== */}
      {dateMode === 'leaves' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-purple-600" />
                  <span>Pending Leave & Permission Requests ({leaves.length})</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Sir can review and approve leaves with 1-click. Approved leaves are automatically marked on the attendance report.
                </p>
              </div>
            </div>

            {leaves.length === 0 ? (
              <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2 opacity-60" />
                <div className="font-bold text-slate-700">All caught up!</div>
                <div className="text-xs text-slate-500 mt-0.5">No pending leave requests at this time.</div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Dates</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaves.map((l) => (
                      <tr key={`leave-${l.id}`} className="hover:bg-purple-50/40 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {l.employee_name || 'Staff Member'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">
                          {formatDate(l.start_date)}
                          {l.start_date !== l.end_date && ` to ${formatDate(l.end_date)}`}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 capitalize">
                            {l.leave_type} Leave
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-sm">{l.reason}</td>
                        <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            onClick={() => handleReviewLeave(l.id, 'approved')}
                            disabled={actionLoading === `leave-${l.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            onClick={() => handleReviewLeave(l.id, 'rejected')}
                            disabled={actionLoading === `leave-${l.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                          <button
                            onClick={() => handleDeleteRequest('leave', l.id)}
                            className="inline-flex items-center p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Delete request"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
      )}

      {/* ============================================================== */}
      {/* 3. DAILY VIEW / ALL HISTORY VIEW                                */}
      {/* ============================================================== */}
      {(dateMode === 'single' || dateMode === 'all') && (
        <div className="space-y-6">
          {/* Daily Metrics Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Total Staff
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{stats.totalStaff}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Active employees</div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-xs">
              <div className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Present</span>
              </div>
              <div className="text-2xl font-black text-emerald-700 mt-1">{stats.presentCount}</div>
              <div className="text-[11px] text-emerald-600/80 mt-0.5 font-medium">
                {stats.totalStaff > 0
                  ? Math.round((stats.presentCount / stats.totalStaff) * 100)
                  : 0}
                % in office
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-xs">
              <div className="text-[11px] font-bold text-amber-600 uppercase tracking-wider">
                Late Arrivals
              </div>
              <div className="text-2xl font-black text-amber-700 mt-1">{stats.lateCount}</div>
              <div className="text-[11px] text-amber-600/80 mt-0.5 font-medium">
                Punched after 9:00 AM
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-purple-200/80 p-4 shadow-xs">
              <div className="text-[11px] font-bold text-purple-600 uppercase tracking-wider">
                On Leave / Half Day
              </div>
              <div className="text-2xl font-black text-purple-700 mt-1">
                {stats.leaveCount + stats.halfDayCount}
              </div>
              <div className="text-[11px] text-purple-600/80 mt-0.5 font-medium">
                Approved requests
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Not Checked In
              </div>
              <div className="text-2xl font-black text-slate-700 mt-1">
                {stats.notCheckedIn}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Off or yet to punch</div>
            </div>
          </div>

          {/* Table Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
            {/* Table Filter Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setStatusFilter('all');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  All Records ({attendance.length})
                </button>
                <button
                  onClick={() => {
                    setStatusFilter('present');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'present'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  Present ({stats.presentCount})
                </button>
                <button
                  onClick={() => {
                    setStatusFilter('late');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'late'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                  }`}
                >
                  Late ({stats.lateCount})
                </button>
                <button
                  onClick={() => {
                    setStatusFilter('on_leave');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'on_leave'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                  }`}
                >
                  Leaves ({stats.leaveCount})
                </button>
              </div>

              {/* Search & Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search staff name or ID..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-solar-500 w-48 sm:w-56"
                  />
                </div>

                {dateMode === 'single' && (
                  <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-1 gap-1">
                    <button
                      onClick={() => handleShiftDate(-1)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                      title="Prev Day"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => {
                        setSelectedDate(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="text-xs font-bold px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
                    />
                    <button
                      onClick={() => handleShiftDate(1)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                      title="Next Day"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <button
                  onClick={handleDownloadDailyExcel}
                  disabled={downloading}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Excel</span>
                </button>
              </div>
            </div>

            {/* Daily Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                    <th className="px-4 py-3.5">Employee Name & ID</th>
                    <th className="px-4 py-3.5">Date</th>
                    <th className="px-4 py-3.5">Attendance Status</th>
                    <th className="px-4 py-3.5">Check In</th>
                    <th className="px-4 py-3.5">Check Out</th>
                    <th className="px-4 py-3.5">Late Delay</th>
                    <th className="px-4 py-3.5">Punch Method</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan="8" className="px-6 py-12 text-center text-slate-400">
                        <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-solar-500" />
                        <span>Loading attendance records...</span>
                      </td>
                    </tr>
                  ) : paginatedRecords.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="px-6 py-12 text-center text-slate-400">
                        No records match the selected date or filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-slate-900 whitespace-nowrap min-w-[200px]">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`h-8 w-8 rounded-full flex items-center justify-center font-bold text-xs border shrink-0 ${getAvatarBg(
                                r.employee_name
                              )}`}
                            >
                              {getInitials(r.employee_name)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate">{r.employee_name || 'Staff Member'}</div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                <span>{r.employee_code || '--'}</span>
                                {r.designation && (
                                  <span> • {r.designation}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap font-medium text-slate-700">
                          {formatDate(r.work_date)}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge status={r.status} />
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-800">
                          {r.status === 'on_leave' ? '--' : formatTime(r.check_in_time)}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-800">
                          {r.status === 'on_leave' ? '--' : formatTime(r.check_out_time)}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {r.status === 'on_leave' ? (
                            <span className="text-slate-400">--</span>
                          ) : r.late_minutes && r.late_minutes > 0 ? (
                            <span className="font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
                              +{r.late_minutes}m
                            </span>
                          ) : (
                            <span className="font-medium text-emerald-600">On Time</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="text-[11px] text-slate-500 capitalize">
                            {(r.check_in_mode || 'normal').replace(/_/g, ' ')}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleDeleteAttendance(r)}
                            disabled={deletingAttId === r.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                            title="Delete this record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{deletingAttId === r.id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500 font-medium">
                Showing{' '}
                <strong className="text-slate-700">
                  {filteredRecords.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
                </strong>{' '}
                to{' '}
                <strong className="text-slate-700">
                  {Math.min(currentPage * pageSize, filteredRecords.length)}
                </strong>{' '}
                of <strong className="text-slate-700">{filteredRecords.length}</strong> records
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-700 cursor-pointer"
                >
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>

                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 ml-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-3 text-xs font-bold text-slate-700">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. INDIVIDUAL STAFF ATTENDANCE MODAL (EYE BUTTON)               */}
      {/* ============================================================== */}
      {selectedStaffDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-solar-500 text-slate-950">
                    {selectedStaffDetail.employment_type === 'intern' ? 'Intern Attendance' : 'Employee Attendance'}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    {selectedStaffDetail.employee_code}
                  </span>
                </div>
                <h2 className="text-xl font-black">
                  {selectedStaffDetail.full_name} — Detailed Attendance
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedStaffDetail.designation} • Period: {selectedStaffDetail.cycle_start} to {selectedStaffDetail.cycle_end}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownloadCycle(selectedStaffDetail.employee_id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shadow-sm"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Excel</span>
                </button>
                <button
                  onClick={() => setSelectedStaffDetail(null)}
                  className="p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* 5 Metric Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-4 bg-slate-50 border-b border-slate-100 text-center">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Cycle Days</div>
                <div className="text-base font-black text-slate-900 mt-0.5">{selectedStaffDetail.total_days}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                <div className="text-[10px] font-bold text-emerald-600 uppercase">Present</div>
                <div className="text-base font-black text-emerald-700 mt-0.5">{selectedStaffDetail.present_count}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Weekly Offs</div>
                <div className="text-base font-black text-slate-700 mt-0.5">{selectedStaffDetail.weekly_off_count}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-purple-200">
                <div className="text-[10px] font-bold text-purple-600 uppercase">Leaves</div>
                <div className="text-base font-black text-purple-700 mt-0.5">{selectedStaffDetail.leave_count}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-rose-200">
                <div className="text-[10px] font-bold text-rose-600 uppercase">Absent (No Punch)</div>
                <div className="text-base font-black text-rose-700 mt-0.5">{selectedStaffDetail.absent_count}</div>
              </div>
            </div>

            {/* Day-by-day table */}
            <div className="p-4 overflow-y-auto flex-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                    <th className="px-3.5 py-2.5">Date</th>
                    <th className="px-3.5 py-2.5">Day</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Check In</th>
                    <th className="px-3.5 py-2.5">Check Out</th>
                    <th className="px-3.5 py-2.5">Late Delay</th>
                    <th className="px-3.5 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedStaffDetail.daily_records?.map((d) => (
                    <tr key={d.date} className="hover:bg-slate-50/60">
                      <td className="px-3.5 py-2.5 font-bold text-slate-900">{d.formatted_date}</td>
                      <td className="px-3.5 py-2.5 font-medium text-slate-500">{d.day_name}</td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                            d.status === 'present'
                              ? 'bg-emerald-100 text-emerald-800'
                              : d.status === 'late'
                              ? 'bg-amber-100 text-amber-800'
                              : d.status === 'on_leave'
                              ? 'bg-purple-100 text-purple-800'
                              : d.status === 'weekly_off'
                              ? 'bg-slate-100 text-slate-600'
                              : d.status === 'upcoming'
                              ? 'bg-slate-50 text-slate-400'
                              : d.status === 'not_joined'
                              ? 'bg-slate-100 text-slate-400 font-semibold'
                              : 'bg-rose-100 text-rose-800 font-black'
                          }`}
                        >
                          {d.status === 'not_joined' ? 'Not Joined' : d.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">{d.check_in_time || '--'}</td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">{d.check_out_time || '--'}</td>
                      <td className="px-3.5 py-2.5">
                        {d.late_minutes > 0 ? (
                          <span className="font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                            +{d.late_minutes}m
                          </span>
                        ) : (
                          <span className="text-slate-400">--</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 text-[11px]">
                        {d.remarks || '--'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setSelectedStaffDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceReview;
