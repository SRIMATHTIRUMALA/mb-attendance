import React, { useState, useEffect } from 'react';
import { getCorrectionRequests, createCorrectionRequest } from '../services/requests';
import StatusBadge from '../components/common/StatusBadge';
import { formatDate } from '../utils/formatters';
import { PlusCircle, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';

export const Requests = () => {
  const [corrections, setCorrections] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const [correctionType, setCorrectionType] = useState('check_in');
  const [targetDate, setTargetDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [actualTime, setActualTime] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState(null);

  const loadCorrections = async () => {
    setLoading(true);
    try {
      const data = await getCorrectionRequests();
      setCorrections(data);
    } catch (err) {
      console.error('Error loading punch corrections:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCorrections();
  }, []);

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      alert('Please enter a valid reason for the correction request.');
      return;
    }

    setSubmitting(true);
    try {
      await createCorrectionRequest({
        request_type: correctionType,
        target_date: targetDate,
        requested_time: actualTime ? `${targetDate}T${actualTime}:00` : null,
        reason: reason.trim(),
      });
      setSubmitMsg('Punch correction submitted to Sir for review!');
      setReason('');
      setActualTime('');
      loadCorrections();
      setTimeout(() => setSubmitMsg(null), 4000);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to submit correction request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-slate-900">Punch Corrections</h1>
        <p className="text-xs text-slate-500 mt-1">
          Submit a correction request if you experienced network delays, client meetings, or missed punch check-in/out.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Correction Form */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-1">
          <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-solar-600" />
            Request Punch Correction
          </h3>

          {submitMsg && (
            <div className="mb-4 p-3.5 bg-emerald-50 text-emerald-800 text-xs font-bold rounded-2xl border border-emerald-200 flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{submitMsg}</span>
            </div>
          )}

          <form onSubmit={handleCorrectionSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Correction Type
              </label>
              <select
                value={correctionType}
                onChange={(e) => setCorrectionType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              >
                <option value="check_in">Late Check-in (after 10:00 AM)</option>
                <option value="check_out">Late Checkout (after 7:00 PM)</option>
                <option value="lunch_out">Lunch Out Correction</option>
                <option value="lunch_in">Lunch In Correction</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Actual Time (IST) *
              </label>
              <input
                type="time"
                required
                value={actualTime}
                onChange={(e) => setActualTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Reason for Delay / Correction *
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Vendor site visit, morning team huddle outside, or connectivity delay..."
                className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-solar-500 hover:bg-solar-600 text-white font-bold rounded-2xl shadow-md shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit to Sir'}
            </button>
          </form>
        </div>

        {/* Correction History Table */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 lg:col-span-2">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-solar-600" />
              My Punch Correction Requests ({corrections.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">
              Reviewed by Management
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Sir's Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="5" className="px-4 py-8 text-center text-slate-400 font-semibold">
                      Loading punch requests...
                    </td>
                  </tr>
                ) : corrections.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-4 py-8 text-center text-slate-400">
                      No correction requests submitted.
                    </td>
                  </tr>
                ) : (
                  corrections.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {formatDate(c.target_date)}
                      </td>
                      <td className="px-4 py-3 capitalize font-semibold text-slate-700">
                        {c.request_type.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">{c.reason}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-500 italic">
                        {c.review_notes || '--'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Requests;
