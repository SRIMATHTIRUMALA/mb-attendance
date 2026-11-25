import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/common/StatusBadge';
import { formatDate, formatTime } from '../../utils/formatters';
import { downloadAttendanceExcel } from '../../services/reports';
import { getEmployees } from '../../services/employees';
import { deleteAttendanceRecord } from '../../services/attendance';
import { Clock, Check, X, AlertTriangle, Download, Filter, Users, Trash2 } from 'lucide-react';

export const AttendanceReview = () => {
  const [corrections, setCorrections] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [deletingAttId, setDeletingAttId] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [corrRes, leaveRes, attRes, empData] = await Promise.all([
        api.get('/requests/corrections?status_filter=pending'),
        api.get('/requests/leave?status_filter=pending'),
        api.get('/attendance/history'),
        getEmployees(),
      ]);
      setCorrections(corrRes.data || []);
      setLeaves(leaveRes.data || []);
      setAttendance(attRes.data);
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
  }, []);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Attendance & Corrections Review</h1>
          <p className="text-xs text-slate-500 mt-1">
            Review live check-in and checkout times, approve punch corrections, and inspect lunch duration.
          </p>
        </div>

        <button
          onClick={handleDownloadExcel}
          disabled={downloading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer shrink-0 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          <span>{downloading ? 'Downloading...' : 'Download Excel'}</span>
        </button>
      </div>

      {/* Pending Approvals: Leaves, Permissions & Punch Corrections */}
      {(corrections.length + leaves.length) > 0 && (
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 shadow-sm p-6">
          <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>Pending Approvals: Leaves, Permissions & Corrections ({corrections.length + leaves.length})</span>
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Date / Period</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Details / Reason</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* 1. Pending Leaves, Permissions, Half Days */}
                {leaves.map((l) => (
                  <tr key={`leave-${l.id}`} className="bg-white/60 hover:bg-white transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {l.employee_name || 'Staff Member'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {l.start_date === l.end_date ? formatDate(l.start_date) : `${formatDate(l.start_date)} to ${formatDate(l.end_date)}`}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {(l.leave_type || '').toLowerCase().includes('half') ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Half Day</span>
                      ) : (l.leave_type || '').toLowerCase().includes('permission') ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">Permission</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">Full Day Leave</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">{l.reason}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleReviewLeave(l.id, 'approved')}
                        disabled={actionLoading === `leave-${l.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                        title="Approve leave/permission"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        onClick={() => handleReviewLeave(l.id, 'rejected')}
                        disabled={actionLoading === `leave-${l.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                        title="Reject request"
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

                {/* 2. Pending Punch Corrections */}
                {corrections.map((c) => (
                  <tr key={`corr-${c.id}`} className="bg-white/60 hover:bg-white transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {c.employee_name || 'Staff Member'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(c.target_date)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 capitalize">
                        Punch: {c.request_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-xs">{c.reason}</td>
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

      {/* Attendance Records with Employee Dropdown Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-solar-600" />
            <span>Office Attendance Records</span>
            <span className="text-xs text-slate-400 font-normal">
              ({(selectedEmpId ? attendance.filter((a) => a.employee_id === selectedEmpId) : attendance).length} entries)
            </span>
          </h3>

          {/* Employee Filter Dropdown */}
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-400" />
            <label className="text-xs font-bold text-slate-600">Employee:</label>
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="text-xs font-semibold px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-solar-500 cursor-pointer"
            >
              <option value="">All Staff Members</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({emp.employee_id || emp.designation})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check In</th>
                <th className="px-4 py-3">Check Out</th>
                <th className="px-4 py-3">Late Delay</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(selectedEmpId ? attendance.filter((a) => a.employee_id === selectedEmpId) : attendance).length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-8 text-center text-slate-400">
                    No attendance records found for this employee selection.
                  </td>
                </tr>
              ) : (
                (selectedEmpId ? attendance.filter((a) => a.employee_id === selectedEmpId) : attendance)
                  .slice(0, 50)
                  .map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{a.employee_name || 'Staff Member'}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{a.employee_code || ''}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{formatDate(a.work_date)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3">{formatTime(a.check_in_time)}</td>
                      <td className="px-4 py-3">{formatTime(a.check_out_time)}</td>
                      <td className="px-4 py-3 text-amber-700">{a.late_minutes > 0 ? `${a.late_minutes}m` : '--'}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{a.check_in_mode}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteAttendance(a)}
                          disabled={deletingAttId === a.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                          title="Delete attendance record"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{deletingAttId === a.id ? 'Deleting...' : 'Delete'}</span>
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
  );
};

export default AttendanceReview;
