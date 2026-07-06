import React, { useEffect, useState } from 'react';
import { fetchProjects } from '../adminApi.js';
import toast from 'react-hot-toast';

export default function ProjectsPage() {
  const [data, setData] = useState({ items: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const loadData = () => {
    setLoading(true);
    fetchProjects(page, 20)
      .then(setData)
      .catch(err => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page]);

  return (
    <div>
      <h2 style={{ marginBottom: '24px', fontWeight: 500 }}>System Projects</h2>

      <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '8px', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
          <thead>
            <tr style={{ background: 'rgba(255,255,255,0.03)', color: '#888' }}>
              <th style={{ padding: '16px' }}>Project Name</th>
              <th style={{ padding: '16px' }}>Owner</th>
              <th style={{ padding: '16px' }}>Status</th>
              <th style={{ padding: '16px' }}>Pages / Bubbles</th>
              <th style={{ padding: '16px' }}>Created</th>
              <th style={{ padding: '16px' }}>Last Modified</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>Loading projects...</td></tr>
            ) : data.items.length === 0 ? (
              <tr><td colSpan="6" style={{ padding: '32px', textAlign: 'center', color: '#888' }}>No projects found on disk.</td></tr>
            ) : (
              data.items.map(proj => (
                <tr key={proj.id} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '16px', fontWeight: 500 }}>{proj.name}</td>
                  <td style={{ padding: '16px', color: proj.owner === 'Unassigned' ? '#888' : '#fff' }}>{proj.owner}</td>
                  <td style={{ padding: '16px' }}>
                    <span style={{ 
                      padding: '4px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase',
                      background: proj.status === 'Active' ? 'rgba(46, 213, 115, 0.2)' : 'rgba(255, 165, 2, 0.2)',
                      color: proj.status === 'Active' ? '#2ed573' : '#ffa502'
                    }}>
                      {proj.status}
                    </span>
                  </td>
                  <td style={{ padding: '16px', color: '#a0a0b0' }}>
                    {proj.totalPages} pages, {proj.totalBubbles} bubbles
                  </td>
                  <td style={{ padding: '16px', color: '#888' }}>{proj.createdAt ? new Date(proj.createdAt).toLocaleDateString() : 'Unknown'}</td>
                  <td style={{ padding: '16px', color: '#888' }}>{proj.updatedAt ? new Date(proj.updatedAt).toLocaleDateString() : 'Unknown'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {/* Pagination */}
        <div style={{ padding: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>
            Showing {data.items.length} of {data.pagination.total} projects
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