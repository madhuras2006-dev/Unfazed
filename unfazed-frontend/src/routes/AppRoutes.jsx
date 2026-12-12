import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { PageLoader } from '../components/common/Loader.jsx';
import DashboardLayout from '../components/common/DashboardLayout.jsx';
import Landing from '../pages/Landing.jsx';
import NotFound from '../pages/NotFound.jsx';
import Login from '../pages/auth/Login.jsx';
import Register from '../pages/auth/Register.jsx';
import Dashboard from '../pages/therapist/Dashboard.jsx';
import Profile from '../pages/therapist/Profile.jsx';
const Schedule = lazy(() => import('../pages/therapist/Schedule.jsx'));
import Clients from '../pages/therapist/Clients.jsx';
import ClientProfile from '../pages/therapist/ClientProfile.jsx';
import ClientPortal from '../pages/client/ClientPortal.jsx';
import BookingPage from '../pages/client/BookingPage.jsx';
import Intake from '../pages/client/Intake.jsx';
import Payment from '../pages/client/Payment.jsx';
import PortalHome from '../pages/client/PortalHome.jsx';
import BuyPackage from '../pages/client/BuyPackage.jsx';
import Notes from '../pages/therapist/Notes.jsx';
import Billing from '../pages/therapist/Billing.jsx';
import Messages from '../pages/therapist/Messages.jsx';
import Leads from '../pages/therapist/Leads.jsx';
import Notifications from '../pages/therapist/Notifications.jsx';
import Subscription from '../pages/therapist/Subscription.jsx';
const Analytics = lazy(() => import('../pages/therapist/Analytics.jsx'));

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route path="/dashboard" element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="schedule" element={<Suspense fallback={<PageLoader />}><Schedule /></Suspense>} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id" element={<ClientProfile />} />
        <Route path="notes" element={<Notes />} />
        <Route path="billing" element={<Billing />} />
        <Route path="messages" element={<Messages />} />
        <Route path="analytics" element={<Suspense fallback={<PageLoader />}><Analytics /></Suspense>} />
        <Route path="leads" element={<Leads />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="subscription" element={<Subscription />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>

      {/* The branded link. Keep this AFTER all fixed routes so words like "login" win. */}
      <Route path="/:slug/book" element={<BookingPage />} />
      <Route path="/:slug/intake/:token" element={<Intake />} />
      <Route path="/:slug/portal/:token" element={<PortalHome />} />
      <Route path="/:slug/pay/:paymentId" element={<Payment />} />
      <Route path="/:slug/packages/:packageId" element={<BuyPackage />} />
      <Route path="/:slug" element={<ClientPortal />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
