import React, { useEffect, useState } from 'react';
import { Award, Lock, Calendar, Save } from 'lucide-react';
import { apiRequest } from '../api';

export default function ExamsGradesTab({ user }) {
  const [exams, setExams] = useState([]);
  const [admitClearance, setAdmitClearance] = useState(null);
  const [clearanceMatrix, setClearanceMatrix] = useState([]);
  const [gpaSummary, setGpaSummary] = useState(null);
  const [grades, setGrades] = useState([]);
  const [sections, setSections] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [edits, setEdits] = useState({});
  const [msg, setMsg] = useState(null);

  // Exam creation state (for Exam Office / Admin)
  const [secId, setSecId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [examType, setExamType] = useState('MIDTERM');
  const [examDate, setExamDate] = useState('2026-12-15');
  const [timeSlot, setTimeSlot] = useState('10:00 AM - 12:00 PM');

  async function loadAll() {
    try {
      const [exRes, grRes, secRes, rRes] = await Promise.all([
        apiRequest('/exams/'),
        apiRequest('/grades/'),
        apiRequest('/sections/'),
        apiRequest('/classrooms/'),
      ]);
      setExams(exRes.exams || []);
      setAdmitClearance(exRes.admit_clearance || null);
      setClearanceMatrix(exRes.clearance_matrix || []);
      setGrades(grRes.grades || []);
      setGpaSummary(grRes.gpa_summary || null);
      setSections(secRes.sections || []);
      setRooms(rRes.classrooms || []);
      if (!secId && secRes.sections?.length) setSecId(secRes.sections[0].id);
      if (!roomId && rRes.classrooms?.length) setRoomId(rRes.classrooms[0].id);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handlePublishExam(e) {
    e.preventDefault();
    setMsg(null);
    try {
      await apiRequest('/exams/', {
        method: 'POST',
        body: JSON.stringify({ section_id: secId, classroom_id: roomId, exam_type: examType, exam_date: examDate, time_slot: timeSlot }),
      });
      setMsg({ type: 'success', text: 'Examination schedule published to all students and faculty!' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleSaveGrade(g) {
    const cur = edits[g.id] || {};
    const continuous_score = cur.continuous_score !== undefined ? cur.continuous_score : g.continuous_score;
    const final_exam_score = cur.final_exam_score !== undefined ? cur.final_exam_score : g.final_exam_score;
    try {
      const res = await apiRequest('/grades/', {
        method: 'POST',
        body: JSON.stringify({
          grade_id: g.id,
          continuous_score,
          final_exam_score,
          submit_for_lock: true,
        }),
      });
      setMsg({ type: 'success', text: `Saved ${g.student_name}: Total ${res.total_score} (${res.letter_grade}) — Submitted for Controller Lock.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleControllerLock(targetSectionId) {
    try {
      const res = await apiRequest('/grades/lock/', {
        method: 'POST',
        body: JSON.stringify({ section_id: targetSectionId }),
      });
      setMsg({ type: 'success', text: `Two-Tier Controller Lock applied permanently to ${res.count} grade records!` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const distinctGradeSections = Array.from(new Map(grades.map((g) => [g.section_id, g])).values());

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Exam Schedules &amp; Two-Tier Grade Processing</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Examination timetable publishing and dual-verified immutable academic grade ledger
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {(user.role === 'EXAM_OFFICE' || user.role === 'ADMIN') && (
        <div className="panel">
          <div className="panel-title">
            <span>Publish Official Examination Schedule</span>
            <Calendar size={18} />
          </div>
          <form onSubmit={handlePublishExam} className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Course Section</label>
              <select value={secId} onChange={(e) => setSecId(e.target.value)}>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>{s.course_code} (Sec {s.section_number})</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Exam Type</label>
              <select value={examType} onChange={(e) => setExamType(e.target.value)}>
                <option value="MIDTERM">Midterm Exam</option>
                <option value="FINAL">Final Exam</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Room</label>
              <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.room_number}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Date</label>
              <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} required />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Time Slot</label>
              <input value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-primary">Publish Exam</button>
          </form>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <span>Published Examination Schedules</span>
          <Calendar size={18} />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Course</th>
                <th>Title</th>
                <th>Exam Type</th>
                <th>Date</th>
                <th>Time Slot</th>
                <th>Hall / Room</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((ex) => (
                <tr key={ex.id}>
                  <td><strong>{ex.course_code} (Sec {String(ex.section_number).padStart(2, '0')})</strong></td>
                  <td>{ex.course_title}</td>
                  <td><span className="badge badge-info">{ex.exam_type}</span></td>
                  <td>{ex.exam_date}</td>
                  <td>{ex.time_slot}</td>
                  <td><strong>{ex.room}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {user.role === 'STUDENT' && admitClearance && (
        <div className="panel">
          <div className="panel-title">
            <span>Digital Exam Admit Card &amp; Clearance Verification</span>
            <span className={`badge ${admitClearance.financial_cleared ? 'badge-success' : 'badge-danger'}`}>
              {admitClearance.financial_cleared
                ? 'Finance Cleared'
                : `Fee Hold: BDT ${admitClearance.balance_due.toLocaleString()}`}
            </span>
          </div>
          {admitClearance.courses.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>No enrolled courses for exam eligibility check.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Attendance Standing</th>
                    <th>Financial Clearance</th>
                    <th>Admit Status</th>
                  </tr>
                </thead>
                <tbody>
                  {admitClearance.courses.map((c) => (
                    <tr key={c.course_code}>
                      <td><strong>{c.course_code}</strong> &mdash; {c.course_title}</td>
                      <td>{c.attendance_pct}% ({c.attendance_cleared ? 'Eligible' : 'Below 75%'})</td>
                      <td>{c.financial_cleared ? 'Cleared' : 'Pending Due'}</td>
                      <td>
                        <span className={`badge ${c.admit_eligible ? 'badge-success' : 'badge-danger'}`}>
                          {c.admit_eligible ? 'ADMIT CLEARED' : 'ON HOLD'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(user.role === 'EXAM_OFFICE' || user.role === 'ADMIN') && (
        <div className="panel">
          <div className="panel-title">
            <span>Student Exam Admit Card Clearance Matrix (Attendance + Finance Synced)</span>
            <Award size={18} />
          </div>
          {clearanceMatrix.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>No student course enrollments recorded yet.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Student ID</th>
                    <th>Student Name</th>
                    <th>Course</th>
                    <th>Attendance %</th>
                    <th>Finance Clearance</th>
                    <th>Exam Eligibility</th>
                  </tr>
                </thead>
                <tbody>
                  {clearanceMatrix.map((c, idx) => (
                    <tr key={`${c.student_code}-${c.course_code}-${idx}`}>
                      <td><strong>{c.student_code}</strong></td>
                      <td>{c.student_name}</td>
                      <td><strong>{c.course_code}</strong></td>
                      <td>{c.attendance_pct}% ({c.attendance_cleared ? 'OK' : '< 75%'})</td>
                      <td>{c.financial_cleared ? 'Cleared' : `Due BDT ${c.balance_due.toLocaleString()}`}</td>
                      <td>
                        <span className={`badge ${c.admit_eligible ? 'badge-success' : 'badge-danger'}`}>
                          {c.admit_eligible ? 'ADMIT CLEARED' : 'ON HOLD'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <span>
            {user.role === 'STUDENT'
              ? `Academic Grade Sheet (Provisional GPA: ${(gpaSummary?.provisional_gpa ?? 0).toFixed(2)} | Official Locked CGPA: ${(gpaSummary?.official_cgpa ?? user.current_cgpa).toFixed(2)})`
              : 'Grade Submission & Two-Tier Verification Ledger'}
          </span>
          <Award size={18} />
        </div>

        {(user.role === 'EXAM_OFFICE' || user.role === 'ADMIN') && distinctGradeSections.length > 0 && (
          <div style={{ marginBottom: '1rem', display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            {distinctGradeSections.map((sec) => (
              <button
                key={sec.section_id}
                className="btn btn-gold btn-sm"
                onClick={() => handleControllerLock(sec.section_id)}
              >
                <Lock size={14} /> Apply Two-Tier Controller Lock: {sec.course_code}
              </button>
            ))}
          </div>
        )}

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Course</th>
                <th>Student ID</th>
                <th>Student Name</th>
                <th>Continuous (60%)</th>
                <th>Final Exam (40%)</th>
                <th>Total</th>
                <th>Grade (GPA)</th>
                <th>Lock Status</th>
                {(user.role === 'FACULTY' || user.role === 'ADMIN') && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {grades.map((g) => {
                const locked = g.lock_status === 'CONTROLLER_LOCKED';
                const edit = edits[g.id] || {};
                return (
                  <tr key={g.id}>
                    <td><strong>{g.course_code}</strong></td>
                    <td>{g.student_id}</td>
                    <td>{g.student_name}</td>
                    <td>
                      {(user.role === 'FACULTY' || user.role === 'ADMIN') && !locked ? (
                        <input
                          type="number"
                          min="0"
                          max="60"
                          step="0.5"
                          style={{ width: '75px', padding: '0.3rem' }}
                          value={edit.continuous_score !== undefined ? edit.continuous_score : g.continuous_score}
                          onChange={(e) => setEdits({ ...edits, [g.id]: { ...edit, continuous_score: e.target.value } })}
                        />
                      ) : (
                        g.continuous_score
                      )}
                    </td>
                    <td>
                      {(user.role === 'FACULTY' || user.role === 'ADMIN') && !locked ? (
                        <input
                          type="number"
                          min="0"
                          max="40"
                          step="0.5"
                          style={{ width: '75px', padding: '0.3rem' }}
                          value={edit.final_exam_score !== undefined ? edit.final_exam_score : g.final_exam_score}
                          onChange={(e) => setEdits({ ...edits, [g.id]: { ...edit, final_exam_score: e.target.value } })}
                        />
                      ) : (
                        g.final_exam_score
                      )}
                    </td>
                    <td><strong>{g.total_score}</strong></td>
                    <td><span className="badge badge-info">{g.letter_grade} ({g.grade_points.toFixed(2)})</span></td>
                    <td>
                      <span className={`badge ${locked ? 'badge-success' : g.total_score > 0 ? 'badge-gold' : 'badge-warn'}`}>
                        {locked ? <><Lock size={12} /> CONTROLLER LOCKED</> : g.total_score > 0 ? `${g.lock_status} (Provisional)` : g.lock_status}
                      </span>
                    </td>
                    {(user.role === 'FACULTY' || user.role === 'ADMIN') && (
                      <td>
                        {locked ? (
                          <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>Immutable</span>
                        ) : (
                          <button className="btn btn-primary btn-sm" onClick={() => handleSaveGrade(g)}>
                            <Save size={14} /> Save Marks
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
