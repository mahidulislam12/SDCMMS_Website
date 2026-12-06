import React, { useEffect, useState } from 'react';
import { QrCode, Lock, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api';

export default function AttendanceTab({ user }) {
  const [sections, setSections] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedSection, setSelectedSection] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [deviceId, setDeviceId] = useState(() => `WEB-${navigator.platform || 'CLIENT'}`.slice(0, 40));
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  async function loadAll() {
    try {
      const [secRes, sesRes] = await Promise.all([
        apiRequest('/sections/'),
        apiRequest('/attendance/sessions/'),
      ]);
      setSections(secRes.sections || []);
      setSessions(sesRes.sessions || []);
      if (!selectedSection && secRes.sections?.length) {
        setSelectedSection(secRes.sections[0].id);
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleStartSession() {
    if (!selectedSection) return;
    setLoading(true);
    setMsg(null);
    try {
      const res = await apiRequest('/attendance/sessions/start/', {
        method: 'POST',
        body: JSON.stringify({ section_id: selectedSection, expiration_minutes: 15 }),
      });
      setMsg({ type: 'success', text: `Attendance Session Started! Active Token: ${res.rotating_token}` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckIn(e) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = await apiRequest('/attendance/checkin/', {
        method: 'POST',
        body: JSON.stringify({ token: tokenInput, device_fingerprint: deviceId }),
      });
      setMsg({
        type: res.status === 'FLAGGED' ? 'error' : 'success',
        text: res.warning || res.message,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleLock(sessionId) {
    setLoading(true);
    try {
      await apiRequest(`/attendance/sessions/${sessionId}/lock/`, { method: 'POST' });
      setMsg({ type: 'success', text: 'Session locked! Unmarked students automatically recorded as ABSENT.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleOverride(recordId, newStatus) {
    try {
      await apiRequest(`/attendance/records/${recordId}/override/`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus, reason: 'Faculty 24-hour discretionary verification' }),
      });
      setMsg({ type: 'success', text: `Attendance record overridden to ${newStatus} & logged in Audit Trail.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Smart Attendance System</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Rotating token verification, proxy device fingerprint filtering, and immutable session locking
          </p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={loadAll}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {user.role === 'STUDENT' && (
        <div className="panel">
          <div className="panel-title">
            <span>Student Live Check-in</span>
            <QrCode size={18} />
          </div>
          <form onSubmit={handleCheckIn} className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>6-Character Classroom Session Token</label>
              <input
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                placeholder="Enter session token"
                required
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Device Identifier</label>
              <input value={deviceId} onChange={(e) => setDeviceId(e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <CheckCircle size={16} /> Submit Attendance
            </button>
          </form>
        </div>
      )}

      {(user.role === 'FACULTY' || user.role === 'ADMIN') && (
        <div className="panel">
          <div className="panel-title">
            <span>Launch Time-Bound Classroom Session</span>
            <QrCode size={18} />
          </div>
          <div className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Select Course Section</label>
              <select value={selectedSection} onChange={(e) => setSelectedSection(e.target.value)}>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; {s.course_title}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn btn-primary" onClick={handleStartSession} disabled={loading}>
              Start Live Attendance Session
            </button>
          </div>
        </div>
      )}

      {sessions.map((s) => (
        <div key={s.id} className="panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h3 style={{ color: 'var(--navy)' }}>
                {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; {s.course_title}
              </h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                Date: {s.session_date} &bull; Instructor: {s.faculty_name} &bull; Window: {s.expiration_minutes} mins
              </div>
              <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className={`badge ${s.is_locked ? 'badge-info' : 'badge-success'}`}>
                  {s.is_locked ? 'LOCKED' : 'LIVE WINDOW OPEN'}
                </span>
                <span className="badge badge-success">Present: {s.present_count}</span>
                <span className="badge badge-danger">Absent: {s.absent_count}</span>
                {s.flagged_count > 0 && <span className="badge badge-warn">Proxy Flagged: {s.flagged_count}</span>}
                {s.my_status && <span className="badge badge-gold">Your Status: {s.my_status}</span>}
              </div>
            </div>

            {(user.role === 'FACULTY' || user.role === 'ADMIN') && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                {!s.is_locked && (
                  <>
                    <div className="token-display">{s.rotating_token}</div>
                    <button className="btn btn-danger" onClick={() => handleLock(s.id)} disabled={loading}>
                      <Lock size={15} /> Close &amp; Lock Session
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {s.records && s.records.length > 0 && (
            <div className="table-scroll" style={{ marginTop: '1rem' }}>
              <table>
                <thead>
                  <tr>
                    <th>Student ID</th>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Device Hash</th>
                    <th>Override Note</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {s.records.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.student_id}</strong></td>
                      <td>{r.student_name}</td>
                      <td>
                        <span className={`badge ${r.status === 'PRESENT' ? 'badge-success' : r.status === 'FLAGGED' ? 'badge-warn' : 'badge-danger'}`}>
                          {r.status}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{r.device_fingerprint || '—'}</td>
                      <td style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{r.override_reason || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          {r.status !== 'PRESENT' && (
                            <button className="btn btn-outline btn-sm" onClick={() => handleOverride(r.id, 'PRESENT')}>
                              Mark Present
                            </button>
                          )}
                          {r.status !== 'ABSENT' && (
                            <button className="btn btn-danger btn-sm" onClick={() => handleOverride(r.id, 'ABSENT')}>
                              Mark Absent
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
