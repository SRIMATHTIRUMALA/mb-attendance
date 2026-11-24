import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getEmployee, deleteEmployee } from '../../services/employees';
import { getWeeklyReport, downloadWeeklyExcel } from '../../services/reports';
import { getAttendanceHistory, deleteAttendanceRecord } from '../../services/attendance';
import StatusBadge from '../../components/common/StatusBadge';
import { formatDate, formatTime, getDayName } from '../../utils/formatters';
import {
  ArrowLeft,
  Download,
  Calendar,
  Clock,
  Table,
  Trash2
} from 'lucide-react';

export const EmployeeDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [employee, setEmployee] = useState(null);
  const [weeklyReport, setWeeklyReport] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingAttId, setDeletingAttId] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [emp, rep, att] = await Promise.all([
          getEmployee(id),
          getWeeklyReport({ employee_id: id }),
          getAttendanceHistory({ employee_id: id }),
        ]);
        setEmployee(emp);
        setWeeklyReport(rep);
        setAttendance(att);
      } catch (err) {
        console.error('Error fetching employee details:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading authorized employee records...</div>;
  }

  const handleDelete = async () => {
    if (window.confirm(`Permanently delete employee account for "${employee?.full_name}" (${employee?.employee_id})? This will remove all their records.`)) {
      try {
        await deleteEmployee(id);
        navigate('/admin/employees');
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete employee account.');
      }
    }
  };

  const handleDeleteAttendance = async (record) => {
    if (
      window.confirm(
        `Permanently delete attendance record for "${employee?.full_name}" on ${formatDate(record.work_date)}?`
      )
    ) {
      setDeletingAttId(record.id);
      try {
        await deleteAttendanceRecord(record.id);
        const att = await getAttendanceHistory({ employee_id: id });
        setAttendance(att);
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete attendance record.');
      } finally {
        setDeletingAttId(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate('/admin/employees')}
        className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Employee List</span>
      </button>

      {/* Employee Profile Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black text-slate-900">{employee?.full_name}</h1>
            <span className="font-mono text-xs px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-md font-bold">
              {employee?.employee_id}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Designation: <span className="font-semibold text-slate-800">{employee?.designation}</span> &nbsp;|&nbsp;
            Weekly Off: <span className="font-semibold text-solar-700">{getDayName(employee?.current_weekly_off)}</span> &nbsp;|&nbsp;
            Joined: {formatDate(employee?.joining_date)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => navigate('/admin/weekly-sheets')}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-solar-500 hover:bg-solar-600 text-white rounded-2xl text-xs font-bold shadow-md shadow-amber-500/20 transition-all cursor-pointer"
          >
            <Table className="h-4 w-4" />
            <span>View Saturday Weekly Sheet</span>
          </button>
          <button
            onClick={() => downloadWeeklyExcel({ employee_id: id })}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Download Excel</span>
          </button>
          {employee?.role !== 'admin' && (
            <button
              onClick={handleDelete}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-2xl text-xs font-bold transition-all cursor-pointer"
              title="Delete employee account"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Employee</span>
            </button>
          )}
        </div>
      </div>

      {/* Attendance History */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6">
        <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Clock className="h-4 w-4 text-solar-600" />
          Attendance Records
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check In</th>
                <th className="px-4 py-3">Check Out</th>
                <th className="px-4 py-3">Late Mins</th>
                <th className="px-4 py-3">Hours</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-4 py-6 text-center text-slate-400">
                    No attendance records found for this employee.
                  </td>
                </tr>
              ) : (
                attendance.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-semibold">{formatDate(a.work_date)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3">{formatTime(a.check_in_time)}</td>
                    <td className="px-4 py-3">{formatTime(a.check_out_time)}</td>
                    <td className="px-4 py-3 text-amber-700">{a.late_minutes > 0 ? `${a.late_minutes}m` : '--'}</td>
                    <td className="px-4 py-3 font-bold">{a.work_hours || '--'}</td>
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

export default EmployeeDetails;
