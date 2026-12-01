import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  LayoutDashboard,
  Clock,
  Briefcase,
  Calendar,
  CalendarCheck,
  FileText,
  Users,
  ShieldCheck,
  ClipboardList,
  Table,
  KeyRound,
  X
} from 'lucide-react';

export const Sidebar = ({ mobileOpen = false, onClose }) => {
  const { user, isAdmin } = useAuth();

  const employeeLinks = [
    { to: '/', label: 'My Dashboard', icon: LayoutDashboard },
    { to: '/work', label: 'Daily Work', icon: Clock },
    { to: '/weekly-sheet', label: 'Weekly Sheet (Saturday)', icon: Table },
    { to: '/attendance-history', label: 'Attendance History', icon: Calendar },
    { to: '/requests', label: 'Leaves & Permissions', icon: CalendarCheck },
    { to: '/profile', label: 'My Profile & Password', icon: KeyRound },
  ];

  const adminLinks = [
    { to: '/admin', label: 'Admin Overview', icon: ShieldCheck },
    { to: '/admin/employees', label: 'Employee Management', icon: Users },
    { to: '/admin/attendance', label: 'Attendance Review', icon: Clock },
    { to: '/admin/weekly-sheets', label: 'Employee Weekly Sheets', icon: Table },
    { to: '/profile', label: 'My Profile & Password', icon: KeyRound },
  ];

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
      isActive
        ? 'bg-solar-500 text-white shadow-md shadow-amber-500/25'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  const sidebarBody = (isMobile = false) => (
    <>
      <div className="p-5 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-8 w-2 bg-solar-500 rounded-full" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-400">Navigation</span>
        </div>
        {isMobile && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {isAdmin ? (
          <div>
            <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-solar-700">
              Management (Sir)
            </p>
            <nav className="space-y-1">
              {adminLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/admin'}
                    className={linkClass}
                    onClick={() => isMobile && onClose && onClose()}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        ) : (
          <div>
            <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Employee Portal
            </p>
            <nav className="space-y-1">
              {employeeLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={linkClass}
                    onClick={() => isMobile && onClose && onClose()}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-slate-100 bg-slate-50/50">
        <NavLink
          to="/profile"
          onClick={() => isMobile && onClose && onClose()}
          className="flex items-center gap-3 p-1.5 rounded-2xl hover:bg-white hover:shadow-xs border border-transparent hover:border-slate-200 transition-all cursor-pointer group"
          title="Click to view Profile & Change Password"
        >
          <div className="h-9 w-9 rounded-full bg-solar-100 text-solar-800 font-bold flex items-center justify-center text-sm group-hover:bg-solar-500 group-hover:text-white transition-colors">
            {user?.full_name ? user.full_name[0] : 'U'}
          </div>
          <div className="overflow-hidden flex-1">
            <p className="text-xs font-bold text-slate-900 truncate group-hover:text-solar-700">{user?.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.designation || (isAdmin ? 'Admin (Sir)' : 'Staff')}</p>
          </div>
        </NavLink>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200/80 flex-col h-screen sticky top-0 shrink-0">
        {sidebarBody(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={onClose}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10">
            {sidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
};

export default Sidebar;
