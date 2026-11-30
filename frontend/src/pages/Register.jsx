import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Logo } from '../components/common/Logo';
import { UserPlus, AlertCircle, CheckCircle, ArrowLeft, Briefcase, GraduationCap } from 'lucide-react';

const WEEKDAYS = [
  { value: -1, label: 'Flexible (No Fixed Day)' },
  { value: 6, label: 'Sunday' },
  { value: 0, label: 'Monday' },
  { value: 1, label: 'Tuesday' },
  { value: 2, label: 'Wednesday' },
  { value: 3, label: 'Thursday' },
  { value: 4, label: 'Friday' },
  { value: 5, label: 'Saturday' },
];

const COMMON_DESIGNATIONS = [
  'Business Analyst',
  'Software Engineer',
  'Solar Consultant',
  'Vendor Operations Executive',
  'Marketing Specialist',
  'Field Coordinator',
  'Customer Support Specialist',
];

export const Register = () => {
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    employee_id: '',
    designation: 'Business Analyst',
    employment_type: 'employee',
    phone: '',
    weekly_off_day: -1,
    password: '',
    confirm_password: '',
  });

  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'weekly_off_day' ? parseInt(value, 10) : value,
    }));
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.confirm_password) {
      setError('Passwords do not match. Please verify both fields.');
      return;
    }

    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        full_name: formData.full_name,
        email: formData.email,
        employee_id: formData.employee_id.trim() || undefined,
        designation: formData.designation,
        employment_type: formData.employment_type,
        phone: formData.phone.trim() || undefined,
        weekly_off_day: formData.weekly_off_day,
        password: formData.password,
      };

      await register(payload);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.detail || 'Registration failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-6 relative overflow-hidden">
      {/* Background Ambient Glow */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8 sm:p-10 relative z-10 my-8">
        <div className="flex flex-col items-center text-center mb-6">
          <Logo size="large" />
          <h2 className="text-xl font-black text-slate-800 mt-4 tracking-tight">
            {formData.employment_type === 'intern' ? 'Intern Registration' : 'Employee Registration'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            {formData.employment_type === 'intern'
              ? 'Create your intern account to start logging daily attendance and work records'
              : 'Create your employee account to start logging daily attendance and work records'}
          </p>
        </div>

        {/* Category Switch: Employee vs Intern */}
        <div className="flex rounded-2xl bg-slate-100 p-1.5 border border-slate-200 mb-6 text-xs font-bold">
          <button
            type="button"
            onClick={() => setFormData((prev) => ({ ...prev, employment_type: 'employee' }))}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl transition-all cursor-pointer ${
              formData.employment_type === 'employee'
                ? 'bg-white text-solar-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Briefcase className="h-4 w-4 text-solar-600" />
            <span>Employee</span>
          </button>
          <button
            type="button"
            onClick={() => setFormData((prev) => ({ ...prev, employment_type: 'intern' }))}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl transition-all cursor-pointer ${
              formData.employment_type === 'intern'
                ? 'bg-white text-purple-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="h-4 w-4 text-purple-600" />
            <span>Intern</span>
          </button>
        </div>

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                required
                name="full_name"
                value={formData.full_name}
                onChange={handleChange}
                placeholder="e.g. Ramesh Kumar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Work Email *
              </label>
              <input
                type="email"
                required
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="ramesh@mbsolarhub.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Employee ID */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Employee ID <span className="text-slate-400 font-normal lowercase">(optional)</span>
              </label>
              <input
                type="text"
                name="employee_id"
                value={formData.employee_id}
                onChange={handleChange}
                placeholder="e.g. MB-003 (auto if empty)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>

            {/* Phone */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Phone Number <span className="text-slate-400 font-normal lowercase">(optional)</span>
              </label>
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>
          </div>

          {/* Designation */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Designation *
            </label>
            <input
              type="text"
              required
              list="designations-list"
              name="designation"
              value={formData.designation}
              onChange={handleChange}
              placeholder="e.g. Business Analyst"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
            />
            <datalist id="designations-list">
              {COMMON_DESIGNATIONS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <p className="text-[11px] text-slate-400 mt-1">
              Employees carry specific designations while flexibly handling vendor calls, marketing, or research.
            </p>
          </div>

          {/* Weekly Off Day */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Assigned Weekly Off Day *
            </label>
            <select
              name="weekly_off_day"
              value={formData.weekly_off_day}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
            >
              {WEEKDAYS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              MB Solar Hub operates with flexible schedules (Sunday is not mandatory off).
            </p>
          </div>

          {/* Password fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Password *
              </label>
              <input
                type="password"
                required
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Confirm Password *
              </label>
              <input
                type="password"
                required
                name="confirm_password"
                value={formData.confirm_password}
                onChange={handleChange}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-4 py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-sm shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
          >
            <UserPlus className="h-4 w-4" />
            {loading
              ? 'Creating Account...'
              : `Register as ${formData.employment_type === 'intern' ? 'Intern' : 'Employee'}`}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-100 text-center">
          <p className="text-xs text-slate-500">
            Already have an account?{' '}
            <Link
              to="/login"
              className="text-amber-600 font-bold hover:text-amber-700 transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="h-3 w-3" /> Sign In here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
