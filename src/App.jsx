import { Navigate, Route, Routes } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api.js";
import Layout from "./components/Layout.jsx";
import { ToastProvider } from "./components/UI.jsx";
import HomePage from "./pages/HomePage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import Onboarding from "./pages/Onboarding.jsx";
import InvitePage from "./pages/InvitePage.jsx";
import Overview from "./pages/Overview.jsx";
import Suppliers from "./pages/Suppliers.jsx";
import SupplierDetail from "./pages/SupplierDetail.jsx";
import BankVerification from "./pages/BankVerification.jsx";
import BankVerificationDetail from "./pages/BankVerificationDetail.jsx";
import Payments from "./pages/Payments.jsx";
import PaymentDetail from "./pages/PaymentDetail.jsx";
import Alerts from "./pages/Alerts.jsx";
import EmailIntegration from "./pages/EmailIntegration.jsx";
import Employees from "./pages/Employees.jsx";
import AuditLogs from "./pages/AuditLogs.jsx";
import Settings from "./pages/Settings.jsx";

export default function App() {
  const me = useQuery(api.users.me);
  return (
    <ToastProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/login"
          element={me ? <Navigate to="/app" replace /> : <AuthPage />}
        />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/app" element={<Layout me={me} />}>
          <Route index element={<Overview />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="suppliers/:supplierId" element={<SupplierDetail />} />
          <Route path="bank-verification" element={<BankVerification />} />
          <Route path="bank-verification/:caseId" element={<BankVerificationDetail />} />
          <Route path="payments" element={<Payments />} />
          <Route path="payments/:paymentId" element={<PaymentDetail />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="email-integration" element={<EmailIntegration />} />
          <Route path="employees" element={<Employees />} />
          <Route path="audit" element={<AuditLogs />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ToastProvider>
  );
}
