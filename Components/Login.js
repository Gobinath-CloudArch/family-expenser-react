import React, { useState, useContext } from 'react';
import { GlobalContext } from '../context/GlobalState';

export default function Login() {
  const { apiGetJSONP, loginUser } = useContext(GlobalContext);
  const [selectedId, setSelectedId] = useState('gobinath');
  const [selectedName, setSelectedName] = useState('Gobinath');
  const [pass, setPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiGetJSONP({ action: 'verifyUser', user: selectedId, pass: pass.trim() });
      if (res && (res.valid || res.ok)) {
        loginUser({ id: res.id || selectedId, name: res.user || selectedName, role: res.role || 'Owner' }, pass.trim());
        return;
      }
      if (res && (res.valid === false || res.ok === false)) {
        setError(res.message || 'Incorrect cloud password.');
        setLoading(false);
        return;
      }
    } catch {}

    // Offline fallback
    const db = JSON.parse(localStorage.getItem('gf_local_auth') || '{}');
    const cached = db[selectedId.toLowerCase()] || db[selectedName.toLowerCase()];
    if ((cached && atob(cached) === pass.trim()) || (!cached && pass.trim() === 'admin123')) {
      loginUser({ id: selectedId, name: selectedName, role: selectedId === 'gobinath' ? 'Admin' : 'Member' }, pass.trim());
      return;
    }
    setError('Incorrect password. Default is admin123');
    setLoading(false);
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand-icon" style={{ width: 64, height: 64, margin: '0 auto 14px', fontSize: 28 }}>A</div>
        <h2 style={{ marginBottom: 6 }}>ஆதிரா மதிவதனி Family</h2>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 20 }}>Finance Workspace • React Edition</p>
        {error && <div className="alert-err">{error}</div>}
        <div className="user-switch">
          <button type="button" className={`user-btn ${selectedId === 'gobinath' ? 'active' : ''}`} onClick={() => { setSelectedId('gobinath'); setSelectedName('Gobinath'); }}>Gobinath</button>
          <button type="button" className={`user-btn ${selectedId === 'avadaipriya' ? 'active' : ''}`} onClick={() => { setSelectedId('avadaipriya'); setSelectedName('Avadaipriya K.'); }}>Avadaipriya K.</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-group" style={{ textAlign: 'left' }}>
            <label>Cloud Password</label>
            <input type="password" className="input-field" value={pass} onChange={e => setPass(e.target.value)} placeholder="Enter password..." required />
          </div>
          <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center', padding: 13 }} disabled={loading}>
            {loading ? 'Verifying Cloud...' : 'Access Workspace →'}
          </button>
        </form>
      </div>
    </div>
  );
}
