import React, { useEffect, useState } from 'react';
import { fetchUsers, userAction, deleteUser, updateUserRole } from '../adminApi.js';
import toast from 'react-hot-toast';

export default function UsersPage() {
  const [data, setData] = useState({ items: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const loadData = () => {
    setLoading(true);
    fetchUsers(page, 20, search, statusFilter, roleFilter)
      .then(setData)
      .catch(err => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, statusFilter, roleFilter]); // search requires manual trigger or debounce

  const handleAction = async (id, action) => {
    try {
      if (action === 'delete') {
        if (!confirm('Are you sure you want to soft delete this user?')) return;
        await deleteUser(id);
      } else {
        await userAction(id, action);
      }
      toast.success(`User ${action} successful`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRoleChange = async (id, newRole) => {
    try {
      await updateUserRole(id, newRole);
      toast.success('Role updated');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div>
      <h2 style={{ marginBottom: '24px', fontWeight: 500 }}>User Management</h2>

      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
        <input 
          type="text" 
          placeholder="Search name or email..." 
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && loadData()}
          style={{ flex: 1, background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }}
        />
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }}>
          <option value="">All Statuses</option>
          <option value="approved">Approved</option>
          <option value="pending">Pending</option>
          <option value="rejected">Rejected</option>
          <option value="disabled">Disabled</option>
        </select>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} style={{ background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '8px 12px', borderRadius: '4px' }}>
          <option value="">All Roles</option>
          <option value="employee">Employee</option>
          <option value="admin">Admin</option>
        </select>
        <button onClick={loadData} style={{ background: '#7857ff', color: '#fff', border: 'none', padding: '0 16px', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
      </div>

      <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '8px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: 'rgba(255,255,255,0.03)', color: '#888' }}>
              <th style={{ padding: '16px' }}>Name</th>
              <th style={{ padding: '16px' }}>Email</th>
              <th style={{ padding: '16px' }}>Role</th>
              <th style={{ padding: '16px' }}>Status</th>
              <th style={{ padding: '16px' }}>Last Active</th>
              <th style={{ padding: '16px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>Loading...</td></tr>
            ) : data.items.length === 0 ? (
              <tr><td colSpan="6" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>No users found.</td></tr>
            ) : (
              data.items.map(user => (
                <tr key={user.id} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '16px', fontWeight: 500 }}>{user.name}</td>
                  <td style={{ padding: '16px', color: '#a0a0b0' }}>{user.email}</td>
                  <td style={{ padding: '16px' }}>
                    <select 
                      value={user.role} 
                      onChange={(e) => handleRoleChange(user.id, e.target.value)}
                      style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', padding: '4px', borderRadius: '4px' }}
                    >
                      <option value="employee">Employee</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td style={{ padding: '16px' }}>
                    <span style={{ 
                      padding: '4px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase',
                      background: user.status === 'approved' ? 'rgba(46, 213, 115, 0.2)' : user.status === 'pending' ? 'rgba(255, 165, 2, 0.2)' : 'rgba(255, 71, 87, 0.2)',
                      color: user.status === 'approved' ? '#2ed573' : user.status === 'pending' ? '#ffa502' : '#ff4757'
                    }}>
                      {user.status}
                    </span>
                  </td>
                  <td style={{ padding: '16px', color: '#888' }}>
                    {user.lastActive ? new Date(user.lastActive * 1000).toLocaleString() : 'Never'}
                  </td>
                  <td style={{ padding: '16px', textAlign: 'right', gap: '8px', display: 'flex', justifyContent: 'flex-end' }}>
                    {user.status === 'pending' && <button onClick={() => handleAction(user.id, 'approve')} style={{ background: '#2ed573', color: '#000', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}>Approve</button>}
                    {user.status === 'pending' && <button onClick={() => handleAction(user.id, 'reject')} style={{ background: 'transparent', color: '#ff4757', border: '1px solid #ff4757', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>Reject</button>}
                    {user.status === 'approved' && <button onClick={() => handleAction(user.id, 'disable')} style={{ background: 'transparent', color: '#ffa502', border: '1px solid #ffa502', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>Disable</button>}
                    {user.status === 'disabled' && <button onClick={() => handleAction(user.id, 'reactivate')} style={{ background: '#2ed573', color: '#000', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}>Reactivate</button>}
                    <button onClick={() => handleAction(user.id, 'logout')} title="Force Logout" style={{ background: '#333', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>🚪</button>
                    <button onClick={() => handleAction(user.id, 'delete')} title="Soft Delete" style={{ background: '#ff4757', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}>🗑</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {/* Pagination */}
        <div style={{ padding: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>
            Showing {data.items.length} of {data.pagination.total} users
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ background: '#222', color: '#fff', border: '1px solid #333', padding: '4px 12px', borderRadius: '4px', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}>Previous</button>
            <span style={{ padding: '4px 12px', fontSize: '13px' }}>Page {page} of {data.pagination.totalPages}</span>
            <button disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)} style={{ background: '#222', color: '#fff', border: '1px solid #333', padding: '4px 12px', borderRadius: '4px', cursor: page >= data.pagination.totalPages ? 'not-allowed' : 'pointer' }}>Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}
