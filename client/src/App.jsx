import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, useRole } from './store/authStore';
import { Spinner } from './components/ui';
import { pages } from './pages';

// Auth screens and the app shell are split out too, so the login page stays light
// and the signed-in shell (sockets, layout) is only downloaded after login.
const AppLayout = lazy(() => import('./components/layout/AppLayout'));
const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const Onboarding = lazy(() => import('./pages/auth/Onboarding'));
const { Overview, Projects, ProjectDetail, Issues, IssueDetail, Board, Sprints, Requests, RequestDetail, Approvals, Deployments, Notifications, ActivityLogs, Members, Analytics, Settings } = pages;

function RequireAuth({ children }) {
  const token = useAuth((s) => s.token);
  const workspaces = useAuth((s) => s.workspaces);
  const location = useLocation();
  if (!token) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!workspaces.length) return <Navigate to="/onboarding" replace />;
  return children;
}

function ManagersOnly({ children }) {
  const role = useRole();
  return ['ADMIN', 'MANAGER'].includes(role) ? children : <Navigate to="/" replace />;
}

function GuestOnly({ children }) {
  const token = useAuth((s) => s.token);
  return token ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Suspense fallback={<Spinner className="h-full" />}>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<Overview />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="issues" element={<Issues />} />
          <Route path="issues/:key" element={<IssueDetail />} />
          <Route path="board" element={<Board />} />
          <Route path="sprints" element={<Sprints />} />
          <Route path="requests/cmr" element={<Requests type="CMR" />} />
          <Route path="requests/infra" element={<Requests type="INFRA" />} />
          <Route path="requests/mcr" element={<Requests type="MCR" />} />
          <Route path="requests/:id" element={<RequestDetail />} />
          <Route path="approvals" element={<ManagersOnly><Approvals /></ManagersOnly>} />
          <Route path="deployments" element={<Deployments />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="activity" element={<ActivityLogs />} />
          <Route path="members" element={<Members />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
