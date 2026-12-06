import React, { useEffect, useState } from 'react';
import { Building2, CalendarPlus, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api';

export default function SchedulingTab({ user }) {
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [classroomId, setClassroomId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('15:30');
  const [attendees, setAttendees] = useState(35);
  const [purpose, setPurpose] = useState('');
  const [alternatives, setAlternatives] = useState([]);
  const [msg, setMsg] = useState(null);

  async function loadAll() {
    try {
      const [rRes, bRes] = await Promise.all([apiRequest('/classrooms/'), apiRequest('/bookings/')]);
      setRooms(rRes.classrooms || []);
      setBookings(bRes.bookings || []);
      if (!classroomId && rRes.classrooms?.length) {
        setClassroomId(rRes.classrooms[0].id);
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function submitBooking(targetRoomId) {
    setMsg(null);
    setAlternatives([]);
    try {
      const res = await apiRequest('/bookings/create/', {
        method: 'POST',
        body: JSON.stringify({
          classroom_id: targetRoomId || classroomId,
          booking_date: date,
          start_time: startTime,
          end_time: endTime,
          expected_attendees: Number(attendees),
          purpose,
        }),
      });
      setMsg({
        type: 'success',
        text: `Room Reserved Successfully! Security Gate Pass UUID: ${res.gate_pass_code}`,
      });
      setPurpose('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
      if (err.data?.alternatives) {
        setAlternatives(err.data.alternatives);
      }
    }
  }

  async function handleCancel(id) {
    try {
      await apiRequest(`/bookings/${id}/`, { method: 'DELETE' });
      setMsg({ type: 'success', text: 'Reservation cancelled cleanly.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Conflict-Free Class &amp; Room Scheduling</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Real-time timetable collision check with automatic nearest-capacity room recommendation
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          <div>{msg.text}</div>
          {alternatives.length > 0 && (
            <div style={{ marginTop: '0.65rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <strong>Available Alternative Rooms:</strong>
              {alternatives.map((alt) => (
                <button
                  key={alt.id}
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => submitBooking(alt.id)}
                >
                  Book {alt.room_number} ({alt.seat_capacity} seats) Instead
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <span>Reserve Classroom or Computing Lab</span>
          <CalendarPlus size={18} />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitBooking();
          }}
        >
          <div className="form-grid">
            <div className="field">
              <label>Select Room / Lab</label>
              <select value={classroomId} onChange={(e) => setClassroomId(e.target.value)}>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.room_number} ({r.building}, {r.seat_capacity} seats{r.is_lab_facility ? ', Lab' : ''})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Booking Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Start Time</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
            </div>
            <div className="field">
              <label>End Time</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
            </div>
            <div className="field">
              <label>Expected Attendees</label>
              <input type="number" min="5" max="200" value={attendees} onChange={(e) => setAttendees(e.target.value)} required />
            </div>
            <div className="field">
              <label>Event / Lecture Purpose</label>
              <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Enter reservation purpose" required />
            </div>
          </div>
          <button type="submit" className="btn btn-primary">
            <CheckCircle2 size={16} /> Validate Conflict &amp; Reserve Space
          </button>
        </form>
      </div>

      <div className="panel">
        <div className="panel-title">
          <span>Active Reservations &amp; Security Gate Passes</span>
          <Building2 size={18} />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Room</th>
                <th>Date</th>
                <th>Time Slot</th>
                <th>Purpose</th>
                <th>Requested By</th>
                <th>Gate Pass</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.room_number}</strong><div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{b.building}</div></td>
                  <td>{b.booking_date}</td>
                  <td>{b.start_time} &ndash; {b.end_time}</td>
                  <td>{b.purpose}</td>
                  <td>{b.requester_name}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--navy)' }}>{b.gate_pass_code}</td>
                  <td>
                    <span className={`badge ${b.approval_status === 'CONFIRMED' ? 'badge-success' : 'badge-danger'}`}>
                      {b.approval_status}
                    </span>
                  </td>
                  <td>
                    <button className="btn btn-danger btn-sm" onClick={() => handleCancel(b.id)}>
                      <Trash2 size={14} /> Cancel
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
