import React, { useRef } from 'react';
import useStore from '../../store.js';

export default function UploadZone() {
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const { setCurrentFile } = useStore();

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    if (files.length > 0) {
      const file = files[0];
      setCurrentFile(file);
    }
  };

  return (
    <div className="upload-zone" id="upload-zone-react">
      <div className="upload-zone-inner">
        <div className="upload-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
        </div>
        <h3 className="upload-title">Drop your images here</h3>
        <p className="upload-hint">or click to browse files</p>
        <p className="upload-formats">Supports PNG, JPG, JPEG, BMP, WEBP, TIFF</p>
        
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileSelect}
          accept="image/png,image/jpeg,image/jpg,image/bmp,image/webp,image/tiff" 
          multiple 
          hidden 
        />
        <input 
          type="file" 
          ref={folderInputRef}
          onChange={handleFileSelect}
          webkitdirectory="true" 
          directory="true" 
          accept="image/*" 
          hidden 
        />
        
        <div className="upload-mode-toggle" style={{ marginTop: '12px', display: 'flex', gap: '10px', justifyContent: 'center' }}>
          <button onClick={() => fileInputRef.current?.click()} className="btn-ghost" style={{ fontSize: '0.8rem', padding: '6px 16px', borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <line x1="12" y1="8" x2="12" y2="16"/>
              <line x1="8" y1="12" x2="16" y2="12"/>
            </svg>
            Select Files
          </button>
          <button onClick={() => folderInputRef.current?.click()} className="btn-ghost" style={{ fontSize: '0.8rem', padding: '6px 16px' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
            Select Folder
          </button>
        </div>
      </div>
    </div>
  );
}
