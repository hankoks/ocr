/**
 * ============================================
 *  LensOCR — Auth Context & Provider
 * ============================================
 *
 * Cookie-based authentication context.
 * On mount, validates session via GET /api/auth/me.
 * Provides login, signup, logout actions.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from './authApi.js';

const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authView, setAuthView] = useState('login'); // 'login' | 'signup'
  const [error, setError] = useState(null);

  // ─── Validate session on mount ──────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      try {
        const userData = await authApi.me();
        if (!cancelled) {
          setUser(userData);
        }
      } catch (err) {
        // No valid session — that's fine
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    checkSession();
    return () => { cancelled = true; };
  }, []);

  // ─── Login ──────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    setError(null);
    try {
      const result = await authApi.login(email, password);
      if (result.ok) {
        setUser(result.data.user);
        return { success: true };
      } else {
        const msg = result.data.error || 'Login failed.';
        setError(msg);
        return { success: false, error: msg, status: result.data.status };
      }
    } catch (err) {
      const msg = 'Network error. Is the server running?';
      setError(msg);
      return { success: false, error: msg };
    }
  }, []);

  // ─── Signup ─────────────────────────────────────────────────
  const signup = useCallback(async (name, email, password) => {
    setError(null);
    try {
      const result = await authApi.signup(name, email, password);
      if (result.ok) {
        return { success: true, message: result.data.message };
      } else {
        const msg = result.data.error || 'Signup failed.';
        setError(msg);
        return { success: false, error: msg };
      }
    } catch (err) {
      const msg = 'Network error. Is the server running?';
      setError(msg);
      return { success: false, error: msg };
    }
  }, []);

  // ─── Logout ─────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (_) {
      // Ignore — we clear state regardless
    }
    setUser(null);
    setAuthView('login');
    setError(null);
  }, []);

  const value = {
    user,
    isLoading,
    authView,
    setAuthView,
    error,
    setError,
    login,
    signup,
    logout
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
