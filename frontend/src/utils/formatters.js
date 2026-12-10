export const formatDate = (dateStr) => {
  if (!dateStr) return '--';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export const formatTime = (isoStr) => {
  if (!isoStr) return '--';
  const d = new Date(isoStr);
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

export const getDayName = (dayIndex) => {
  if (dayIndex === -1 || dayIndex === null || dayIndex === undefined) {
    return 'Flexible (No Fixed Day)';
  }
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return days[dayIndex] || 'Flexible (No Fixed Day)';
};

export const formatCycleTitle = (startIso, endIso) => {
  if (!startIso || !endIso) return '';
  const parseLocal = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const s = parseLocal(startIso);
  const e = parseLocal(endIso);
  const monthTitle = e.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const fmtShort = (dt) => dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  return `${monthTitle}: ${fmtShort(s)} – ${fmtShort(e)}`;
};
