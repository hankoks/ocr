import React, { useEffect, useState } from 'react';
import { fetchStats } from '../adminApi.js';

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats()
      .then(setStats)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ color: '#888' }}>Loading Dashboard...</div>;
  if (!stats) return <div style={{ color: '#ff4757' }}>Failed to load stats.</div>;

  const Card = ({ title, value, color }) => (
    <div style={{
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.05)',
      borderRadius: '12px',
      padding: '24px',
      flex: 1,
      minWidth: '200px'
    }}>
      <div style={{ color: '#888', fontSize: '13px', textTransform: 'uppercase', marginBottom: '8px' }}>{title}</div>
      <div style={{ color: color || '#fff', fontSize: '32px', fontWeight: 700 }}>{value}</div>
    </div>
  );

  return (
    <div>
      <h2 style={{ marginBottom: '24px', fontWeight: 500 }}>System Overview</h2>
      
      <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', marginBottom: '40px' }}>
        <Card title="Active Sessions" value={stats.activeSessions} color="#2ed573" />
        <Card title="Pending Approvals" value={stats.users.pending} color="#ffa502" />
        <Card title="Approved Users" value={stats.users.approved} />
        <Card title="Total Projects" value={stats.totalProjects} color="#7857ff" />
      </div>

      <h2 style={{ marginBottom: '24px', fontWeight: 500 }}>All-Time Usage</h2>
      
      <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
        <Card title="OCR Executions" value={stats.usage.ocrUsage} />
        <Card title="Translations" value={stats.usage.translationUsage} />
        <Card title="Exports" value={stats.usage.exportUsage} />
      </div>
      
      {/* Charts placeholder until Recharts is implemented */}
      <div style={{ marginTop: '40px', padding: '40px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px dashed rgba(255,255,255,0.1)', textAlign: 'center', color: '#888' }}>
        Charts will be rendered here.
      </div>
    </div>
  );
}
