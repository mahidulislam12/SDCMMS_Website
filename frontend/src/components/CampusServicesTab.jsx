import React, { useEffect, useState } from 'react';
import { ClipboardCheck, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { apiRequest } from '../api';

const SERVICE_TYPES = [
  { value: 'OFFICIAL_TRANSCRIPT', label: 'Official Transcript & Grade Sheet' },
  { value: 'BONAFIDE_CERT', label: 'Bonafide / Studentship Certificate' },
  { value: 'ID_CARD', label: 'University ID Card Issue / Replacement' },
  { value: 'COURSE_ADD_DROP', label: 'Course Add / Drop Authorization' },
  { value: 'SCHOLARSHIP_WAIVER', label: 'Tuition Waiver / Financial Aid Review' },
  { value: 'TRANSPORT_PASS', label: 'Campus Shuttle & Transport Pass' },
  { value: 'HOSTEL_ALLOCATION', label: 'Residential Hall / Hostel Seat' },
  { value: 'FACULTY_LEAVE', label: 'Faculty / Staff Official Leave' },
  { value: 'IT_ACCESS', label: 'Institutional Email / LMS / Network Support' },
];

export default function CampusServicesTab({ user }) {
  const canGovern = ['ADMIN', 'EXAM_OFFICE', 'FINANCE_OFFICER', 'FACILITY_STAFF'].includes(user.role);
  const [requests, setRequests] = useState([]);
  const [serviceType, setServiceType] = useState(user.role === 'FACULTY' ? 'FACULTY_LEAVE' : 'OFFICIAL_TRANSCRIPT');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [remarks, setRemarks] = useState({});
  const [msg, setMsg] = useState(null);

  async function loadAll() {
    try {
      const res = await apiRequest('/services/');
      setRequests(res.requests || []);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await apiRequest('/services/', {
        method: 'POST',
        body: JSON.stringify({ service_type: serviceType, subject, details }),
      });
      setMsg({ type: 'success', text: `Service ticket ${r.request.request_code} submitted cleanly to University Administration.` });
      setSubject('');
      setDetails('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleAction(reqId, status) {
    setMsg(null);
    try {
      const r = await apiRequest(`/services/${reqId}/action/`, {
        method: 'POST',
        body: JSON.stringify({ status, admin_remarks: remarks[reqId] || '' }),
      });
      setMsg({ type: 'success', text: `Request ${r.request.request_code} updated to ${r.request.status}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>University Registrar, Transport, Hostel &amp; Support Services</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Central desk for academic certificates, ID cards, advising add/drop, tuition waiver petitions, shuttle passes, hostel seats, and faculty leave
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><span>Submit University Service / Registrar Request</span><ClipboardCheck size={18} /></div>
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field">
              <label>Service Category</label>
              <select value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
                {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Request Subject</label>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief request title" required />
            </div>
          </div>
          <div className="field">
            <label>Details &amp; Supporting Context</label>
            <textarea rows={2} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Describe your request, route/term, or requirement..." required />
          </div>
          <button type="submit" className="btn btn-primary">Submit to University Desk</button>
        </form>
      </div>

      <div className="panel">
        <div className="panel-title"><span>Service Requests Queue ({requests.length})</span><Clock size={18} /></div>
        {requests.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No service requests filed yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Tracking #</th>
                  <th>Requester</th>
                  <th>Service &amp; Details</th>
                  <th>Status &amp; Remarks</th>
                  {canGovern && <th>Administration Decision</th>}
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.request_code}</strong></td>
                    <td>
                      <div><strong>{r.requester_id}</strong></div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{r.requester_name} ({r.requester_role})</div>
                    </td>
                    <td>
                      <div><span className="badge badge-info">{r.service_type}</span> <strong>{r.subject}</strong></div>
                      <div style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>{r.details}</div>
                    </td>
                    <td>
                      <span className={`badge ${r.status === 'COMPLETED' || r.status === 'APPROVED' ? 'badge-success' : r.status === 'REJECTED' ? 'badge-danger' : 'badge-warn'}`}>
                        {r.status}
                      </span>
                      {r.admin_remarks && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.2rem' }}>
                          Note: {r.admin_remarks} ({r.reviewed_by || 'Admin'})
                        </div>
                      )}
                    </td>
                    {canGovern && (
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <input
                            placeholder="Optional remarks..."
                            value={remarks[r.id] || ''}
                            onChange={(e) => setRemarks({ ...remarks, [r.id]: e.target.value })}
                            style={{ padding: '0.3rem 0.5rem', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '0.78rem' }}
                          />
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <button className="btn btn-outline btn-sm" onClick={() => handleAction(r.id, 'APPROVED')}>
                              Approve
                            </button>
                            <button className="btn btn-primary btn-sm" onClick={() => handleAction(r.id, 'COMPLETED')}>
                              <CheckCircle2 size={13} /> Complete
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => handleAction(r.id, 'REJECTED')}>
                              <XCircle size={13} /> Reject
                            </button>
                          </div>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
