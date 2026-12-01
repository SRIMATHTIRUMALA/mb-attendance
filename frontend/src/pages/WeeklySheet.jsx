import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getWeeklyReport, downloadWeeklyExcel } from '../services/reports';
import { getEmployees } from '../services/employees';
import { createDailyWork, updateDailyWork, deleteDailyWork, submitWorkRange } from '../services/work';
import Modal from '../components/common/Modal';
import {
  Calendar,
  Download,
  Send,
  CheckCircle2,
  Plus,
  Edit2,
  Trash2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Info,
  Users,
  Eye
} from 'lucide-react';

const HOURLY_COLUMNS = [
  { key: '09:00', label: '9:00 AM - 10:00 AM', start: '09:00', end: '10:00' },
  { key: '10:00', label: '10:00 AM - 11:00 AM', start: '10:00', end: '11:00' },
  { key: '11:00', label: '11:00 AM - 12:00 PM', start: '11:00', end: '12:00' },
  { key: '12:00', label: '12:00 PM - 1:00 PM', start: '12:00', end: '13:00' },
  { key: 'lunch', label: '1:00 PM - 2:00 PM', isLunch: true },
  { key: '14:00', label: '2:00 PM - 3:00 PM', start: '14:00', end: '15:00' },
  { key: '15:00', label: '3:00 PM - 4:00 PM', start: '15:00', end: '16:00' },
  { key: '16:00', label: '4:00 PM - 5:00 PM', start: '16:00', end: '17:00' },
  { key: '17:00', label: '5:00 PM - 6:00 PM', start: '17:00', end: '18:00' },
];

