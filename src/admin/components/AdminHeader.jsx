import React, { useEffect, useState } from 'react';
import { fetchNotifications } from '../adminApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';

export default function AdminHeader() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    fetchNotifications().then(data => {
      setNotifications(data.notifications || []);
    }).catch(console.error);
  }, []);

  return (
    <div style={{ 
      height: '70px', 
      background: '#0a0a0f', 
      borderBottom: '1px solid rgba(255,255,255,0.05)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px'
    }}>
      <div style={{ fontSize: '18px', fontWeight: 600 }}>Overview</div>
      
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
        
        {/* Notifications */}
        <div style={{ position: 'relative', cursor: 'pointer' }} onClick={() => setShowDropdown(!showDropdown)}>
          <span style={{ fontSize: '20px' }}>🔔</span>
          {notifications.length > 0 && (
            <div style={{
              position: 'absolute', top: '-4px', right: '-4px',
              background: '#ff4757', color: 'white', fontSize: '10px',
              width: '16px', height: '16px', borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 'bold'
            }}>
              {notifications.length}
            </div>
          )}

          {showDropdown && (
            <div style={{
              position: 'absolute', top: '30px', right: 0,
              background: '#1a1a24', border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px', width: '300px', zIndex: 100,
              boxShadow: '0 10px 40px rgba(0,0,0,0.5)'
            }}>
              <div style={{ padding: '12px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontWeight: 600 }}>Recent Alerts</div>
              {notifications.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#888' }}>No new alerts.</div>
              ) : (
                notifications.map((n, i) => (
                  <div key={i} style={{ padding: '12px', borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: '12px' }}>
                    <div style={{ color: '#fff', marginBottom: '4px' }}>{n.action}</div>
                    <div style={{ color: '#888' }}>{new Date(n.createdAt * 1000).toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '14px', fontWeight: 600 }}>{user?.name}</div>
            <div style={{ fontSize: '11px', color: '#7857ff', textTransform: 'uppercase' }}>Administrator</div>
          </div>
          <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px' }}>
            {user?.name?.charAt(0)}
          </div>
        </div>
      </div>
    </div>
  );
}
