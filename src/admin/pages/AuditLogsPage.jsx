import React, { useEffect, useState } from 'react';
import { fetchAuditLogs } from '../adminApi.js';
import toast from 'react-hot-toast';

export default function AuditLogsPage() {
  const [data, setData] = useState({ items: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadData = () => {
    setLoading(true);
    fetchAuditLogs(page, 20, search, actionFilter, startDate ? new Date(startDate).toISOString() : '', endDate ? new Date(endDate).toISOString() : '')
      .then(setData)
      .catch(err => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, actionFilter, startDate, endDate]);

  const handleExport = () => {
    const query = new URLSearchParams({ export: 'csv', limit: 10000 });
    if (search) query.set('search', search);
    if (actionFilter) query.set('actionFilter', actionFilter);
    if (startDate) query.set('startDate', new Date(startDate).toISOString());
    if (endDate) query.set('endDate', new Date(endDate).toISOString());
    
    window.open(`/api/admin/v1/logs?${query.toString()}`, '_blank');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2 style={{ fontWeight: 500, margin: 0 }}>System Audit Logs</h2>
        <button onClick={handleExport} style={{ background: '#222', color: '#fff', border: '1px solid #333', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' }}>
          ⬇ Export CSV
        </button>
      </div>

      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)', flexWrap: 'wrap' }}>
        <input 
          type="text" 
          placeholder="Search email, action or details..." 
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && loadData()}
          style={{ flex: 1, minWidth: '200px', background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }}
        />
        <select value={actionFilter} onChange={e => setActionFilter(e.target.value)} style={{ background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }}>
          <option value="">All Audit Events</option>
          <option value="login">Login</option>
          <option value="logout">Logout</option>
          <option value="login_failed">Failed Login</option>
          <option value="signup">Signup</option>
          <option value="user_approve">User Approved</option>
          <option value="user_disable">User Disabled</option>
          <option value="user_reactivate">User Reactivated</option>
          <option value="user_reject">User Rejected</option>
          <option value="role_change">Role Changed</option>
          <option value="user_soft_delete">User Deleted</option>
          <option value="settings_changed">Settings Changed</option>
        </select>
        <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }} />
        <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }} />
        <button onClick={loadData} style={{ background: '#7857ff', color: '#fff', border: 'none', padding: '0 16px', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
      </div>

      <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '8px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: 'rgba(255,255,255,0.03)', color: '#888' }}>
              <th style={{ padding: '16px' }}>Date</th>
              <th style={{ padding: '16px' }}>Admin / User</th>
              <th style={{ padding: '16px' }}>Audit Action</th>
              <th style={{ padding: '16px' }}>IP Address</th>
              <th style={{ padding: '16px' }}>Context Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="5" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>Loading audit logs...</td></tr>
            ) : data.items.length === 0 ? (
              <tr><td colSpan="5" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>No audit events found.</td></tr>
            ) : (
              data.items.map(log => (
                <tr key={log.id} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '16px', color: '#888' }}>{new Date(log.createdAt).toLocaleString()}</td>
                  <td style={{ padding: '16px', fontWeight: 500 }}>{log.userEmail || log.userId}</td>
                  <td style={{ padding: '16px' }}>
                    <span style={{ 
                      background: 'rgba(255,255,255,0.05)', 
                      padding: '4px 8px', borderRadius: '4px', fontFamily: 'monospace',
                      color: log.action.includes('failed') || log.action.includes('delete') || log.action.includes('disable') ? '#ff4757' : 
                             log.action.includes('approve') || log.action.includes('reactivate') ? '#2ed573' : '#fff'
                    }}>
                      {log.action}
                    </span>
                  </td>
                  <td style={{ padding: '16px', color: '#a0a0b0' }}>{log.ipAddress}</td>
                  <td style={{ padding: '16px', color: '#888' }}>
                    {log.details ? (
                      <details>
                        <summary style={{ cursor: 'pointer' }}>View Details</summary>
                        <pre style={{ marginTop: '8px', background: '#000', padding: '8px', borderRadius: '4px', fontSize: '11px', overflowX: 'auto' }}>
                          {log.details}
                        </pre>
                      </details>
                    ) : '-'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {/* Pagination */}
        <div style={{ padding: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>
            Showing {data.items.length} of {data.pagination.total} records
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ background: '#222', color: '#fff', border: '1px solid #333', padding: '4px 12px', borderRadius: '4px', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}>Previous</button>
            <span style={{ padding: '4px 12px', fontSize: '13px' }}>Page {page} of {data.pagination.totalPages || 1}</span>
            <button disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)} style={{ background: '#222', color: '#fff', border: '1px solid #333', padding: '4px 12px', borderRadius: '4px', cursor: page >= data.pagination.totalPages ? 'not-allowed' : 'pointer' }}>Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}