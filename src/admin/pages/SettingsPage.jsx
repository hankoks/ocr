import React, { useEffect, useState } from 'react';
import { fetchSettings, updateSettings } from '../adminApi.js';
import toast from 'react-hot-toast';

export default function SettingsPage() {
  const [settings, setSettings] = useState({
    maintenanceMode: 'false',
    allowSignups: 'true',
    requireApproval: 'true',
    maxUploadSizeMb: '50',
    adminEmailContact: ''
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSettings()
      .then(setSettings)
      .catch(err => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (key, value) => {
    setSettings(s => ({ ...s, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSettings(settings);
      toast.success('Settings updated atomically and applied immediately.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div style={{ color: '#888' }}>Loading settings...</div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2 style={{ fontWeight: 500, margin: 0 }}>System Configuration</h2>
        <button 
          onClick={handleSave} 
          disabled={saving}
          style={{ background: '#2ed573', color: '#000', border: 'none', padding: '8px 24px', borderRadius: '4px', cursor: saving ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        
        {/* Security & Access */}
        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '24px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <h3 style={{ marginTop: 0, marginBottom: '24px', color: '#fff', fontSize: '16px' }}>Security & Access</h3>
          
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', color: '#a0a0b0' }}>Allow New Signups</label>
            <select 
              value={settings.allowSignups} 
              onChange={e => handleChange('allowSignups', e.target.value)}
              style={{ width: '100%', background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '12px', borderRadius: '4px' }}
            >
              <option value="true">Enabled (Users can register)</option>
              <option value="false">Disabled (No new accounts)</option>
            </select>
            <p style={{ margin: '8px 0 0 0', fontSize: '11px', color: '#666' }}>Controls whether the registration page accepts new submissions.</p>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', color: '#a0a0b0' }}>Require Admin Approval</label>
            <select 
              value={settings.requireApproval} 
              onChange={e => handleChange('requireApproval', e.target.value)}
              style={{ width: '100%', background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '12px', borderRadius: '4px' }}
            >
              <option value="true">Yes (Accounts start as Pending)</option>
              <option value="false">No (Instant Approval)</option>
            </select>
          </div>
        </div>

        {/* System Modes */}
        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '24px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <h3 style={{ marginTop: 0, marginBottom: '24px', color: '#fff', fontSize: '16px' }}>System Modes</h3>
          
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', color: '#ff4757', fontWeight: 'bold' }}>
              Maintenance Mode
            </label>
            <select 
              value={settings.maintenanceMode} 
              onChange={e => handleChange('maintenanceMode', e.target.value)}
              style={{ width: '100%', background: '#ff475720', border: '1px solid #ff4757', color: '#fff', padding: '12px', borderRadius: '4px' }}
            >
              <option value="false">Disabled (Normal Operation)</option>
              <option value="true">Enabled (Blocks all employee access)</option>
            </select>
            <p style={{ margin: '8px 0 0 0', fontSize: '11px', color: '#ff475780' }}>Warning: Enabling this will immediately block non-admins from using the API.</p>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', color: '#a0a0b0' }}>Max Upload Size (MB)</label>
            <input 
              type="number"
              value={settings.maxUploadSizeMb}
              onChange={e => handleChange('maxUploadSizeMb', e.target.value)}
              style={{ width: '100%', background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '12px', borderRadius: '4px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '8px', color: '#a0a0b0' }}>Support Contact Email</label>
            <input 
              type="email"
              value={settings.adminEmailContact}
              onChange={e => handleChange('adminEmailContact', e.target.value)}
              style={{ width: '100%', background: '#000', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', padding: '12px', borderRadius: '4px', boxSizing: 'border-box' }}
            />
          </div>
        </div>

      </div>
    </div>
  );
}