export const WeeklySheet = () => {
  const { user, isAdmin } = useAuth();
  const [weeklyData, setWeeklyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submittingWeek, setSubmittingWeek] = useState(false);
  const [weekSubmittedMsg, setWeekSubmittedMsg] = useState(null);

  // Admin employee selection
  const [employees, setEmployees] = useState([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');

  // Quick Slot Add/Edit Modal
  const [activeSlotModal, setActiveSlotModal] = useState(null); // { date, slot, entry }
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDetails, setTaskDetails] = useState('');
  const [savingSlot, setSavingSlot] = useState(false);

  // Week offset (0 = current week, -1 = last week, +1 = next week)
  const [weekOffset, setWeekOffset] = useState(0);

  // Fetch employees list if admin
  useEffect(() => {
    if (isAdmin) {
      getEmployees().then((data) => {
        // Exclude admin itself to show staff employees
        const staff = data.filter((e) => e.role !== 'admin');
        const list = staff.length > 0 ? staff : data;
        setEmployees(list);
        if (list.length > 0) {
          setSelectedEmpId(list[0].id);
        }
      }).catch((err) => {
        console.error('Error fetching employees for weekly sheet:', err);
      });
    }
  }, [isAdmin]);

  const getWeekRange = (offset = 0) => {
    const now = new Date();
    const dayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayOfWeek + offset * 7);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    return {
      startDate: monday.toLocaleDateString('en-CA'),
      endDate: sunday.toLocaleDateString('en-CA'),
    };
  };

  const loadWeekData = async () => {
    // If admin and hasn't loaded selectedEmpId yet, wait for it
    if (isAdmin && !selectedEmpId) return;

    setLoading(true);
    try {
      const { startDate, endDate } = getWeekRange(weekOffset);
      const params = { start_date: startDate, end_date: endDate };
      if (isAdmin && selectedEmpId) {
        params.employee_id = selectedEmpId;
      }
      const data = await getWeeklyReport(params);
      setWeeklyData(data);
    } catch (err) {
      console.error('Error loading weekly sheet:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWeekData();
  }, [weekOffset, selectedEmpId]);

  const handleDownloadExcel = async () => {
    try {
      const { startDate, endDate } = getWeekRange(weekOffset);
      const params = { start_date: startDate, end_date: endDate };
      if (isAdmin && selectedEmpId) {
        params.employee_id = selectedEmpId;
      }
      await downloadWeeklyExcel(params);
    } catch (err) {
      alert('Failed to download weekly Excel sheet.');
    }
  };

  const handleSubmitEntireWeek = async () => {
    if (!weeklyData) return;
    setSubmittingWeek(true);
    try {
      const { startDate, endDate } = getWeekRange(weekOffset);
      await submitWorkRange({ start_date: startDate, end_date: endDate });
      setWeekSubmittedMsg("Entire week's activity sheet submitted to Management for review!");
      setTimeout(() => setWeekSubmittedMsg(null), 5000);
      loadWeekData();
    } catch (err) {
      alert('Failed to submit weekly sheet.');
    } finally {
      setSubmittingWeek(false);
    }
  };

  // Slot modal open
  const openSlotModal = (dateStr, slotDef, existingEntry = null) => {
    if (isAdmin && !existingEntry) return; // Admin review mode: empty slots cannot be added
    setActiveSlotModal({ date: dateStr, slot: slotDef, entry: existingEntry });
    setTaskDesc(existingEntry ? existingEntry.description : '');
    setTaskDetails(existingEntry ? (existingEntry.details || '') : '');
  };

  const handleSaveSlotEntry = async (e) => {
    e.preventDefault();
    if (!taskDesc.trim() || !activeSlotModal) return;

    setSavingSlot(true);
    try {
      if (activeSlotModal.entry) {
        // Update existing entry
        await updateDailyWork(activeSlotModal.entry.id, {
          work_description: taskDesc.trim(),
          work_details: taskDetails.trim() || null,
        });
      } else {
        // Create new entry for this exact date & hourly slot
        await createDailyWork({
          work_date: activeSlotModal.date,
          work_description: taskDesc.trim(),
          work_details: taskDetails.trim() || null,
          start_time: activeSlotModal.slot.start,
          end_time: activeSlotModal.slot.end,
          is_submitted: false,
        });
      }
      setActiveSlotModal(null);
      loadWeekData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to save slot entry.');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleDeleteSlotEntry = async (entryId) => {
    if (window.confirm('Delete this slot task?')) {
      try {
        await deleteDailyWork(entryId);
        setActiveSlotModal(null);
        loadWeekData();
      } catch (err) {
        alert('Failed to delete entry');
      }
    }
  };

  const getEntryForSlot = (dayItem, slotDef) => {
    if (!dayItem || !dayItem.work_entries || dayItem.work_entries.length === 0) return null;
    return dayItem.work_entries.find((w) => {
      if (!w.raw_start && !w.start_time) return false;
      const startStr = (w.raw_start || w.start_time || '').toString();
      return startStr.startsWith(slotDef.start);
    });
  };

  const { startDate, endDate } = getWeekRange(weekOffset);
  const totalEntriesInWeek = weeklyData?.daily_items?.reduce(
    (sum, d) => sum + (d.work_entries?.length || 0),
    0
  ) || 0;

  const hasUnsubmittedInWeek = weeklyData?.daily_items?.some(
    (d) => d.work_entries?.some((w) => !w.is_submitted)
  );

  return (
    <div className="space-y-6">
      {/* Top Header & Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">
            {isAdmin ? 'Employee Weekly Sheets (Saturday Review)' : 'Weekly Activity Sheet (Saturday Submission)'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isAdmin
              ? 'Review employee Google Sheet format weekly submissions and export official Excel files.'
              : 'Exact Google Sheet view. All daily tasks appear automatically in their hourly slots.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Week Offset Buttons */}
          <div className="flex items-center bg-white rounded-2xl border border-slate-200 p-1 shadow-sm">
            <button
              onClick={() => setWeekOffset(weekOffset - 1)}
              className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-600 transition-colors cursor-pointer"
              title="Previous Week"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-xs font-bold text-slate-700">
              {weekOffset === 0 ? 'This Week' : weekOffset === -1 ? 'Last Week' : `${startDate} to ${endDate}`}
            </span>
            <button
              onClick={() => setWeekOffset(weekOffset + 1)}
              className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-600 transition-colors cursor-pointer"
              title="Next Week"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Download Excel */}
          <button
            onClick={handleDownloadExcel}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Download Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Admin Employee Selector Bar */}
      {isAdmin && (
        <div className="bg-amber-50/70 p-4 rounded-2xl border-2 border-amber-300 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900">
              <Users className="h-4 w-4 text-solar-600" />
              <span>Select Employee to Review:</span>
            </div>
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-amber-300 text-xs font-bold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 shadow-xs"
            >
              {employees.length === 0 ? (
                <option value="">Loading staff members...</option>
              ) : (
                employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_id} — {emp.designation})
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold bg-amber-100 text-amber-900 px-3 py-1 rounded-xl border border-amber-300">
              {totalEntriesInWeek} tasks submitted this week
            </span>
            <span className="text-xs font-semibold text-slate-500 hidden sm:inline">
              Official MB Solar Hub Google Sheet Format
            </span>
          </div>
        </div>
      )}

      {/* Info notice */}
      <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">
            {isAdmin ? 'Management Weekly Review Mode:' : 'How the Saturday Weekly Submission Works:'}
          </p>
          <p className="mt-0.5 text-amber-800">
            {isAdmin
              ? `Reviewing ${weeklyData?.employee_name || 'selected employee'}'s full Monday-Saturday hourly log. You can review all tasks and download the official Excel report.`
              : 'All tasks you save in Daily Work automatically appear in the slots below. On Saturday, review the full grid, click Submit Full Week to Management below, or download the official Excel sheet!'}
          </p>
        </div>
      </div>

      {/* Official Google Sheet Banner */}
      <div className="bg-amber-400 text-slate-900 rounded-2xl p-4 shadow-sm border border-amber-500/40">
        <div className="text-center font-black text-sm tracking-wide uppercase">
          MB Solar Hub (India's #1 Solar Aggregator Platform) — Daily Activity Sheet
        </div>
        <div className="mt-2 pt-2 border-t border-amber-500/30 flex flex-wrap justify-between items-center text-xs font-bold px-2">
          <span>Employee Name: <span className="font-black text-slate-950">{weeklyData?.employee_name || (isAdmin ? 'Select Staff' : user?.full_name)}</span></span>
          <span>Designation: <span className="font-black text-slate-950">{weeklyData?.designation || (isAdmin ? '--' : user?.designation)}</span></span>
          <span>ID: <span className="font-black text-slate-950">{weeklyData?.employee_code || (isAdmin ? '--' : user?.employee_id)}</span></span>
          <span>Week: <span className="font-black text-slate-950">{startDate} to {endDate}</span></span>
        </div>
      </div>

      {/* Main Interactive Table (Google Sheet Style) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-slate-800 text-white text-[11px] font-bold uppercase tracking-wider divide-x divide-slate-700">
                <th className="p-3 w-28 text-center bg-slate-900">DATE</th>
                {HOURLY_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className={`p-3 text-center ${
                      col.isLunch ? 'bg-purple-900 text-purple-200 w-28' : 'w-36'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-12 text-center text-slate-400 font-semibold">
                    Loading your weekly sheet...
                  </td>
                </tr>
              ) : (
                weeklyData?.daily_items?.map((day) => {
                  const dateObj = new Date(day.date + 'T00:00:00');
                  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
                  const leaveCtx = day.leave_context || {};
                  const hasPartialOff =
                    leaveCtx.off_kind === 'half_day_morning' ||
                    leaveCtx.off_kind === 'half_day_afternoon' ||
                    leaveCtx.off_kind === 'permission';
                  const isWeekOff = !hasPartialOff && (day.is_weekly_off || day.attendance_status === 'WEEK OFF' || leaveCtx.off_kind === 'weekly_off');
                  const isFullLeave = !hasPartialOff && (leaveCtx.off_kind === 'full_day_leave' || leaveCtx.off_kind === 'holiday' || (day.attendance_status || '').toLowerCase() === 'on_leave');

                  if (isWeekOff || isFullLeave) {
                    const bannerLabel = isWeekOff
                      ? 'WEEK OFF'
                      : leaveCtx.off_kind === 'holiday'
                      ? `HOLIDAY — ${leaveCtx.reason || 'COMPANY HOLIDAY'}`
                      : 'ON APPROVED LEAVE (ACTIVITY SHEET DISABLED)';
                    const rowTone = isWeekOff
                      ? 'bg-sky-50 border-b border-sky-200'
                      : 'bg-purple-50 border-b border-purple-200';
                    const cellTone = isWeekOff
                      ? 'border-r border-sky-200 bg-sky-100/60'
                      : 'border-r border-purple-200 bg-purple-100/60';
                    const textTone = isWeekOff ? 'text-sky-800' : 'text-purple-800';
                    const bgBannerTone = isWeekOff ? 'bg-sky-100/30' : 'bg-purple-100/30';

                    return (
                      <tr key={day.date} className={rowTone}>
                        <td className={`p-3 text-center font-bold text-slate-900 ${cellTone}`}>
                          <div>{day.date}</div>
                          <div className={`text-[10px] font-bold uppercase ${textTone}`}>{dayName}</div>
                        </td>
                        <td
                          colSpan={9}
                          className={`p-4 text-center font-black text-xs sm:text-sm tracking-widest uppercase ${textTone} ${bgBannerTone}`}
                        >
                          {bannerLabel}
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={day.date} className="hover:bg-slate-50/70 transition-colors divide-x divide-slate-200">
                      {/* Date Column */}
                      <td className="p-3 text-center font-bold text-slate-900 bg-slate-50/50">
                        <div>{day.date}</div>
                        <div className="text-[10px] text-slate-500 font-bold uppercase">{dayName}</div>
                        {day.attendance_status && day.attendance_status !== 'Absent' && (
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded text-[9px] font-bold capitalize ${
                              day.attendance_status.toLowerCase().includes('leave')
                                ? 'bg-purple-100 text-purple-800'
                                : day.attendance_status.toLowerCase().includes('half')
                                ? 'bg-indigo-100 text-indigo-800'
                                : day.attendance_status.toLowerCase().includes('late')
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {day.attendance_status.replace(/_/g, ' ')}
                          </span>
                        )}
                      </td>

                      {/* Hourly Slot Columns */}
                      {HOURLY_COLUMNS.map((col) => {
                        if (col.isLunch) {
                          return (
                            <td
                              key={col.key}
                              className="p-2 text-center bg-purple-50 text-purple-900 font-bold text-[11px] align-middle"
                            >
                              LUNCH BREAK
                            </td>
                          );
                        }

                        const entry = getEntryForSlot(day, col);
                        const isHalfMorningOff = leaveCtx.off_kind === 'half_day_morning' && col.start < '13:30';
                        const isHalfAfternoonOff = leaveCtx.off_kind === 'half_day_afternoon' && col.start >= '13:30';
                        const isPermissionSlot =
                          leaveCtx.off_kind === 'permission' &&
                          leaveCtx.permission_start &&
                          leaveCtx.permission_end &&
                          col.start < leaveCtx.permission_end &&
                          col.end > leaveCtx.permission_start;
                        const slotDisabledLabel = (isHalfMorningOff || isHalfAfternoonOff)
                          ? 'HALF DAY OFF'
                          : isPermissionSlot
                          ? 'PERMISSION'
                          : null;

                        return (
                          <td
                            key={col.key}
                            className="p-2.5 align-top relative group min-h-[60px]"
                          >
                            {slotDisabledLabel && !entry ? (
                              <div className="w-full h-full min-h-[50px] rounded-xl bg-slate-100/90 border border-slate-200 flex items-center justify-center text-[10px] font-bold tracking-wider text-slate-500 select-none">
                                {slotDisabledLabel}
                              </div>
                            ) : entry ? (
                              <div
                                onClick={() => openSlotModal(day.date, col, entry)}
                                className="p-2 rounded-xl bg-amber-50/80 hover:bg-amber-100/80 border border-amber-200/80 cursor-pointer transition-all text-xs shadow-xs"
                                title={isAdmin ? "Click to view task details" : "Click to edit task"}
                              >
                                <p className="font-bold text-slate-900 line-clamp-3 leading-snug">
                                  {entry.description}
                                </p>
                                {entry.details && (
                                  <p className="text-[10px] text-slate-600 mt-1 line-clamp-2 italic">
                                    {entry.details}
                                  </p>
                                )}
                                <div className="mt-1.5 flex items-center justify-between text-[9px]">
                                  <span className={`px-1.5 py-0.5 rounded font-bold ${
                                    entry.is_submitted
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {entry.is_submitted ? 'Submitted' : 'Draft'}
                                  </span>
                                  {isAdmin ? (
                                    <Eye className="h-3.5 w-3.5 text-slate-400 group-hover:text-amber-600 transition-colors" />
                                  ) : (
                                    <Edit2 className="h-3 w-3 text-amber-600 opacity-60 group-hover:opacity-100" />
                                  )}
                                </div>
                              </div>
                            ) : isAdmin ? (
                              <div className="w-full h-full min-h-[50px] rounded-xl flex items-center justify-center text-slate-300 text-xs select-none">
                                --
                              </div>
                            ) : (
                              <button
                                onClick={() => openSlotModal(day.date, col, null)}
                                className="w-full h-full min-h-[50px] rounded-xl border border-dashed border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 flex items-center justify-center text-slate-300 hover:text-amber-700 transition-all cursor-pointer group/btn"
                                title={`Add task for ${col.label}`}
                              >
                                <Plus className="h-4 w-4 opacity-40 group-hover/btn:opacity-100" />
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* BOTTOM SUBMISSION BAR (Exactly as user requested) */}
        <div className="p-6 bg-slate-50 border-t border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-slate-900">
              Week Summary: <span className="text-solar-600">{totalEntriesInWeek} tasks recorded</span>
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Scheduled: {weeklyData?.scheduled_working_days || 6} days &nbsp;|&nbsp; Present: {weeklyData?.present_days || 0} days &nbsp;|&nbsp; Hours: {weeklyData?.total_work_hours || '0.00'} hrs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Download Excel */}
            <button
              onClick={handleDownloadExcel}
              className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Download Excel</span>
            </button>

            {/* Submit Full Week to Management / Review Status */}
            {isAdmin ? (
              <span className={`flex items-center gap-2 px-5 py-3 text-xs font-bold rounded-2xl border ${
                hasUnsubmittedInWeek
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  {hasUnsubmittedInWeek
                    ? 'Status: Work In Progress / Draft (Not submitted by employee yet)'
                    : 'Status: Submitted to Management (Ready for Admin Review)'}
                </span>
              </span>
            ) : hasUnsubmittedInWeek ? (
              <button
                onClick={handleSubmitEntireWeek}
                disabled={submittingWeek}
                className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-lg shadow-amber-500/25 disabled:opacity-50 transition-all cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>{submittingWeek ? 'Submitting Week...' : 'Submit Full Week to Management'}</span>
              </button>
            ) : (
              <span className="flex items-center gap-2 px-5 py-3 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-2xl border border-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Week's Activity Sheet Submitted to Management
              </span>
            )}
          </div>
        </div>
      </div>

      {weekSubmittedMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <span>{weekSubmittedMsg}</span>
        </div>
      )}

      {/* Modal for Quick Slot Add / Edit (Employee) or Task Details Review (Admin) */}
      {activeSlotModal && (
        <Modal
          isOpen={!!activeSlotModal}
          onClose={() => setActiveSlotModal(null)}
          title={
            isAdmin
              ? `Task Details — ${activeSlotModal.date} (${activeSlotModal.slot.label})`
              : `${activeSlotModal.entry ? 'Edit' : 'Add'} Task for ${activeSlotModal.date} (${activeSlotModal.slot.label})`
          }
        >
          {isAdmin ? (
            /* Admin Review View (Read-Only Inspection Mode) */
            <div className="space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex flex-wrap justify-between items-center gap-2">
                <div>
                  <span className="text-slate-500 font-semibold">Staff Member: </span>
                  <span className="font-bold text-slate-900">{weeklyData?.employee_name || 'Employee'}</span>
                  <span className="text-slate-400 ml-1">({weeklyData?.employee_code || '--'})</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  activeSlotModal.entry?.is_submitted
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                }`}>
                  {activeSlotModal.entry?.is_submitted ? 'Submitted to Management' : 'Draft / In Progress'}
                </span>
              </div>

              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl">
                <span className="block text-[10px] font-black uppercase tracking-wider text-amber-900 mb-1.5">
                  Work Activity Description
                </span>
                <p className="text-sm font-bold text-slate-900 whitespace-pre-wrap leading-relaxed">
                  {activeSlotModal.entry?.description || 'No description recorded.'}
                </p>
              </div>

              <div className="p-4 bg-white border border-slate-200 rounded-2xl">
                <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Details / Metrics / Follow-ups
                </span>
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {activeSlotModal.entry?.details || 'No additional metrics or details entered for this slot.'}
                </p>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setActiveSlotModal(null)}
                  className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer shadow-sm transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            /* Employee Add / Edit Form */
            <form onSubmit={handleSaveSlotEntry} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Work Activity Description *
                </label>
                <input
                  type="text"
                  required
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="e.g. Huddle meet with team, or Called vendors in given district..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Details / Metrics / Follow-ups (Optional)
                </label>
                <textarea
                  rows={3}
                  value={taskDetails}
                  onChange={(e) => setTaskDetails(e.target.value)}
                  placeholder="e.g. Sent messages and did calls to vendors(33). Onboarded 1 vendor..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                {activeSlotModal.entry ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteSlotEntry(activeSlotModal.entry.id)}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-xl font-bold transition-colors flex items-center gap-1"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete</span>
                  </button>
                ) : <div />}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSlotModal(null)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingSlot}
                    className="px-5 py-2 rounded-xl bg-solar-500 text-white font-bold hover:bg-solar-600"
                  >
                    {savingSlot ? 'Saving...' : 'Save to Sheet'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
};

export default WeeklySheet;
