import React, { useEffect, useState } from 'react';
import { Bell, ShieldAlert, FileCheck2, ClipboardList } from 'lucide-react';
import { apiRequest } from '../api';

export default function NoticesAuditTab({ user, onEmergencyUpdate }) {
  const [notices, setNotices] = useState([]);
  const [sections, setSections] = useState([]);
  const [logs, setLogs] = useState([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState(user.role === 'FACULTY' ? 'STUDENT' : 'ALL');
  const [sectionId, setSectionId] = useState('');
  const [isTask, setIsTask] = useState(false);
  const [dueDate, setDueDate] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [overrideDate, setOverrideDate] = useState(new Date().toISOString().slice(0, 10));
  const [msg, setMsg] = useState(null);

  const canBroadcast = ['ADMIN', 'FACULTY', 'EXAM_OFFICE', 'FINANCE_OFFICER'].includes(user.role);
  const canViewAudit = ['ADMIN', 'FACULTY', 'EXAM_OFFICE', 'FINANCE_OFFICER'].includes(user.role);

  async function loadAll() {
    try {
      const reqs = [apiRequest('/notices/')];
      if (canBroadcast) reqs.push(apiRequest('/sections/'));
      if (canViewAudit) reqs.push(apiRequest('/audit-logs/'));
      const res = await Promise.all(reqs);
      setNotices(res[0].notices || []);
      let idx = 1;
      if (canBroadcast) {
        const secs = res[idx]?.sections || [];
        setSections(secs);
        idx += 1;
      }
      if (canViewAudit) {
        setLogs(res[idx]?.logs || []);
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handlePublish(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/notices/', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content,
          target_audience: sectionId ? 'STUDENT' : audience,
          section_id: sectionId || null,
          is_task: isTask,
          due_date: isTask && dueDate ? dueDate : null,
          is_emergency: isEmergency,
          override_date: isEmergency ? overrideDate : null,
        }),
      });
      setMsg({
        type: 'success',
        text: isEmergency
          ? `Emergency Override Published! Suspended ${res.suspended_bookings} conflicting bookings on ${overrideDate}.`
          : sectionId
          ? `Course ${isTask ? 'Task' : 'Notice'} delivered to all students enrolled in ${res.notice?.course_code}!`
          : 'Notice broadcast published!',
      });
      setTitle('');
      setContent('');
      setIsTask(false);
      setDueDate('');
      setIsEmergency(false);
      await loadAll();
      if (onEmergencyUpdate) onEmergencyUpdate();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Campus &amp; Course Notices, Class Tasks &amp; Audit Trail</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Course-specific notices &amp; tasks delivered directly to enrolled students, emergency overrides, and SHA-256 operational audit ledger
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {canBroadcast && (
        <div className="panel">
          <div className="panel-title">
            <span>Publish Campus Notice, Course Announcement or Class Task</span>
            <Bell size={18} />
          </div>
          <form onSubmit={handlePublish}>
            <div className="form-grid">
              <div className="field">
                <label>Notice / Task Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lab Quiz Tomorrow / Project Task" required />
              </div>
              <div className="field">
                <label>Target Course Section (Optional)</label>
                <select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                  <option value="">Campus-Wide Notice (All matching audience)</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Course: {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; Enrolled Students ({s.enrolled_count})
                    </option>
                  ))}
                </select>
              </div>
              {!sectionId && (
                <div className="field">
                  <label>Target Audience</label>
                  <select value={audience} onChange={(e) => setAudience(e.target.value)}>
                    <option value="ALL">All Campus Users</option>
                    <option value="STUDENT">Students Only</option>
                    <option value="FACULTY">Faculty Only</option>
                    <option value="STAFF">Staff Only</option>
                  </select>
                </div>
              )}
            </div>
            <div className="field">
              <label>Notice / Task Instructions</label>
              <textarea rows={2} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Enter official notice or student task details..." required />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, color: 'var(--navy)', cursor: 'pointer' }}>
                <input type="checkbox" checked={isTask} onChange={(e) => setIsTask(e.target.checked)} />
                <ClipboardList size={16} /> Mark as Actionable Class Task
              </label>
              {isTask && (
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={{ padding: '0.35rem 0.6rem' }} />
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, color: 'var(--danger)', cursor: 'pointer' }}>
                <input type="checkbox" checked={isEmergency} onChange={(e) => setIsEmergency(e.target.checked)} />
                <ShieldAlert size={16} /> Flag as Emergency Campus Override (suspends room bookings on selected date)
              </label>
              {isEmergency && (
                <input type="date" value={overrideDate} onChange={(e) => setOverrideDate(e.target.value)} style={{ padding: '0.35rem 0.6rem' }} />
              )}
            </div>
            <button type="submit" className={`btn ${isEmergency ? 'btn-danger' : 'btn-primary'}`}>
              {isEmergency ? 'Broadcast Emergency Alert & Override' : sectionId ? 'Send to Enrolled Course Students' : 'Publish Official Notice'}
            </button>
          </form>
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><span>Visible Announcements &amp; Enrolled Course Tasks ({notices.length})</span></div>
        {notices.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No notices posted yet.</p>
        ) : (
          notices.map((n) => (
            <div
              key={n.id}
              style={{
                padding: '0.85rem 1rem',
                marginBottom: '0.7rem',
                borderRadius: '8px',
                border: `1px solid ${n.is_emergency ? '#f5c2c2' : n.course_code ? '#bfd2ea' : 'var(--border)'}`,
                background: n.is_emergency ? 'var(--danger-bg)' : n.course_code ? 'var(--navy-soft)' : 'var(--bg)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong style={{ color: n.is_emergency ? 'var(--danger)' : 'var(--navy)' }}>
                  {n.is_emergency ? '[EMERGENCY OVERRIDE] ' : ''}
                  {n.course_code ? `[${n.course_code} Sec ${String(n.section_number).padStart(2, '0')}] ` : ''}
                  {n.title}
                </strong>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {n.is_task && (
                    <span className="badge badge-gold">
                      CLASS TASK{n.due_date ? ` • Due: ${n.due_date}` : ''}
                    </span>
                  )}
                  <span className="badge badge-info">
                    {n.course_code ? `Enrolled: ${n.course_code}` : n.target_audience}
                  </span>
                </div>
              </div>
              <p style={{ marginTop: '0.35rem', fontSize: '0.88rem' }}>{n.content}</p>
              <div style={{ marginTop: '0.35rem', fontSize: '0.76rem', color: 'var(--muted)' }}>
                Published by {n.author_name} &bull; {new Date(n.created_at).toLocaleString()}
                {n.override_date && ` • Schedule Override Date: ${n.override_date}`}
              </div>
            </div>
          ))
        )}
      </div>

      {canViewAudit && (
        <div className="panel">
          <div className="panel-title">
            <span>Immutable SHA-256 Operational Audit Ledger</span>
            <FileCheck2 size={18} />
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor Email</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Details</th>
                  <th>Chain Hash (SHA-256)</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontSize: '0.78rem' }}>{new Date(l.created_at).toLocaleString()}</td>
                    <td>{l.actor_email}</td>
                    <td><span className="badge badge-info">{l.action}</span></td>
                    <td>{l.target_entity}</td>
                    <td style={{ maxWidth: '280px', fontSize: '0.8rem' }}>{l.details}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--muted)' }}>{l.sha256_chain_hash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
