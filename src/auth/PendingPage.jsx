/**
 * ============================================
 *  LensOCR — Pending / Rejected / Disabled Page
 * ============================================
 *
 * Shown when user is authenticated but not approved.
 */

import React from 'react';
import { useAuth } from './AuthContext.jsx';

const styles = {
  container: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#0a0a0f',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  card: {
    width: '100%',
    maxWidth: '440px',
    padding: '40px',
    background: 'rgba(18, 18, 28, 0.7)',
    border: '1px solid rgba(255, 255, 255, 0.06)',
    borderRadius: '16px',
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
    textAlign: 'center',
  },
  icon: {
    fontSize: '48px',
    marginBottom: '16px',
  },
  title: {
    fontSize: '20px',
    fontWeight: '600',
    color: '#f0f0f5',
    marginBottom: '12px',
  },
  message: {
    fontSize: '14px',
    color: '#8888a0',
    lineHeight: '1.6',
    marginBottom: '32px',
  },
  logoutBtn: {
    padding: '10px 24px',
    background: 'transparent',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '8px',
    color: '#8888a0',
    fontSize: '14px',
    cursor: 'pointer',
    transition: 'all 0.2s',
    fontFamily: 'inherit',
  },
};

const statusConfig = {
  pending: {
    icon: '⏳',
    title: 'Account Pending',
    message: 'Your account has been created and is awaiting administrator approval. You will be able to sign in once an administrator approves your account.',
    color: '#ffb347',
  },
  rejected: {
    icon: '✕',
    title: 'Account Rejected',
    message: 'Your account request has been rejected. Please contact your administrator for more information.',
    color: '#ff4757',
  },
  disabled: {
    icon: '⊘',
    title: 'Account Disabled',
    message: 'Your account has been disabled. Please contact your administrator to re-enable access.',
    color: '#ff4757',
  },
};

export default function PendingPage({ status }) {
  const { logout } = useAuth();
  const config = statusConfig[status] || statusConfig.pending;

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={styles.icon}>{config.icon}</div>
        <div style={{ ...styles.title, color: config.color }}>{config.title}</div>
        <div style={styles.message}>{config.message}</div>
        <button
          style={styles.logoutBtn}
          onClick={logout}
          onMouseEnter={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.3)'; e.target.style.color = '#f0f0f5'; }}
          onMouseLeave={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.12)'; e.target.style.color = '#8888a0'; }}
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}
