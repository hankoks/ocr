import React from 'react';

export default function Header() {
  return (
    <header id="app-header">
      <div className="header-inner">
        <div className="logo">
          <div className="logo-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
          </div>
          <span className="logo-text">Lens<span className="logo-accent">OCR</span></span>
        </div>
        <nav className="header-nav">
          <span className="nav-badge">
            <span className="badge-dot"></span>
            React
          </span>
          <span className="nav-separator">|</span>
          <span className="nav-info">Client-Side Processing</span>
        </nav>
      </div>
    </header>
  );
}
