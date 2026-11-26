import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AppLayout from './components/layout/AppLayout';
import Login from './pages/Login';
import Register from './pages/Register';
import EmployeeDashboard from './pages/EmployeeDashboard';
import DailyWork from './pages/DailyWork';
import WeeklySheet from './pages/WeeklySheet';
import AttendanceHistory from './pages/AttendanceHistory';
import WeeklySchedule from './pages/WeeklySchedule';
import Requests from './pages/Requests';
import Profile from './pages/Profile';

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import Employees from './pages/admin/Employees';
import EmployeeDetails from './pages/admin/EmployeeDetails';
import AttendanceReview from './pages/admin/AttendanceReview';
import WorkReports from './pages/admin/WorkReports';

const ProtectedRoute = ({ children, requireAdmin = false }) => {
  const { isAuthenticated, isAdmin, loading } = useAuth();

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />;
  }

  return children;
};

const RootRedirect = () => {
  const { isAdmin } = useAuth();
  return isAdmin ? <Navigate to="/admin" replace /> : <EmployeeDashboard />;
};

const EmployeeOnlyRoute = ({ children }) => {
  const { isAdmin } = useAuth();
  return isAdmin ? <Navigate to="/admin" replace /> : children;
};

export const App = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Protected Routes inside AppLayout */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            {/* Root / Dashboard */}
            <Route index element={<RootRedirect />} />

            {/* Shared Profile & Password Route */}
            <Route path="profile" element={<Profile />} />

            {/* Employee Views (Admin redirected to /admin) */}
            <Route path="work" element={<EmployeeOnlyRoute><DailyWork /></EmployeeOnlyRoute>} />
            <Route path="weekly-sheet" element={<EmployeeOnlyRoute><WeeklySheet /></EmployeeOnlyRoute>} />
            <Route path="attendance-history" element={<EmployeeOnlyRoute><AttendanceHistory /></EmployeeOnlyRoute>} />
            <Route path="schedule" element={<Navigate to="/weekly-sheet" replace />} />
            <Route path="requests" element={<EmployeeOnlyRoute><Requests /></EmployeeOnlyRoute>} />

            {/* Admin (Sir) Views */}
            <Route
              path="admin"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/employees"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <Employees />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/employees/:id"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <EmployeeDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin/attendance"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <AttendanceReview />
                </ProtectedRoute>
              }
            />
            <Route path="admin/reports" element={<Navigate to="/admin/weekly-sheets" replace />} />
            <Route
              path="admin/weekly-sheets"
              element={
                <ProtectedRoute requireAdmin={true}>
                  <WeeklySheet />
                </ProtectedRoute>
              }
            />
            <Route path="admin/settings" element={<Navigate to="/admin" replace />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
