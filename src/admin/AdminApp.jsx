import React from 'react';
import { Route, Switch, Router } from 'wouter';

import AdminSidebar from './components/AdminSidebar.jsx';
import AdminHeader from './components/AdminHeader.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import UserProfilePage from './pages/UserProfilePage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import QueueMonitorPage from './pages/QueueMonitorPage.jsx';
import ActivityPage from './pages/ActivityPage.jsx';
import AuditLogsPage from './pages/AuditLogsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

export default function AdminApp() {
  return (
    <Router base="/admin">
      <div style={{ display: 'flex', height: '100vh', width: '100vw', background: '#0a0a0f', color: '#fff', fontFamily: 'sans-serif' }}>
        <AdminSidebar />
        
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <AdminHeader />
          
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px', background: '#12121a' }}>
            <Switch>
              <Route path="/" component={DashboardPage} />
              <Route path="/users" component={UsersPage} />
              <Route path="/users/:id" component={UserProfilePage} />
              <Route path="/projects" component={ProjectsPage} />
              <Route path="/queue" component={QueueMonitorPage} />
              <Route path="/activity" component={ActivityPage} />
              <Route path="/logs" component={AuditLogsPage} />
              <Route path="/settings" component={SettingsPage} />
              <Route>
                <div style={{ padding: '40px', color: '#888' }}>
                  <h2>404 Not Found</h2>
                  <p>The requested admin page does not exist.</p>
                </div>
              </Route>
            </Switch>
          </div>
        </div>
      </div>
    </Router>
  );
}
