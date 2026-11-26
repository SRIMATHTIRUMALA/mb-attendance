import React, { useState, useEffect, useMemo } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/common/StatusBadge';
import { formatDate, formatTime } from '../../utils/formatters';
import { downloadAttendanceExcel } from '../../services/reports';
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
  RefreshCw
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

  const [dateMode, setDateMode] = useState('single'); // 'single' | 'all'
  const [selectedDate, setSelectedDate] = useState(getTodayStr());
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

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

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

  useEffect(() => {
    loadData();
  }, [selectedDate, dateMode, selectedEmpId]);

  // Navigate date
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
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete request');
      }
    }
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
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete attendance record.');
      } finally {
        setDeletingAttId(null);
      }
    }
  };

  // Stats calculation for the selected view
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

  // Filtering records based on search and status
  const filteredRecords = useMemo(() => {
    return attendance.filter((r) => {
      // Status filter
      if (statusFilter !== 'all') {
        const s = (r.status || '').toLowerCase();
        if (statusFilter === 'present' && s !== 'present') return false;
        if (statusFilter === 'late' && s !== 'late') return false;
        if (statusFilter === 'on_leave' && s !== 'on_leave') return false;
        if (statusFilter === 'half_day' && s !== 'half_day') return false;
      }

      // Search query (name, code, designation)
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

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, currentPage, pageSize]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Corporate Header */}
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
            Real-time daily punch verification, attendance logs, and leave approval management for Sir.
          </p>
        </div>

        {/* Date Selector & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Mode Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold">
            <button
              onClick={() => {
                setDateMode('single');
                setSelectedDate(getTodayStr());
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                dateMode === 'single'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily View
            </button>
            <button
              onClick={() => {
                setDateMode('all');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                dateMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All History
            </button>
          </div>

          {/* Single Date Navigator */}
          {dateMode === 'single' && (
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-1 gap-1">
              <button
                onClick={() => handleShiftDate(-1)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                title="Previous Day"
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
                className="text-xs font-bold px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-solar-500 cursor-pointer"
              />
              <button
                onClick={() => handleShiftDate(1)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                title="Next Day"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                onClick={handleSetToday}
                className="px-2.5 py-1 text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Today
              </button>
            </div>
          )}

          {/* Download Excel */}
          <button
            onClick={handleDownloadExcel}
            disabled={downloading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm hover:shadow transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloading ? 'Exporting...' : 'Download Excel'}</span>
          </button>
        </div>
      </div>

      {/* Daily Metrics Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Staff</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{stats.totalStaff}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active employees</div>
        </div>
        <div className="bg-emerald-50/50 rounded-2xl border border-emerald-200/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Present
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">{stats.presentCount}</div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            {stats.totalStaff > 0 ? `${Math.round((stats.presentCount / stats.totalStaff) * 100)}% in office` : '--'}
          </div>
        </div>
        <div className="bg-amber-50/50 rounded-2xl border border-amber-200/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Late Arrivals</div>
          <div className="text-2xl font-black text-amber-800 mt-1">{stats.lateCount}</div>
          <div className="text-[11px] text-amber-700 mt-0.5">Punched after 9:00 AM</div>
        </div>
        <div className="bg-purple-50/50 rounded-2xl border border-purple-200/70 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">On Leave / Half Day</div>
          <div className="text-2xl font-black text-purple-800 mt-1">{stats.leaveCount + stats.halfDayCount}</div>
          <div className="text-[11px] text-purple-700 mt-0.5">Approved requests</div>
        </div>
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Not Checked In</div>
          <div className="text-2xl font-black text-slate-700 mt-1">{stats.notCheckedIn}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Off or yet to punch</div>
        </div>
      </div>

      {/* Pending Approvals Section (Leaves, Permissions, Punch Corrections) */}
      {(corrections.length + leaves.length) > 0 && (
        <div className="bg-gradient-to-r from-amber-50 via-amber-50/60 to-orange-50/50 rounded-2xl border border-amber-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span>Pending Management Approvals ({corrections.length + leaves.length} requests awaiting review)</span>
            </h3>
            <span className="text-[11px] font-bold text-amber-700 bg-amber-100/80 px-2.5 py-0.5 rounded-full border border-amber-200">
              Requires Action
            </span>
          </div>

          <div className="overflow-x-auto bg-white rounded-xl border border-amber-200/70 shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Date / Duration</th>
                  <th className="px-4 py-3">Request Type</th>
                  <th className="px-4 py-3">Reason / Details</th>
                  <th className="px-4 py-3 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.map((l) => (
                  <tr key={`leave-${l.id}`} className="hover:bg-amber-50/40 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{l.employee_name || 'Staff Member'}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">
                      {l.start_date === l.end_date ? formatDate(l.start_date) : `${formatDate(l.start_date)} - ${formatDate(l.end_date)}`}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {(l.leave_type || '').toLowerCase().includes('half') ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Half Day
                        </span>
                      ) : (l.leave_type || '').toLowerCase().includes('permission') ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">
                          Permission (1-2h)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                          Full Day Leave
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-sm truncate">{l.reason}</td>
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

                {corrections.map((c) => (
                  <tr key={`corr-${c.id}`} className="hover:bg-amber-50/40 transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-900">{c.employee_name || 'Staff Member'}</td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">{formatDate(c.target_date)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 capitalize">
                        Punch: {c.request_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-sm truncate">{c.reason}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleReviewCorrection(c.id, 'approved')}
                        disabled={actionLoading === `corr-${c.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        onClick={() => handleReviewCorrection(c.id, 'rejected')}
                        disabled={actionLoading === `corr-${c.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        onClick={() => handleDeleteRequest('correction', c.id)}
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
        </div>
      )}

      {/* Main Attendance Table Card with Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Table Top Controls & Filters */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter Pills */}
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
            <button
              onClick={() => {
                setStatusFilter('half_day');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === 'half_day'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              Half Day ({stats.halfDayCount})
            </button>
          </div>

          {/* Search bar & Employee Dropdown */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search staff name or ID..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-solar-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
              <Users className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={selectedEmpId}
                onChange={(e) => {
                  setSelectedEmpId(e.target.value);
                  setCurrentPage(1);
                }}
                className="text-xs font-bold bg-transparent text-slate-800 focus:outline-none cursor-pointer pr-1"
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_id || emp.designation})
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={loadData}
              title="Refresh attendance records"
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Corporate Office Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50/80 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Employee Name & ID</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5">Attendance Status</th>
                <th className="px-4 py-3.5">Check In</th>
                <th className="px-4 py-3.5">Check Out</th>
                <th className="px-4 py-3.5">Late Delay</th>
                <th className="px-4 py-3.5">Punch Method</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin text-solar-500" />
                      <span>Loading attendance records...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-slate-400">
                    No attendance records match the selected filters or date ({selectedDate}).
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((a) => {
                  const isOnLeave = (a.status || '').toLowerCase() === 'on_leave';
                  const initials = getInitials(a.employee_name);
                  const avatarColor = getAvatarBg(a.employee_name);

                  return (
                    <tr key={a.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Employee Column with Avatar */}
                      <td className="px-5 py-3.5 whitespace-nowrap min-w-[200px]">
                        <div className="flex items-center gap-3">
                          <div
                            className={`h-8 w-8 rounded-full border flex items-center justify-center font-bold text-xs shrink-0 ${avatarColor}`}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-xs">
                              {a.employee_name || 'Staff Member'}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 whitespace-nowrap">
                              <span className="font-mono font-bold text-slate-600 shrink-0">
                                {a.employee_code || 'MB-EMP'}
                              </span>
                              {a.designation && (
                                <>
                                  <span className="text-slate-300">•</span>
                                  <span className="text-slate-500 font-medium">{a.designation}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Date */}
                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 font-semibold">
                        {formatDate(a.work_date)}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={a.status} />
                      </td>

                      {/* Check In */}
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-700">
                        {isOnLeave ? '--' : formatTime(a.check_in_time)}
                      </td>

                      {/* Check Out */}
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-700">
                        {isOnLeave ? '--' : formatTime(a.check_out_time)}
                      </td>

                      {/* Late Delay */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isOnLeave ? (
                          <span className="text-slate-400 font-mono">--</span>
                        ) : a.late_minutes > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            +{a.late_minutes}m late
                          </span>
                        ) : a.check_in_time ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            On Time
                          </span>
                        ) : (
                          <span className="text-slate-400 font-mono">--</span>
                        )}
                      </td>

                      {/* Method / Mode */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isOnLeave ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            Leave Approved
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-500 capitalize">
                            {(a.check_in_mode || 'normal').replace('_', ' ')}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteAttendance(a)}
                          disabled={deletingAttId === a.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                          title="Permanently delete this attendance entry"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{deletingAttId === a.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Corporate Pagination Footer */}
        <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50">
          <div className="text-xs text-slate-500">
            Showing <strong className="text-slate-800">{filteredRecords.length > 0 ? (currentPage - 1) * pageSize + 1 : 0}</strong> to{' '}
            <strong className="text-slate-800">{Math.min(currentPage * pageSize, filteredRecords.length)}</strong> of{' '}
            <strong className="text-slate-800">{filteredRecords.length}</strong> records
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
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-3 text-xs font-bold text-slate-700">
                Page {currentPage} of {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AttendanceReview;
