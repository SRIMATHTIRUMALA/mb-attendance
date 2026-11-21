import React, { useState } from 'react';
import { Trash2, Edit3, Clock } from 'lucide-react';
import { updateDailyWork, deleteDailyWork } from '../../services/work';

export const WorkEntryList = ({ entries, onRefresh }) => {
  const [editingId, setEditingId] = useState(null);
  const [editDesc, setEditDesc] = useState('');
  const [editDetails, setEditDetails] = useState('');

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setEditDesc(entry.work_description);
    setEditDetails(entry.work_details || '');
  };

  const saveEdit = async (id) => {
    try {
      await updateDailyWork(id, {
        work_description: editDesc,
        work_details: editDetails,
      });
      setEditingId(null);
      onRefresh();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update entry');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this activity entry?')) {
      try {
        await deleteDailyWork(id);
        onRefresh();
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete entry');
      }
    }
  };

  if (!entries || entries.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center text-slate-400">
        <p className="text-sm font-medium text-slate-600">No work activities recorded for this date yet.</p>
        <p className="text-xs text-slate-400 mt-1">
          Select a time slot above and click <b>Save Activity to Daily Sheet</b> to add your morning huddle, vendor calls, or meetings.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Table Header */}
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Today's Logged Activities (MB Solar Hub Activity Sheet)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {entries.length} {entries.length === 1 ? 'slot' : 'slots'} recorded for this date
          </p>
        </div>
      </div>

      {/* Clean Compact Table View */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <th className="px-5 py-3 w-44">Time Slot</th>
              <th className="px-5 py-3">Task Description & Details</th>
              <th className="px-4 py-3 w-24 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry) => (
              <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                {/* Time Slot Column */}
                <td className="px-5 py-3.5 align-top font-bold text-slate-800 whitespace-nowrap">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>
                      {entry.start_time && entry.end_time
                        ? `${entry.start_time.slice(0, 5)} - ${entry.end_time.slice(0, 5)}`
                        : entry.start_time || 'General Task'}
                    </span>
                  </div>
                </td>

                {/* Description Column */}
                <td className="px-5 py-3.5 align-top">
                  {editingId === entry.id ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                      />
                      <textarea
                        rows={2}
                        value={editDetails}
                        onChange={(e) => setEditDetails(e.target.value)}
                        placeholder="Details or notes..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                      />
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => saveEdit(entry.id)}
                          className="px-3 py-1 text-xs bg-solar-500 text-white font-bold rounded-lg hover:bg-solar-600"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="font-bold text-slate-900 text-sm leading-snug">
                        {entry.work_description}
                      </p>
                      {entry.work_details && (
                        <p className="text-slate-600 text-xs mt-1 whitespace-pre-line bg-slate-50 p-2 rounded-lg border border-slate-100">
                          {entry.work_details}
                        </p>
                      )}
                    </div>
                  )}
                </td>

                {/* Actions Column */}
                <td className="px-4 py-3.5 align-top text-center whitespace-nowrap">
                  {editingId !== entry.id && (
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => startEdit(entry)}
                        title="Edit Task"
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(entry.id)}
                        title="Delete Task"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default WorkEntryList;
