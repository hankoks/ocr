import React from 'react';
import { useSocketPresence } from '../../hooks/useSocketPresence.js';

export default function PresenceIndicator({ projectId }) {
  const activeUsers = useSocketPresence(projectId);

  if (!activeUsers || activeUsers.length === 0) return null;

  return (
    <div style={{
      position: 'absolute',
      top: '16px',
      right: '16px',
      display: 'flex',
      gap: '8px',
      zIndex: 1000,
      background: 'rgba(0,0,0,0.6)',
      padding: '4px 8px',
      borderRadius: '20px',
      alignItems: 'center',
      border: '1px solid rgba(255,255,255,0.1)'
    }}>
      <div style={{ fontSize: '10px', color: '#aaa', textTransform: 'uppercase', marginRight: '4px' }}>
        Live
      </div>
      <div style={{ display: 'flex' }}>
        {activeUsers.map((user, idx) => (
          <div 
            key={user.id} 
            title={user.name}
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '50%',
              background: `hsl(${user.id * 50 % 360}, 70%, 50%)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              color: '#fff',
              border: '2px solid #111',
              marginLeft: idx > 0 ? '-8px' : '0',
              zIndex: 100 - idx
            }}
          >
            {user.name ? user.name.charAt(0).toUpperCase() : '?'}
          </div>
        ))}
      </div>
    </div>
  );
}
