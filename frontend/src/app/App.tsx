import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { Sparkles } from "lucide-react";
import { AuthProvider, useAuth } from "../entities/auth/model/auth-context";
import { WorkspaceProvider, useWorkspace } from "../entities/workspace/model/workspace-context";
import { RegisterPage } from "../pages/register/ui/RegisterPage";
import { LoginPage } from "../pages/login/ui/LoginPage";
import { OnboardingPage } from "../pages/onboarding/ui/OnboardingPage";
import { ConfigurationPage } from "../pages/configure-workspace/ui/ConfigurationPage";
import { ReadyPage } from "../pages/ready/ui/ReadyPage";
import { DashboardPage } from "../pages/dashboard/ui/DashboardPage";
import { ClientsPage } from "../pages/clients/ui/ClientsPage";
import { ClientDetailPage } from "../pages/client-detail/ui/ClientDetailPage";
import { OperationalPage } from "../pages/operations/ui/OperationalPage";
import { AutomationsPage } from "../pages/automations/ui/AutomationsPage";
import { ReportsPage } from "../pages/reports/ui/ReportsPage";
import { SettingsPage } from "../pages/settings/ui/SettingsPage";
import { WorkspaceShell } from "../widgets/workspace-shell/ui/WorkspaceShell";

function AppRoutes() {
  const { setup, ready, serverMessage } = useWorkspace();
  const { user, ready: authReady } = useAuth();
  const location = useLocation();
  const requestedOrganizationId = Number(new URLSearchParams(location.search).get("organization_id"));
  const waitingForOrganization = Boolean(user && requestedOrganizationId > 0 && setup?.organizationId !== requestedOrganizationId && !serverMessage);
  if (!authReady || (user && (!ready || waitingForOrganization))) return <div className="loading-screen"><span className="brand-mark"><Sparkles size={19}/></span> Проверяем сессию и загружаем рабочее пространство…</div>;
  if (!user) return <Routes>
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes>;
  return <Routes>
    <Route path="/register" element={<Navigate to="/onboarding" replace />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/configure" element={setup ? <ConfigurationPage /> : <Navigate to="/onboarding" replace />} />
    <Route path="/ready" element={setup ? <ReadyPage /> : <Navigate to="/onboarding" replace />} />
    <Route element={setup ? <WorkspaceShell /> : <Navigate to="/onboarding" replace />}>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/clients" element={<ClientsPage />} />
      <Route path="/clients/:id" element={<ClientDetailPage />} />
      <Route path="/schedule" element={<OperationalPage section="schedule" />} />
      <Route path="/groups" element={<OperationalPage section="groups" />} />
      <Route path="/team" element={<OperationalPage section="team" />} />
      <Route path="/payments" element={<OperationalPage section="payments" />} />
      <Route path="/documents" element={<OperationalPage section="documents" />} />
      <Route path="/tasks" element={<OperationalPage section="tasks" />} />
      <Route path="/automations" element={<AutomationsPage />} />
      <Route path="/reports" element={<ReportsPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<DashboardPage />} />
    </Route>
  </Routes>;
}

export default function App() {
  return <BrowserRouter><AuthProvider><WorkspaceProvider><AppRoutes /></WorkspaceProvider></AuthProvider></BrowserRouter>;
}
