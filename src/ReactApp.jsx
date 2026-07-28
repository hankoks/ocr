import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { useLocation } from 'wouter';
import { Suspense, lazy } from 'react';
import useStore from './store.js';
import Header from './components/layout/Header.jsx';
import Hero from './components/layout/Hero.jsx';
import UploadZone from './components/workflow/UploadZone.jsx';
import OCRControls from './components/workflow/OCRControls.jsx';
import TranslatePanel from './components/workflow/TranslatePanel.jsx';
import ReviewTextPanel from './components/workflow/ReviewTextPanel.jsx';
import SFXTranslatePanel from './components/workflow/SFXTranslatePanel.jsx';
import CanvasWorkspace from './components/workspace/CanvasWorkspace.jsx';

import { FontManager } from './services/FontManager.js';

import WebtoonViewer from './components/workspace/WebtoonViewer.jsx';
import PipelineStatusBar from './components/workflow/PipelineStatusBar.jsx';
import RegionReviewList from './components/workflow/RegionReviewList.jsx';
import DeveloperPanel from './components/DeveloperPanel.jsx';
import FloatingToolbar from './components/workspace/FloatingToolbar.jsx';
import TextPropertiesPanel from './components/workflow/TextPropertiesPanel.jsx';
import ProjectSidebar from './components/workspace/ProjectSidebar.jsx';
import Dashboard from './components/workspace/Dashboard.jsx';
import JobTracker from './components/ui/JobTracker.jsx';
import ExportOverlay from './components/export/ExportOverlay.jsx';
import { Toaster } from 'react-hot-toast';
import PresenceIndicator from './components/workspace/PresenceIndicator.jsx';
import { useCollaboration } from './hooks/useCollaboration.js';
import { connectSocket, disconnectSocket, getSocket, setupGlobalJobListeners } from './auth/socketClient.js';

// ─── Auth ────────────────────────────────────────────────────────
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import LoginPage from './auth/LoginPage.jsx';
import SignupPage from './auth/SignupPage.jsx';
import PendingPage from './auth/PendingPage.jsx';

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

