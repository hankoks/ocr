import React, { useState, useEffect, useRef } from 'react';
import useStore from '../../store.js';
import { authFetch, API_BASE } from '../../auth/authApi.js';

export default function Dashboard() {
  const [projects, setProjects] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef(null);
  
  const { loadProject, setCurrentProjectId } = useStore();

  useEffect(() => {
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    try {
      setLoading(true);
      const res = await authFetch('/api/projects');
      const data = await res.json();
      setProjects(data.projects || []);
    } catch (err) {
      console.error('Failed to fetch projects', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      setLoading(true);
      
      // 1. Create project
      const name = prompt('Project Name:', file.name) || 'New Project';
      const createRes = await authFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      const newProject = await createRes.json();
      
      // 2. Upload original image
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', 'original');
      
      await authFetch(`/api/projects/${newProject.id}/pages/page001/upload`, {
        method: 'POST',
        body: formData
      });
      
      // 3. Open project
      await loadProject(newProject.id);
      
    } catch (err) {
      console.error('Failed to create project', err);
      alert('Failed to create project. See console.');
    } finally {
      setLoading(false);
      e.target.value = null; // reset
    }
  };

  const handleOpenProject = async (id) => {
    await loadProject(id);
  };

  const filteredProjects = projects.filter(p => (p.name || 'Untitled').toLowerCase().includes(search.toLowerCase()));

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#111', color: '#fff', padding: '40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '40px' }}>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 'bold' }}>Projects</h1>
        <div style={{ display: 'flex', gap: '16px' }}>
          <input 
            type="text" 
            placeholder="Search projects..." 
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '10px 16px', borderRadius: '8px', border: '1px solid #333', background: '#222', color: '#fff', width: '250px' }}
          />
          <button 
            onClick={handleCreateProject}
            style={{ padding: '10px 24px', borderRadius: '8px', border: 'none', background: '#7857ff', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}
          >
            + New Project
          </button>
          <input 
            type="file" 
            accept="image/*" 
            ref={fileInputRef} 
            onChange={handleFileUpload} 
            style={{ display: 'none' }} 
          />
        </div>
      </div>

      {loading ? (
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <p style={{ color: '#888' }}>Loading projects...</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '24px' }}>
          {filteredProjects.length === 0 ? (
            <p style={{ color: '#666', gridColumn: '1 / -1' }}>No projects found.</p>
          ) : (
            filteredProjects.map(p => (
              <div 
                key={p.id} 
                onClick={() => handleOpenProject(p.id)}
                style={{ 
                  background: '#1a1a1a', 
                  borderRadius: '12px', 
                  overflow: 'hidden', 
                  cursor: 'pointer',
                  border: '1px solid #333',
                  transition: 'transform 0.2s, borderColor 0.2s'
                }}
                onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.borderColor = '#7857ff'; }}
                onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.borderColor = '#333'; }}
              >
                {/* Thumbnail Area */}
                <div style={{ height: '140px', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {p.originalImage ? (
                    <img 
                      src={p.originalImage.startsWith('data:') ? p.originalImage : `${API_BASE}/api/projects/${p.id}/file/${p.originalImage}`} 
                      alt={p.name} 
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                    />
                  ) : (
                    <span style={{ color: '#555', fontSize: '32px' }}>📄</span>
                  )}
                </div>
                
                {/* Details */}
                <div style={{ padding: '16px' }}>
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</h3>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#888' }}>
                    <span>{new Date(p.updatedAt).toLocaleDateString()}</span>
                    <span>{p.bubblesCount} bubbles</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
