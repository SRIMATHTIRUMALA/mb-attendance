import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';
import { formatDate, getDayName } from '../utils/formatters';
import {
  User,
  ShieldCheck,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Calendar,
  Mail,
  Phone,
  Briefcase,
  IdCard,
  Building,
  CheckCircle2,
  Clock
} from 'lucide-react';

const getInitials = (name) => {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const Profile = () => {
  const { user, isAdmin, updateUser } = useAuth();
  const [profileData, setProfileData] = useState(user || {});
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Edit Profile state (all editable fields: name, email, designation, phone)
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState(user?.full_name || '');
  const [editEmail, setEditEmail] = useState(user?.email || '');
  const [editDesignation, setEditDesignation] = useState(user?.designation || '');
  const [phoneVal, setPhoneVal] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState(null);
  const [profileError, setProfileError] = useState(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState(null);
  const [passwordError, setPasswordError] = useState(null);

  // Admin Test Email state
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState(null);

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setTestEmailResult(null);
    try {
      const res = await api.post('/reports/test-email');
      if (res.data?.success) {
        setTestEmailResult({ ok: true, text: `Test email sent to ${res.data.recipient}` });
      } else {
        setTestEmailResult({ ok: false, text: res.data?.error || 'Failed to send test email.' });
      }
    } catch (err) {
      setTestEmailResult({ ok: false, text: err.response?.data?.detail || 'Failed to send test email.' });
    } finally {
      setSendingTestEmail(false);
    }
  };

  useEffect(() => {
    const fetchFreshProfile = async () => {
      setLoadingProfile(true);
      try {
        const res = await api.get('/auth/me');
        setProfileData(res.data);
        setEditName(res.data.full_name || '');
        setEditEmail(res.data.email || '');
        setEditDesignation(res.data.designation || '');
        setPhoneVal(res.data.phone || '');
        updateUser(res.data);
      } catch (err) {
        console.error('Failed to fetch profile:', err);
      } finally {
        setLoadingProfile(false);
      }
    };
    fetchFreshProfile();
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setPhoneMsg(null);
    setProfileError(null);
    try {
      const res = await api.patch('/auth/profile', {
        full_name: editName,
        email: editEmail,
        designation: editDesignation,
        phone: phoneVal,
      });
      const updated = { ...profileData, ...res.data };
      setProfileData(updated);
      updateUser(updated);
      setEditingProfile(false);
      setPhoneMsg('Profile details updated successfully!');
      setTimeout(() => setPhoneMsg(null), 4000);
    } catch (err) {
      setProfileError(err.response?.data?.detail || 'Failed to update profile details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.post('/auth/change-password', {
        current_password: currentPassword || null,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      setPasswordMsg(res.data.message || 'Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordMsg(null), 5000);
    } catch (err) {
      setPasswordError(err.response?.data?.detail || 'Failed to change password. Please verify your details.');
    } finally {
      setSavingPassword(false);
    }
  };

  const initials = getInitials(profileData.full_name);
  const weeklyOffName = getDayName(profileData.weekly_off_day ?? -1);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-solar-50 text-solar-700 border border-solar-200">
              Account Center
            </span>
            <span className="text-xs text-slate-400">
              User ID: <strong className="font-mono text-slate-700">{profileData.employee_id || 'MB-EMP'}</strong>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            My Profile & Password Security
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            View your official employee credentials and update your login password securely.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${
              isAdmin
                ? 'bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
            }`}
          >
            {isAdmin ? 'Admin' : 'Team Member'}
          </span>
        </div>
      </div>

      {phoneMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-xs">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{phoneMsg}</span>
        </div>
      )}

      {/* Main Grid: Profile Info & Change Password */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Official Profile Card (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 overflow-hidden">
            {/* User Avatar & Name */}
            <div className="flex flex-col items-center text-center pb-6 border-b border-slate-100">
              <div className="h-20 w-20 rounded-full bg-gradient-to-tr from-solar-500 to-amber-400 text-white font-black text-2xl flex items-center justify-center shadow-md shadow-amber-500/25 mb-3 border-4 border-white">
                {initials}
              </div>
              <h2 className="text-lg font-black text-slate-900">{profileData.full_name || 'Staff Member'}</h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">{profileData.designation || 'Employee'}</p>
              <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 font-mono">
                <span>ID: {profileData.employee_id}</span>
              </div>
            </div>

            {/* Profile Fields List or Edit Form */}
            {editingProfile ? (
              <form onSubmit={handleSaveProfile} className="pt-5 space-y-3.5 text-xs">
                {profileError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                    {profileError}
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-solar-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-solar-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Designation *
                  </label>
                  <input
                    type="text"
                    required
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-solar-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +91 9876543210"
                    value={phoneVal}
                    onChange={(e) => setPhoneVal(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-solar-500/30"
                  />
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="flex-1 py-2 bg-solar-500 hover:bg-solar-600 text-white rounded-xl font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {savingProfile ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(false);
                      setProfileError(null);
                      setEditName(profileData.full_name || '');
                      setEditEmail(profileData.email || '');
                      setEditDesignation(profileData.designation || '');
                      setPhoneVal(profileData.phone || '');
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="pt-5 space-y-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    Email Address
                  </span>
                  <span className="font-semibold text-slate-800 truncate text-right" title={profileData.email}>
                    {profileData.email}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                    <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                    Designation
                  </span>
                  <span className="font-semibold text-slate-800 text-right">{profileData.designation || 'Staff'}</span>
                </div>

                {!isAdmin && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      Joining Date
                    </span>
                    <span className="font-semibold text-slate-800">{formatDate(profileData.joining_date)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    Weekly Off
                  </span>
                  <span className="font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-lg border border-sky-200">
                    {weeklyOffName}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                    Account Status
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200 text-[11px]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Active
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-medium flex items-center gap-2 shrink-0">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    Contact Phone
                  </span>
                  <span className="font-semibold text-slate-800">{profileData.phone || 'Not set'}</span>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setEditName(profileData.full_name || '');
                      setEditEmail(profileData.email || '');
                      setEditDesignation(profileData.designation || '');
                      setPhoneVal(profileData.phone || '');
                      setEditingProfile(true);
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Edit Profile Details
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Password Management (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="p-2.5 rounded-xl bg-amber-50 text-solar-600 border border-amber-200">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Change Account Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update your credentials so you can log in smoothly without getting locked out.
                </p>
              </div>
            </div>

            {passwordMsg && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{passwordMsg}</span>
              </div>
            )}

            {passwordError && (
              <div className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2 shadow-xs">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
              {/* Current Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Current Password (Optional if you forgot)
                </label>
                <div className="relative">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    placeholder="Enter current password if known..."
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-solar-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent(!showCurrent)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  New Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    required
                    placeholder="Enter at least 6 characters..."
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-solar-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Confirm New Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    placeholder="Re-type new password to confirm..."
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-solar-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm(!showConfirm)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Validation Checklist */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5 text-[11px]">
                <div className="flex items-center gap-1.5 font-semibold">
                  <div className={`h-3.5 w-3.5 rounded-full flex items-center justify-center text-white ${newPassword.length >= 6 ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                    <Check className="h-2.5 w-2.5" />
                  </div>
                  <span className={newPassword.length >= 6 ? 'text-emerald-700' : 'text-slate-500'}>
                    Minimum 6 characters in length
                  </span>
                </div>
                <div className="flex items-center gap-1.5 font-semibold">
                  <div className={`h-3.5 w-3.5 rounded-full flex items-center justify-center text-white ${newPassword && newPassword === confirmPassword ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                    <Check className="h-2.5 w-2.5" />
                  </div>
                  <span className={newPassword && newPassword === confirmPassword ? 'text-emerald-700' : 'text-slate-500'}>
                    New password and confirmation match
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingPassword || newPassword.length < 6 || newPassword !== confirmPassword}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-md shadow-amber-500/25 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{savingPassword ? 'Updating Password...' : 'Save New Password'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Admin Test Email Card */}
          {isAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <Mail className="h-4 w-4 text-solar-600" />
                    <span>Gmail Notification Test</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Send a 1-click test email to verify Admin/Sir Gmail alerts are working.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSendTestEmail}
                  disabled={sendingTestEmail}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shrink-0"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>{sendingTestEmail ? 'Sending...' : 'Send Test Email'}</span>
                </button>
              </div>
              {testEmailResult && (
                <div className={`mt-3 p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${testEmailResult.ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                  {testEmailResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                  <span>{testEmailResult.text}</span>
                </div>
              )}
            </div>
          )}

          {/* Recovery Tips Card */}
          <div className="bg-gradient-to-r from-sky-50 to-indigo-50/60 rounded-2xl border border-sky-200/80 p-5 text-xs text-sky-950">
            <h4 className="font-bold flex items-center gap-2 mb-1 text-sky-900">
              <ShieldCheck className="h-4 w-4 text-sky-600" />
              <span>Forgot Password Outside the App?</span>
            </h4>
            <p className="text-slate-600 leading-relaxed">
              If you ever log out and forget your password, you don't need to worry. Simply click the{' '}
              <strong className="text-slate-800">"Forgot Password?"</strong> button on the login screen. You can
              instantly reset your password by entering your registered email address ({profileData.email}).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
