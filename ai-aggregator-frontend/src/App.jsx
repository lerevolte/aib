import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import useAuthStore from './store/authStore';

import Login from './pages/Login';
import Register from './pages/Register';
import ChatView from './pages/Chat/ChatView';
import Images from './pages/Images/Images';
import Video from './pages/Video/Video';
import SeriesList from './pages/Series/SeriesList';
import SeriesEdit from './pages/Series/SeriesEdit';
import SeriesCreate from './pages/Series/SeriesCreate';
import EpisodeEdit from './pages/Series/EpisodeEdit';
import Billing from './pages/Billing/Billing';
import Referral from './pages/Referral/Referral';
import Profile from './pages/Profile/Profile';
import PaymentResult from './pages/Billing/PaymentResult';


const queryClient = new QueryClient();

function PrivateRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--accent)]"></div>
      </div>
    );
  }

  return isAuthenticated ? children : <Navigate to="/login" />;
}

function PublicRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--accent)]"></div>
      </div>
    );
  }

  return isAuthenticated ? <Navigate to="/chat" /> : children;
}

function App() {
  const { fetchUser, token } = useAuthStore();

  useEffect(() => {
    if (token) {
      fetchUser();
    } else {
      useAuthStore.setState({ isLoading: false });
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          
          <Route path="/" element={<Navigate to="/chat" replace />} />
          <Route path="/chat" element={<PrivateRoute><ChatView /></PrivateRoute>} />
          <Route path="/chat/:id" element={<PrivateRoute><ChatView /></PrivateRoute>} />
          
          {/* AI Categories */}
          <Route path="/images" element={<PrivateRoute><Images /></PrivateRoute>} />
          <Route path="/video" element={<PrivateRoute><Video /></PrivateRoute>} />
          <Route path="/audio" element={<PrivateRoute><ChatView /></PrivateRoute>} />
          
          <Route path="/series" element={<PrivateRoute><SeriesList /></PrivateRoute>} />
          <Route path="/series/create" element={<PrivateRoute><SeriesCreate /></PrivateRoute>} />
          <Route path="/series/:id" element={<PrivateRoute><SeriesEdit /></PrivateRoute>} />
          <Route path="/series/:id/episodes/:episodeId" element={<PrivateRoute><EpisodeEdit /></PrivateRoute>} />
          
          {/* Main Pages */}
          <Route path="/billing" element={<PrivateRoute><Billing /></PrivateRoute>} />
          <Route path="/referral" element={<PrivateRoute><Referral /></PrivateRoute>} />
          <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
          
          {/* Stubs */}
          <Route path="/settings" element={<PrivateRoute><Profile /></PrivateRoute>} />
          <Route path="/help" element={<PrivateRoute><Profile /></PrivateRoute>} />

          <Route path="/payment/success" element={<PaymentResult />} />
          <Route path="/payment/fail" element={<PaymentResult />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;