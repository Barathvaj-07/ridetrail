import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { APIProvider } from '@vis.gl/react-google-maps';
import CelestialBackdrop from './components/CelestialBackdrop.jsx';
import Navbar from './components/Navbar.jsx';
import MobileBottomNav from './components/MobileBottomNav.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import ToastBanner from './components/ToastBanner.jsx';
import { CardListSkeleton } from './components/Skeletons.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { RideProvider } from './context/RideContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';

// Route-level code splitting for fast initial page loads
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'));
const PlannerPage = lazy(() => import('./pages/PlannerPage.jsx'));
const NearbyPage = lazy(() => import('./pages/NearbyPage.jsx'));
const RoutesPage = lazy(() => import('./pages/RoutesPage.jsx'));
const MyRidesPage = lazy(() => import('./pages/MyRidesPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));
const FeedPage = lazy(() => import('./pages/FeedPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const PlaceDetailPage = lazy(() => import('./pages/PlaceDetailPage.jsx'));
const PostDetailPage = lazy(() => import('./pages/PostDetailPage.jsx'));
const MessagesPage = lazy(() => import('./pages/MessagesPage.jsx'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage.jsx'));
const SuggestionsPage = lazy(() => import('./pages/SuggestionsPage.jsx'));

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';

function PageFallback() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <CardListSkeleton count={3} />
    </div>
  );
}

function AppShell() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RideProvider>
          <BrowserRouter>
            <div className="relative min-h-screen text-slate-900 dark:text-slate-100 transition-colors">
              <CelestialBackdrop />
              <div className="relative z-10 min-h-screen flex flex-col">
                <Navbar />
                <main className="flex-1">
                  <Suspense fallback={<PageFallback />}>
                    <Routes>
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/planner" element={<PlannerPage />} />
                      <Route path="/nearby" element={<NearbyPage />} />
                      <Route path="/routes" element={<RoutesPage />} />
                      <Route path="/my-rides" element={<MyRidesPage />} />
                      <Route path="/login" element={<LoginPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/feed" element={<FeedPage />} />
                      <Route path="/profile/:username" element={<ProfilePage />} />
                      <Route path="/place/:id" element={<PlaceDetailPage />} />
                      <Route path="/post/:id" element={<PostDetailPage />} />
                      <Route
                        path="/messages"
                        element={
                          <ProtectedRoute>
                            <MessagesPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/notifications"
                        element={
                          <ProtectedRoute>
                            <NotificationsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/suggestions"
                        element={
                          <ProtectedRoute>
                            <SuggestionsPage />
                          </ProtectedRoute>
                        }
                      />
                    </Routes>
                  </Suspense>
                </main>
                <MobileBottomNav />
                <ToastBanner />
              </div>
            </div>
          </BrowserRouter>
        </RideProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default function App() {
  if (GOOGLE_MAPS_KEY) {
    return (
      <APIProvider apiKey={GOOGLE_MAPS_KEY}>
        <AppShell />
      </APIProvider>
    );
  }
  return <AppShell />;
}
