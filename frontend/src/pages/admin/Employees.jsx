import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getEmployees, createEmployee, deleteEmployee } from '../../services/employees';
import Modal from '../../components/common/Modal';
import { getDayName, formatDate } from '../../utils/formatters';
import { Users, UserPlus, Eye, Shield, CheckCircle2, Trash2 } from 'lucide-react';

export const Employees = () => {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteMsg, setDeleteMsg] = useState(null);
  const navigate = useNavigate();

  // Form states
  const [empId, setEmpId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [designation, setDesignation] = useState('Business Analyst');
  const [role, setRole] = useState('employee');
  const [employmentType, setEmploymentType] = useState('employee');
  const [weeklyOff, setWeeklyOff] = useState(-1); // -1=Flexible (No Fixed Day)
  const [activeCategoryTab, setActiveCategoryTab] = useState('employee'); // 'employee' | 'intern' | 'all'
  const [error, setError] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getEmployees();
      setEmployees(data);
    } catch (err) {
      console.error('Error fetching employees:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await createEmployee({
        employee_id: empId,
        full_name: fullName,
        email,
        designation,
        role,
        employment_type: employmentType,
        weekly_off_day: parseInt(weeklyOff, 10),
      });
      setIsModalOpen(false);
      setEmpId('');
      setFullName('');
      setEmail('');
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create employee');
    }
  };

  const handleDeleteEmployee = async (emp) => {
    if (window.confirm(`Are you sure you want to permanently delete employee "${emp.full_name}" (${emp.employee_id})? This will remove all their records.`)) {
      setDeletingId(emp.id);
      try {
        await deleteEmployee(emp.id);
        setDeleteMsg(`Employee ${emp.full_name} (${emp.employee_id}) deleted successfully.`);
        setTimeout(() => setDeleteMsg(null), 4000);
        loadData();
      } catch (err) {
        alert(err.response?.data?.detail || 'Failed to delete employee account.');
      } finally {
        setDeletingId(null);
      }
    }
  };

  const employeeCount = employees.filter((e) => e.role !== 'admin' && e.employment_type !== 'intern').length;
  const internCount = employees.filter((e) => e.employment_type === 'intern').length;

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (activeCategoryTab === 'employee') {
        return emp.role !== 'admin' && emp.employment_type !== 'intern';
      }
      if (activeCategoryTab === 'intern') {
        return emp.employment_type === 'intern';
      }
      return true;
    });
  }, [employees, activeCategoryTab]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-900">Employee Management</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage employee accounts, designations, and flexible weekly offs.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-solar-500 hover:bg-solar-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 transition-all shrink-0 cursor-pointer"
        >
          <UserPlus className="h-4 w-4" />
          <span>Add Employee</span>
        </button>
      </div>

      {deleteMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{deleteMsg}</span>
        </div>
      )}

      {/* Category Tabs: Separate Employees and Interns */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold">
          <button
            onClick={() => setActiveCategoryTab('employee')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all cursor-pointer ${
              activeCategoryTab === 'employee'
                ? 'bg-white text-solar-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4 text-solar-600" />
            <span>Employees ({employeeCount})</span>
          </button>

          <button
            onClick={() => setActiveCategoryTab('intern')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all cursor-pointer ${
              activeCategoryTab === 'intern'
                ? 'bg-white text-purple-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="h-4 w-4 text-purple-600" />
            <span>Interns ({internCount})</span>
          </button>

          <button
            onClick={() => setActiveCategoryTab('all')}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all cursor-pointer ${
              activeCategoryTab === 'all'
                ? 'bg-white text-slate-900 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>All Staff ({employees.length})</span>
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-100">
              <tr>
                <th className="px-6 py-4">Employee ID</th>
                <th className="px-6 py-4">Full Name</th>
                <th className="px-6 py-4">Email</th>
                <th className="px-6 py-4">Designation</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Weekly Off</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-6 py-8 text-center text-slate-400">
                    Loading employee directory...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-6 py-8 text-center text-slate-400">
                    No {activeCategoryTab === 'intern' ? 'interns' : 'employees'} registered yet.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/50">
                    <td className="px-6 py-4 font-mono font-bold text-slate-900">
                      {emp.employee_id}
                    </td>
                    <td className="px-6 py-4 font-bold text-slate-900">
                      {emp.full_name}
                    </td>
                    <td className="px-6 py-4 text-slate-600">{emp.email}</td>
                    <td className="px-6 py-4 font-medium text-slate-800">
                      {emp.designation}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          emp.role === 'admin' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {emp.role}
                        </span>
                        {emp.role !== 'admin' && (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            emp.employment_type === 'intern'
                              ? 'bg-purple-100 text-purple-800 border border-purple-200'
                              : 'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}>
                            {emp.employment_type === 'intern' ? 'Intern' : 'Employee'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-medium text-solar-700">
                      {getDayName(emp.current_weekly_off)}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        emp.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {emp.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => navigate(`/admin/employees/${emp.id}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                        title="View employee records"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Records</span>
                      </button>

                      {emp.role !== 'admin' && (
                        <button
                          onClick={() => handleDeleteEmployee(emp)}
                          disabled={deletingId === emp.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
                          title={`Delete employee ${emp.full_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{deletingId === emp.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Employee Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Register New Employee"
      >
        {error && (
          <div className="mb-4 p-3 bg-rose-50 text-rose-700 text-xs rounded-xl font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
              Employee ID *
            </label>
            <input
              type="text"
              required
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              placeholder="e.g. MB-003"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Amit Kumar"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
              Work Email *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="amit@mbsolarhub.com"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
              Designation *
            </label>
            <input
              type="text"
              required
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Business Analyst, Solar Technical Lead"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Note: No rigid department categorization. Employees may perform calling, analysis, or technical tasks.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                System Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="employee">Employee</option>
                <option value="admin">Admin / Management</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Category
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              >
                <option value="employee">Employee</option>
                <option value="intern">Intern</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Weekly Off
              </label>
              <select
                value={weeklyOff}
                onChange={(e) => setWeeklyOff(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="-1">Flexible (No Fixed Day)</option>
                <option value="6">Sunday</option>
                <option value="0">Monday</option>
                <option value="1">Tuesday</option>
                <option value="2">Wednesday</option>
                <option value="3">Thursday</option>
                <option value="4">Friday</option>
                <option value="5">Saturday</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-solar-500 hover:bg-solar-600 text-white font-bold shadow-md shadow-amber-500/20"
            >
              Create Account
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Employees;
