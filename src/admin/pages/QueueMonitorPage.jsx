import React, { useEffect, useState } from 'react';
import { authFetch } from '../../auth/authApi.js';
import { getSocket } from '../../auth/socketClient.js';

export default function QueueMonitorPage() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      const res = await authFetch('/api/admin/v1/queue');
      const data = await res.json();
      if (data.success) {
        setStats(data.data);
      } else {
        setError(data.error);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 10000); // Low-frequency fallback
    
    const socket = getSocket();
    
    // In our backend emit, queue:stats_updated sends { pendingCount, activeCount, failedCount, completedTodayCount }
    // which corresponds to the statusMap structure. Let's merge it gracefully or just refetch entirely for stats like avgWaitTime.
    const handleStatsUpdate = () => {
      fetchStats();
    };

    if (socket) {
      socket.on('queue:stats_updated', handleStatsUpdate);
    }

    return () => {
      clearInterval(interval);
      if (socket) {
        socket.off('queue:stats_updated', handleStatsUpdate);
      }
    };
  }, []);

  if (loading) return <div style={{ padding: '20px' }}>Loading...</div>;
  if (error) return <div style={{ color: 'red', padding: '20px' }}>{error}</div>;
  if (!stats) return null;

  const {
    statusMap, completedToday, failedToday, totalRetries,
    avgWaitTime, avgProcessingTime, avgOcrTime, avgTranslationTime
  } = stats;

  const MetricCard = ({ title, value, color }) => (
    <div style={{
      background: 'rgba(255,255,255,0.05)',
      padding: '20px',
      borderRadius: '8px',
      borderLeft: `4px solid ${color}`,
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    }}>
      <div style={{ color: '#aaa', fontSize: '12px', textTransform: 'uppercase' }}>{title}</div>
      <div style={{ fontSize: '28px', fontWeight: '600' }}>{value}</div>
    </div>
  );

  return (
    <div>
      <h1 style={{ margin: '0 0 24px 0', fontWeight: '500' }}>Queue Monitor</h1>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '40px' }}>
        <MetricCard title="Pending" value={statusMap.pending || 0} color="#f59e0b" />
        <MetricCard title="Processing" value={statusMap.processing || 0} color="#3b82f6" />
        <MetricCard title="Completed Today" value={completedToday} color="#10b981" />
        <MetricCard title="Failed Today" value={failedToday} color="#ef4444" />
        <MetricCard title="Cancelled" value={statusMap.cancelled || 0} color="#8b5cf6" />
        <MetricCard title="Total Retries" value={totalRetries} color="#f97316" />
      </div>

      <h2 style={{ fontSize: '18px', fontWeight: '500', marginBottom: '20px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }}>Performance Metrics</h2>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
        <MetricCard title="Avg Wait Time" value={`${avgWaitTime}s`} color="#64748b" />
        <MetricCard title="Avg Processing (All)" value={`${avgProcessingTime}s`} color="#64748b" />
        <MetricCard title="Avg OCR Time" value={`${avgOcrTime}s`} color="#0ea5e9" />
        <MetricCard title="Avg Translation Time" value={`${avgTranslationTime}s`} color="#0ea5e9" />
      </div>
    </div>
  );
}