function App() {
  const currentFile = useStore(state => state.currentFile);
  const isSidebarExpanded = useStore(state => state.isSidebarExpanded);
  const toggleSidebar = useStore(state => state.toggleSidebar);
  const isLeftSidebarExpanded = useStore(state => state.isLeftSidebarExpanded);
  const toggleLeftSidebar = useStore(state => state.toggleLeftSidebar);
  const showDevModal = useStore(state => state.showDevModal);
  const setShowDevModal = useStore(state => state.setShowDevModal);
  const selectedBubbleId = useStore(state => state.selectedBubbleId);

  const currentProjectId = useStore(state => state.currentProjectId);
  const currentPageId = useStore(state => state.currentPageId);
  const viewMode = useStore(state => state.viewMode);
  const sfxSelectMode = useStore(state => state.sfxSelectMode);
  const undo = useStore(state => state.undo);
  const redo = useStore(state => state.redo);
  const saveProject = useStore(state => state.saveProject);
  const { user } = useAuth();

  // Connect socket when user is logged in
  useEffect(() => {
    if (user) {
      connectSocket();
      setupGlobalJobListeners(useStore);
      return () => disconnectSocket();
    }
  }, [user]);

  // Join project room when project changes
  useEffect(() => {
    if (currentProjectId && user) {
      const socket = getSocket();
      socket.emit('join_project', currentProjectId);
    }
  }, [currentProjectId, user]);

  useEffect(() => {
    FontManager.loadFonts();
    
    const handleKeyDown = (e) => {
      // Ignore if typing in an input or textarea
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }
      
      // Ctrl+S
      if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        saveProject();
      }
      
      // Ctrl+Z
      if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      
      // Ctrl+Shift+Z or Ctrl+Y
      if ((e.ctrlKey && e.shiftKey && e.key === 'Z') || (e.ctrlKey && e.key === 'y') || (e.ctrlKey && e.shiftKey && e.key === 'z')) {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, saveProject]);

  if (!currentProjectId) {
    return (
      <div style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
        <Dashboard />
        <Toaster position="bottom-right" toastOptions={{ style: { background: '#333', color: '#fff' } }} />
        <JobTracker />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden', background: '#000', color: '#fff', fontFamily: 'sans-serif', position: 'relative' }}>
      
      {/* Left Pane (Properties Inspector) */}
      <div style={{ 
        width: (isLeftSidebarExpanded && currentFile) ? '15%' : '0px', 
        minWidth: (isLeftSidebarExpanded && currentFile) ? '320px' : '0px',
        height: '100%', 
        display: 'flex', 
        flexDirection: 'column', 
        overflowY: 'auto', 
        overflowX: 'hidden',
        background: '#111', 
        borderRight: (isLeftSidebarExpanded && currentFile) ? '1px solid #333' : 'none',
        transition: 'all 0.3s ease-in-out'
      }}>
        {(isLeftSidebarExpanded && currentFile) && (
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: '320px', height: '100%' }}>
            
            {/* Dynamic Sidebar Content */}
            <ProjectSidebar />
            
            {/* Bottom Controls */}
            <div style={{ marginTop: 'auto', padding: '16px', borderTop: '1px solid #333', display: 'flex', justifyContent: 'center' }}>
              <button onClick={toggleLeftSidebar} className="btn-ghost" style={{ fontSize: '14px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '4px' }} title="Collapse Sidebar">
                ◀
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsed Left Sidebar Reveal Button */}
      {(!isLeftSidebarExpanded && currentFile) && (
        <button 
          onClick={toggleLeftSidebar} 
          className="btn-ghost" 
          style={{ position: 'absolute', left: '16px', bottom: '16px', zIndex: 1000, background: 'rgba(0,0,0,0.8)', fontSize: '14px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '4px' }}
          title="Expand Inspector"
        >
          ▶
        </button>
      )}

      {/* Center Pane (Webtoon Viewer) */}
      <div style={{ 
        flex: 1,
        height: '100%', 
        position: 'relative', 
        transition: 'all 0.3s ease-in-out' 
      }}>
        <WebtoonViewer />
        <PresenceIndicator projectId={currentProjectId} />
        
        {/* Floating Toolbar will be overlaid inside WebtoonViewer or right here */}
        {currentFile && (
          <FloatingToolbar />
        )}
      </div>

      {/* Right Pane (Sidebar) */}
      <div style={{ 
        width: isSidebarExpanded ? '15%' : '0px', 
        minWidth: isSidebarExpanded ? '320px' : '0px',
        height: '100%', 
        display: 'flex', 
        flexDirection: 'column', 
        overflowY: 'auto', 
        overflowX: 'hidden',
        background: '#111', 
        borderLeft: isSidebarExpanded ? '1px solid #333' : 'none',
        transition: 'all 0.3s ease-in-out'
      }}>
        {isSidebarExpanded && (
          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', minWidth: '320px', height: '100%' }}>
            
            {currentFile && (
              <>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '16px', minHeight: 0 }}>
                  {/* SFX Panel takes priority when SFX mode is active */}
                  {sfxSelectMode
                    ? <SFXTranslatePanel />
                    : <RegionReviewList />
                  }
                </div>
              </>
            )}

            {/* Bottom Controls */}
            <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #333', display: 'flex', justifyContent: 'space-between' }}>
              <button onClick={toggleSidebar} className="btn-ghost" style={{ fontSize: '14px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '4px' }} title="Collapse Sidebar">
                ▶
              </button>
              <button onClick={() => setShowDevModal(true)} className="btn-ghost" style={{ fontSize: '12px', color: '#888' }}>
                ⚙ Debug
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsed Sidebar Reveal Button */}
      {!isSidebarExpanded && (
        <button 
          onClick={toggleSidebar} 
          className="btn-ghost" 
          style={{ position: 'absolute', right: '16px', bottom: '16px', zIndex: 1000, background: 'rgba(0,0,0,0.8)', fontSize: '14px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '4px' }}
          title="Expand Sidebar"
        >
          ◀
        </button>
      )}

      {/* Developer Modal */}
      {showDevModal && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'center' 
        }}>
          <div style={{ width: '600px', background: '#222', padding: '24px', borderRadius: '8px', border: '1px solid #444', position: 'relative' }}>
            <button 
              onClick={() => setShowDevModal(false)}
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}
            >
              ✕ Close
            </button>
            <DeveloperPanel />
          </div>
        </div>
      )}
      
      <Toaster position="bottom-right" toastOptions={{ style: { background: '#333', color: '#fff' } }} />
      <JobTracker />
      
      {/* Pipeline Status Floating Overlay */}
      <div style={{ position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 9999, minWidth: '350px' }}>
        <PipelineStatusBar />
      </div>
    </div>
  );
}

// ─── Auth Gate ───────────────────────────────────────────────────

function LoadingScreen() {
  return (
    <div style={{
      width: '100vw', height: '100vh', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      background: '#0a0a0f', color: '#8888a0',
      fontFamily: "'Inter', sans-serif", fontSize: '14px'
    }}>
      Loading...
    </div>
  );
}

function AppRouter() {
  const { user, isLoading, authView } = useAuth();
  const [location] = useLocation();

  // Still checking session cookie
  if (isLoading) return <LoadingScreen />;

  // Check feature flag and route
  const searchParams = new URLSearchParams(window.location.search);
  const isExportRoute = location.startsWith('/export-overlay') || searchParams.has('export-overlay');
  const isAdminRoute = location.startsWith('/admin');
  const adminEnabled = import.meta.env.VITE_ENABLE_ADMIN_PANEL === 'true';

  // Export route must be accessible without auth (accessed by Puppeteer)
  if (isExportRoute) {
    return <ExportOverlay />;
  }

  // Not authenticated — show login or signup
  if (!user) {
    return authView === 'signup' ? <SignupPage /> : <LoginPage />;
  }

  // Authenticated but not approved
  if (user.status !== 'approved') {
    return <PendingPage status={user.status} />;
  }



  if (isAdminRoute && adminEnabled) {
    if (user.role !== 'admin') {
      return (
        <div style={{ padding: '40px', color: '#fff', background: '#000', height: '100vh', fontFamily: 'sans-serif' }}>
          <h2>403 Forbidden</h2>
          <p>Administrator access is required to view this page.</p>
          <a href="/" style={{ color: '#7857ff' }}>Return to Workspace</a>
        </div>
      );
    }
    return (
      <Suspense fallback={<LoadingScreen />}>
        <AdminApp />
      </Suspense>
    );
  }

  // Authenticated and approved — render existing app unchanged
  return <App />;
}

// ─── Mount ───────────────────────────────────────────────────────

export function mountReactApp() {
  const container = document.getElementById('react-root');
  if (container) {
    const root = createRoot(container);
    root.render(
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    );
  }
}
