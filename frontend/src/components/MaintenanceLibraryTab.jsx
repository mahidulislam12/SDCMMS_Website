import React, { useEffect, useState } from 'react';
import { Wrench, BookOpen, Camera, CheckCircle2, AlertTriangle, PlusCircle } from 'lucide-react';
import { apiRequest } from '../api';

export default function MaintenanceLibraryTab({ user }) {
  const [subTab, setSubTab] = useState('maintenance');
  const [tickets, setTickets] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [resources, setResources] = useState([]);
  const [loans, setLoans] = useState([]);
  const [msg, setMsg] = useState(null);

  // Ticket form
  const [roomId, setRoomId] = useState('');
  const [category, setCategory] = useState('AUDIO_VISUAL');
  const [description, setDescription] = useState('');

  // Library Add form (Staff/Admin)
  const [assetCode, setAssetCode] = useState('');
  const [assetTitle, setAssetTitle] = useState('');
  const [assetBrand, setAssetBrand] = useState('');
  const [copies, setCopies] = useState(5);

  async function loadAll() {
    try {
      const [tRes, rRes, lRes] = await Promise.all([
        apiRequest('/tickets/'),
        apiRequest('/classrooms/'),
        apiRequest('/library/'),
      ]);
      setTickets(tRes.tickets || []);
      setRooms(rRes.classrooms || []);
      setResources(lRes.resources || []);
      setLoans(lRes.loans || []);
      if (!roomId && rRes.classrooms?.length) setRoomId(rRes.classrooms[0].id);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmitTicket(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/tickets/', {
        method: 'POST',
        body: JSON.stringify({ classroom_id: roomId, category, description }),
      });
      setMsg({ type: 'success', text: `Maintenance Ticket ${res.ticket_code} created & dispatched (4-hr SLA active).` });
      setDescription('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleUploadProof(ticketId, file) {
    setMsg(null);
    try {
      if (file) {
        const fd = new FormData();
        fd.append('photo', file);
        await apiRequest(`/tickets/${ticketId}/proof/`, { method: 'POST', body: fd });
      } else {
        await apiRequest(`/tickets/${ticketId}/proof/`, {
          method: 'POST',
          body: JSON.stringify({ photo_proof_url: `verified://repair-capture-${Date.now()}.jpg` }),
        });
      }
      setMsg({ type: 'success', text: 'Photographic proof logged! Ticket transitioned to Pending Complainant Sign-off.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleConfirm(ticketId, decision) {
    try {
      await apiRequest(`/tickets/${ticketId}/confirm/`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setMsg({
        type: decision === 'CONFIRM' ? 'success' : 'error',
        text: decision === 'CONFIRM' ? 'Repair verified & ticket closed!' : 'Resolution disputed & escalated to supervisor.',
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleLibraryBorrow(resourceId) {
    setMsg(null);
    try {
      await apiRequest('/library/', { method: 'POST', body: JSON.stringify({ action: 'BORROW', resource_id: resourceId }) });
      setMsg({ type: 'success', text: 'Resource checked out cleanly (14-day loan period).' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleLibraryReturn(loanId) {
    setMsg(null);
    try {
      await apiRequest('/library/', { method: 'POST', body: JSON.stringify({ action: 'RETURN', loan_id: loanId }) });
      setMsg({ type: 'success', text: 'Library resource returned & stock restored!' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleAddResource(e) {
    e.preventDefault();
    try {
      await apiRequest('/library/', {
        method: 'POST',
        body: JSON.stringify({
          action: 'ADD',
          asset_code: assetCode,
          title: assetTitle,
          author_or_brand: assetBrand,
          total_copies: Number(copies),
        }),
      });
      setMsg({ type: 'success', text: `Added library asset ${assetCode} to catalog.` });
      setAssetCode('');
      setAssetTitle('');
      setAssetBrand('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Campus Facility, Library &amp; Maintenance</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            QR-ready defect ticketing with photo closure verification and library resource inventory
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            className={`btn ${subTab === 'maintenance' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('maintenance')}
          >
            <Wrench size={16} /> Maintenance Tickets ({tickets.length})
          </button>
          <button
            className={`btn ${subTab === 'library' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('library')}
          >
            <BookOpen size={16} /> Library Resources ({resources.length})
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {subTab === 'maintenance' ? (
        <>
          <div className="panel">
            <div className="panel-title">
              <span>Report Facility or Classroom Maintenance Defect</span>
              <Wrench size={18} />
            </div>
            <form onSubmit={handleSubmitTicket}>
              <div className="form-grid">
                <div className="field">
                  <label>Room / Lectern QR Location</label>
                  <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.qr_code_tag}] {r.room_number} &mdash; {r.building}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Defect Category</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="AUDIO_VISUAL">Projector / Audio-Visual</option>
                    <option value="HVAC">HVAC / Air Conditioning</option>
                    <option value="ELECTRICAL">Electrical / Lighting</option>
                    <option value="NETWORK">Campus Wi-Fi / Network</option>
                    <option value="PLUMBING">Plumbing</option>
                    <option value="FURNITURE">Classroom Furniture</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Defect Description</label>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the broken equipment or issue..." required />
              </div>
              <button type="submit" className="btn btn-primary">Submit Ticket &amp; Start 4-Hr SLA</button>
            </form>
          </div>

          <div className="panel">
            <div className="panel-title"><span>Live Maintenance Work Orders</span></div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Ticket ID</th>
                    <th>Location &amp; Category</th>
                    <th>Description</th>
                    <th>Assigned Staff</th>
                    <th>Proof</th>
                    <th>Status</th>
                    <th>Workflow Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.ticket_code}</strong></td>
                      <td>
                        <strong>{t.location_label}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{t.category}</div>
                      </td>
                      <td style={{ maxWidth: '250px' }}>{t.description}</td>
                      <td>{t.assigned_to}</td>
                      <td style={{ fontSize: '0.75rem', wordBreak: 'break-all' }}>
                        {t.photo_proof_url ? (
                          <span className="badge badge-info">Photo Logged</span>
                        ) : (
                          'Pending'
                        )}
                      </td>
                      <td>
                        <span className={`badge ${t.status === 'RESOLVED' ? 'badge-success' : t.status === 'ESCALATED' ? 'badge-danger' : 'badge-warn'}`}>
                          {t.status}
                        </span>
                      </td>
                      <td>
                        {(user.role === 'FACILITY_STAFF' || user.role === 'ADMIN') &&
                          ['OPEN', 'IN_PROGRESS', 'ESCALATED'].includes(t.status) && (
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                                <Camera size={14} /> Photo File
                                <input
                                  type="file"
                                  accept="image/*"
                                  hidden
                                  onChange={(e) => handleUploadProof(t.id, e.target.files?.[0])}
                                />
                              </label>
                              <button className="btn btn-primary btn-sm" onClick={() => handleUploadProof(t.id, null)}>
                                Submit Proof
                              </button>
                            </div>
                          )}

                        {t.status === 'PENDING_CONFIRMATION' &&
                          (user.id === t.reporter_id || user.role === 'ADMIN') && (
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <button className="btn btn-primary btn-sm" onClick={() => handleConfirm(t.id, 'CONFIRM')}>
                                <CheckCircle2 size={14} /> Confirm Fix
                              </button>
                              <button className="btn btn-danger btn-sm" onClick={() => handleConfirm(t.id, 'DISPUTE')}>
                                <AlertTriangle size={14} /> Dispute
                              </button>
                            </div>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          {(user.role === 'FACILITY_STAFF' || user.role === 'ADMIN') && (
            <div className="panel">
              <div className="panel-title"><span>Register New Library Book / Equipment Asset</span><PlusCircle size={18} /></div>
              <form onSubmit={handleAddResource} className="form-grid" style={{ alignItems: 'end' }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Asset Code / ISBN</label>
                  <input value={assetCode} onChange={(e) => setAssetCode(e.target.value)} placeholder="e.g. LIB-AI-09" required />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Resource Title</label>
                  <input value={assetTitle} onChange={(e) => setAssetTitle(e.target.value)} placeholder="Title" required />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Author / Publisher</label>
                  <input value={assetBrand} onChange={(e) => setAssetBrand(e.target.value)} placeholder="Author or Lab" required />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Total Copies</label>
                  <input type="number" min="1" value={copies} onChange={(e) => setCopies(e.target.value)} required />
                </div>
                <button type="submit" className="btn btn-primary">Add to Library</button>
              </form>
            </div>
          )}

          <div className="panel">
            <div className="panel-title"><span>Library Books &amp; Lab Kit Inventory</span></div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Asset Code</th>
                    <th>Title &amp; Author</th>
                    <th>Category</th>
                    <th>Shelf Location</th>
                    <th>Availability</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {resources.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.asset_code}</strong></td>
                      <td>
                        <strong>{r.title}</strong>
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{r.author_or_brand}</div>
                      </td>
                      <td><span className="badge badge-info">{r.category}</span></td>
                      <td>{r.shelf_location}</td>
                      <td>
                        <span className={`badge ${r.available_copies > 0 ? 'badge-success' : 'badge-danger'}`}>
                          {r.available_copies} / {r.total_copies} Available
                        </span>
                      </td>
                      <td>
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={r.available_copies === 0}
                          onClick={() => handleLibraryBorrow(r.id)}
                        >
                          Borrow (14 Days)
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title"><span>Active &amp; Returned Library Loans</span></div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Title</th>
                    <th>Borrower</th>
                    <th>Due Date</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map((l) => (
                    <tr key={l.id}>
                      <td><strong>{l.asset_code}</strong></td>
                      <td>{l.title}</td>
                      <td>{l.borrower_name} ({l.borrower_id})</td>
                      <td>{l.due_date}</td>
                      <td>
                        <span className={`badge ${l.status === 'RETURNED' ? 'badge-success' : 'badge-gold'}`}>
                          {l.status}
                        </span>
                      </td>
                      <td>
                        {l.status === 'BORROWED' && (
                          <button className="btn btn-outline btn-sm" onClick={() => handleLibraryReturn(l.id)}>
                            Mark Returned
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
