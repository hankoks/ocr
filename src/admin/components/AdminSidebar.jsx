import React from 'react';
import { Link, useRoute } from 'wouter';

const NavItem = ({ href, label, icon }) => {
  const [isActive] = useRoute(href);
  return (
    <Link href={href}>
      <div style={{
        padding: '12px 20px',
        margin: '4px 12px',
        borderRadius: '8px',
        cursor: 'pointer',
        background: isActive ? 'rgba(120, 87, 255, 0.15)' : 'transparent',
        color: isActive ? '#7857ff' : '#a0a0b0',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        transition: 'all 0.2s',
        fontWeight: isActive ? 600 : 400
      }}>
        <span>{icon}</span>
        <span>{label}</span>
      </div>
    </Link>
  );
};

export default function AdminSidebar() {
  return (
    <div style={{ width: '260px', background: '#0a0a0f', borderRight: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <div style={{ width: '32px', height: '32px', background: '#7857ff', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>L</div>
        <span style={{ fontSize: '18px', fontWeight: 700, color: '#fff' }}>LensOCR Admin</span>
      </div>
      
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ padding: '0 24px', fontSize: '11px', textTransform: 'uppercase', color: '#555', marginBottom: '8px', letterSpacing: '1px' }}>Overview</div>
        <NavItem href="/" label="Dashboard" icon="📊" />
        <NavItem href="/projects" label="Projects" icon="📁" />
        
        <div style={{ padding: '0 24px', fontSize: '11px', textTransform: 'uppercase', color: '#555', marginTop: '24px', marginBottom: '8px', letterSpacing: '1px' }}>Access</div>
        <NavItem href="/users" label="Users" icon="👥" />
        
        <div style={{ padding: '0 24px', fontSize: '11px', textTransform: 'uppercase', color: '#555', marginTop: '24px', marginBottom: '8px', letterSpacing: '1px' }}>Monitoring</div>
        <NavItem href="/queue" label="Queue Monitor" icon="⏳" />
        <NavItem href="/activity" label="Employee Activity" icon="⚡" />
        <NavItem href="/logs" label="Audit Logs" icon="🛡️" />
        
        <div style={{ padding: '0 24px', fontSize: '11px', textTransform: 'uppercase', color: '#555', marginTop: '24px', marginBottom: '8px', letterSpacing: '1px' }}>Configuration</div>
        <NavItem href="/settings" label="System Settings" icon="⚙️" />
      </div>

      <div style={{ padding: '24px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
        <a href="/" style={{ color: '#a0a0b0', textDecoration: 'none', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>🚪</span> Exit to Workspace
        </a>
      </div>
    </div>
  );
}
