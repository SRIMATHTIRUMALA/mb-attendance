import React from 'react';

export const StatusBadge = ({ status }) => {
  const norm = (status || '').toLowerCase();
  
  let styles = 'bg-slate-100 text-slate-700 border-slate-200';
  let label = status || 'Unknown';

  if (norm.includes('present') || norm === 'approved' || norm === 'on time') {
    styles = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (norm.includes('late')) {
    styles = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (norm.includes('absent') || norm === 'rejected') {
    styles = 'bg-rose-50 text-rose-700 border-rose-200';
  } else if (norm.includes('weekly off') || norm.includes('holiday')) {
    styles = 'bg-sky-50 text-sky-700 border-sky-200';
  } else if (norm.includes('pending')) {
    styles = 'bg-orange-50 text-orange-700 border-orange-200';
  } else if (norm === 'expired') {
    styles = 'bg-slate-100 text-slate-600 border-slate-300';
  } else if (norm.includes('leave') || norm.includes('on_leave')) {
    styles = 'bg-purple-50 text-purple-700 border-purple-200';
  } else if (norm.includes('half')) {
    styles = 'bg-indigo-50 text-indigo-700 border-indigo-200';
  } else if (norm.includes('permission')) {
    styles = 'bg-cyan-50 text-cyan-700 border-cyan-200';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles}`}>
      {label}
    </span>
  );
};

export default StatusBadge;
