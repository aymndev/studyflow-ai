import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './styles.css';
import { AppProvider, useApp } from './store.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Auth from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';

const Modules = lazy(() => import('./pages/Modules.jsx'));
const ModuleWorkspace = lazy(() => import('./pages/ModuleWorkspace.jsx'));
const DocumentViewer = lazy(() => import('./pages/DocumentViewer.jsx'));
const Lesson = lazy(() => import('./pages/Lesson.jsx'));
const Solver = lazy(() => import('./pages/Solver.jsx'));
const Quizzes = lazy(() => import('./pages/Quizzes.jsx'));
const QuizTake = lazy(() => import('./pages/QuizTake.jsx'));
const QuizReview = lazy(() => import('./pages/QuizReview.jsx'));
const Flashcards = lazy(() => import('./pages/Flashcards.jsx'));
const Revision = lazy(() => import('./pages/Revision.jsx'));
const Workspace = lazy(() => import('./pages/Workspace.jsx'));
const TimerPage = lazy(() => import('./pages/Timer.jsx'));
const Stats = lazy(() => import('./pages/Stats.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));

function Root() {
  const { user, ready } = useApp();
  if (!ready) return <div style={{ height: '100vh', display: 'grid', placeItems: 'center' }}><span className="spinner lg" /></div>;
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Auth mode="login" />} />
        <Route path="/register" element={user ? <Navigate to="/" replace /> : <Auth mode="register" />} />
        <Route path="/forgot" element={<Auth mode="forgot" />} />
        <Route path="/reset-password" element={<Auth mode="reset" />} />
        <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
          <Route index element={<Dashboard />} />
          <Route path="modules" element={<Modules />} />
          <Route path="modules/:id" element={<ModuleWorkspace />} />
          <Route path="documents/:id" element={<DocumentViewer />} />
          <Route path="lessons/:id" element={<Lesson />} />
          <Route path="solver" element={<Solver />} />
          <Route path="quizzes" element={<Quizzes />} />
          <Route path="quizzes/:id/take" element={<QuizTake />} />
          <Route path="attempts/:aid" element={<QuizReview />} />
          <Route path="flashcards" element={<Flashcards />} />
          <Route path="revision" element={<Revision />} />
          <Route path="revision/:id" element={<Revision />} />
          <Route path="workspace" element={<Workspace />} />
          <Route path="timer" element={<TimerPage />} />
          <Route path="stats" element={<Stats />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="admin" element={user?.role === 'admin' ? <Admin /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider><Root /></AppProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
