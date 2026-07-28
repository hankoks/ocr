import React, { useState, useRef, useEffect } from 'react';
import useStore from '../../store.js';
import { authFetch, API_BASE } from '../../auth/authApi.js';
import TextPropertiesPanel from '../workflow/TextPropertiesPanel.jsx';

export default function ProjectSidebar() {
  const currentProjectId = useStore(state => state.currentProjectId);
  const projectMeta = useStore(state => state.projectMeta);
  const setProjectMeta = useStore(state => state.setProjectMeta);
  const setCurrentProjectId = useStore(state => state.setCurrentProjectId);
  const loadProject = useStore(state => state.loadProject);
  const currentPageId = useStore(state => state.currentPageId);
  const switchPage = useStore(state => state.switchPage);
  const pagesCache = useStore(state => state.pagesCache);
  const retrySavePage = useStore(state => state.retrySavePage);
  const deletePage = useStore(state => state.deletePage);
  
  const [showMenu, setShowMenu] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isAddingPage, setIsAddingPage] = useState(false);
  const [sidebarView, setSidebarView] = useState('pages');
  const selectedBubbleId = useStore(state => state.selectedBubbleId);

  useEffect(() => {
    if (selectedBubbleId) setSidebarView('bubbles');
  }, [selectedBubbleId]);
  const fileInputRef = useRef(null);

  const handleAddPage = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsAddingPage(true);
    try {
      // 1. Create page placeholder
      const res = await authFetch(`/api/projects/${currentProjectId}/pages`, {
        method: 'POST'
      });
      const data = await res.json();
      
      if (!data.success) throw new Error('Failed to create page');

      // 2. Upload image to new page
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', 'original');
      
      const uploadRes = await authFetch(`/api/projects/${currentProjectId}/pages/${data.pageId}/upload`, {
        method: 'POST',
        body: formData
      });

      if (!uploadRes.ok) throw new Error('Failed to upload image');

      // 3. Update project meta and immediately switch
      setProjectMeta(data.projectData);
      switchPage(data.pageId);

    } catch (err) {
      console.error('Failed to add page:', err);
      alert('Failed to add page.');
    } finally {
      setIsAddingPage(false);
      e.target.value = null; // reset input
    }
  };

  const handleRename = () => {
    setShowMenu(false);
    const newName = prompt('Rename project:', projectMeta?.name);
    if (newName && newName.trim() !== '') {
      setProjectMeta({ ...projectMeta, name: newName.trim() });
    }
  };

  const handleDuplicate = async () => {
    setShowMenu(false);
    try {
      const res = await authFetch(`/api/projects/${currentProjectId}/duplicate`, {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success && data.id) {
        await loadProject(data.id);
      }
    } catch (err) {
      console.error('Failed to duplicate:', err);
      alert('Failed to duplicate project.');
    }
  };

  const handleDelete = async () => {
    setShowMenu(false);
    if (!window.confirm('Are you sure you want to delete this project? This cannot be undone.')) return;
    
    setIsDeleting(true);
    try {
      await authFetch(`/api/projects/${currentProjectId}`, {
        method: 'DELETE'
      });
      setCurrentProjectId(null); // Return to Dashboard
    } catch (err) {
      console.error('Failed to delete:', err);
      alert('Failed to delete project.');
      setIsDeleting(false);
    }
  };

  if (!projectMeta) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '16px', color: '#fff' }}>
      
      {/* Project Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', position: 'relative' }}>
        <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {projectMeta.name}
        </h2>
        <button 
          onClick={() => setShowMenu(!showMenu)} 
          className="btn-ghost" 
          style={{ padding: '4px 8px', fontSize: '16px', borderRadius: '4px' }}
        >
          ⋮
        </button>
        
        {/* Dropdown Menu */}
        {showMenu && (
          <div style={{ 
            position: 'absolute', top: '32px', right: 0, background: '#222', border: '1px solid #444', 
            borderRadius: '8px', padding: '8px', zIndex: 1000, display: 'flex', flexDirection: 'column', gap: '4px',
            minWidth: '120px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
          }}>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={handleRename}>✏️ Rename</button>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={handleDuplicate}>📑 Duplicate</button>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px', color: '#ff4444' }} onClick={handleDelete} disabled={isDeleting}>
              🗑️ Delete
            </button>
          </div>
        )}
      </div>

      {/* Left Sidebar View Toggle & Pages List */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', padding: '2px', gap: '2px' }}>
          <button 
            onClick={() => setSidebarView('pages')}
            style={{ 
              padding: '6px 12px', fontSize: '12px', borderRadius: '4px', border: 'none', cursor: 'pointer',
              background: sidebarView === 'pages' ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: sidebarView === 'pages' ? '#fff' : '#888',
              display: 'flex', alignItems: 'center', gap: '6px', fontWeight: sidebarView === 'pages' ? 'bold' : 'normal',
              transition: 'all 0.2s'
            }}
          >
            📄 Pages
          </button>
          <button 
            onClick={() => setSidebarView('bubbles')}
            style={{ 
              padding: '6px 12px', fontSize: '12px', borderRadius: '4px', border: 'none', cursor: 'pointer',
              background: sidebarView === 'bubbles' ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: sidebarView === 'bubbles' ? '#fff' : '#888',
              display: 'flex', alignItems: 'center', gap: '6px', fontWeight: sidebarView === 'bubbles' ? 'bold' : 'normal',
              transition: 'all 0.2s'
            }}
          >
            🫧 Bubbles
          </button>
        </div>
        
        {sidebarView === 'pages' && (
          <button 
            onClick={handleAddPage} 
            disabled={isAddingPage}
            className="btn-primary" 
            style={{ padding: '4px 8px', fontSize: '12px' }}
          >
            + Add Page
          </button>
        )}
        
        <input 
          type="file" 
          accept="image/*" 
          ref={fileInputRef} 
          style={{ display: 'none' }} 
          onChange={handleFileUpload} 
        />
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {sidebarView === 'pages' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {projectMeta.pages?.map((pageId, index) => {
            const isActive = pageId === currentPageId;
            const pageStatus = pagesCache[pageId]?.status; // 'loading', 'ready', 'saving', 'error'
            
            return (
              <div 
                key={pageId}
                onClick={() => switchPage(pageId)}
                style={{ 
                  display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', 
                  background: isActive ? 'rgba(120, 87, 255, 0.1)' : 'rgba(255,255,255,0.02)', 
                  borderLeft: `3px solid ${isActive ? '#7857ff' : 'transparent'}`,
                  borderRadius: '0 8px 8px 0', cursor: 'pointer',
                  transition: 'all 0.2s'
                }}>
                <div style={{ width: '40px', height: '40px', background: '#333', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', color: '#888' }}>
                  {pageId}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 'bold', fontSize: '14px', color: isActive ? '#fff' : '#aaa', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    Page {index + 1}
                    {pageStatus === 'loading' && <span style={{ fontSize: '12px', color: '#7857ff' }}>↻</span>}
                    {pageStatus === 'saving' && <span style={{ fontSize: '12px', color: '#4caf50' }}>💾</span>}
                    {pageStatus === 'error' && <span style={{ fontSize: '12px', color: '#f44336' }}>⚠️</span>}
                  </div>
                  <div style={{ fontSize: '12px', color: '#666', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {pageId} {pageStatus === 'error' && <span style={{color: '#f44336'}}>(Failed)</span>}
                    {pageStatus === 'error' && (
                      <button 
                        onClick={(e) => { e.stopPropagation(); retrySavePage(pageId); }}
                        style={{ background: '#f44336', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '10px', padding: '2px 6px', cursor: 'pointer' }}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
                <button 
                  onClick={(e) => { 
                    e.stopPropagation(); 
                    if (window.confirm('Are you sure you want to delete this page?')) {
                      deletePage(pageId);
                    }
                  }}
                  className="btn-ghost"
                  style={{ 
                    padding: '4px', fontSize: '14px', borderRadius: '4px', 
                    color: '#ff4444', opacity: 0.7, marginLeft: 'auto' 
                  }}
                  title="Delete Page"
                >
                  🗑️
                </button>
              </div>
            );
          })}
        </div>
        ) : (
          <div style={{ margin: '-16px', padding: '16px', height: '100%' }}>
            <TextPropertiesPanel />
          </div>
        )}
      </div>
      
    </div>
  );
}
