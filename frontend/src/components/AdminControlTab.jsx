import React, { useEffect, useState } from 'react';
import {
  ShieldCheck, Users, Building2, BookOpen, Lock, Unlock,
  RefreshCw, UserPlus, Power, Trash2, KeyRound, PlusCircle, CalendarClock, Save, X,
} from 'lucide-react';
import { apiRequest } from '../api';

const ROLE_OPTIONS = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'FACULTY', label: 'Faculty / Instructor' },
  { value: 'EXAM_OFFICE', label: 'Examination Control Office' },
  { value: 'FINANCE_OFFICER', label: 'Finance & Accounts Office' },
  { value: 'FACILITY_STAFF', label: 'Facility & Library Staff' },
  { value: 'ADMIN', label: 'University Central Admin' },
];

export default function AdminControlTab({ user }) {
  const [subTab, setSubTab] = useState('assignments');
  const [governance, setGovernance] = useState(null);
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [sections, setSections] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [grades, setGrades] = useState([]);
  const [resetQueue, setResetQueue] = useState([]);
  const [issuedCodeInfo, setIssuedCodeInfo] = useState(null);
  const [msg, setMsg] = useState(null);

  // User filter & create
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [newUser, setNewUser] = useState({
    full_name: '', official_email: '', institutional_id: '', role: 'STUDENT',
    department: 'CSE', program: '', designation: '', office_room: '', password: '',
  });

  // Department & Classroom & Section creation
  const [newDept, setNewDept] = useState({
    code: '', name: '', faculty_school: 'School of Engineering, Technology & Sciences',
    head_title: '', annual_budget: 2500000, tuition_per_credit: 6500, building_wing: 'Academic Block',
  });
  const [newRoom, setNewRoom] = useState({
    room_number: '', building: 'Academic Block DMK', floor: '4th Floor',
    seat_capacity: 45, is_lab_facility: false, qr_code_tag: '',
  });
  const [newSec, setNewSec] = useState({
    course_code: '', course_title: '', department: 'CSE', credits: 3.0,
    section_number: 1, semester: 'Current Term', capacity: 45,
    schedule_slot: 'MW 09:40 - 11:10', faculty_id: '', classroom_id: '',
  });

  // Per-section inline assignment drafts
  const [secDrafts, setSecDrafts] = useState({});
  const [rowStudentPick, setRowStudentPick] = useState({});
  const [unlockReasons, setUnlockReasons] = useState({});

  async function loadAll() {
    try {
      const [ovRes, uRes, dRes, sRes, rRes, gRes, rstRes] = await Promise.all([
        apiRequest('/admin/overview/'),
        apiRequest('/admin/users/'),
        apiRequest('/admin/departments/'),
        apiRequest('/sections/'),
        apiRequest('/classrooms/'),
        apiRequest('/grades/'),
        apiRequest('/admin/password-resets/'),
      ]);
      const allUsers = uRes.users || [];
      const allSecs = sRes.sections || [];
      const allRooms = rRes.classrooms || [];

      setGovernance(ovRes.governance);
      setUsers(allUsers);
      setDepartments(dRes.departments || []);
      setSections(allSecs);
      setClassrooms(allRooms);
      setGrades(gRes.grades || []);
      setResetQueue(rstRes.resets || []);

      const drafts = {};
      allSecs.forEach((s) => {
        drafts[s.id] = {
          faculty_id: s.faculty_id,
          classroom_id: s.classroom_id || '',
          schedule_slot: s.schedule_slot,
        };
      });
      setSecDrafts(drafts);

      const faculties = allUsers.filter((u) => u.role === 'FACULTY' || u.role === 'ADMIN');
      const students = allUsers.filter((u) => u.role === 'STUDENT');
      if (faculties.length && !newSec.faculty_id) {
        setNewSec((prev) => ({ ...prev, faculty_id: faculties[0].id }));
      }
      if (allRooms.length && !newSec.classroom_id) {
        setNewSec((prev) => ({ ...prev, classroom_id: allRooms[0].id }));
      }
      if (students.length) {
        const nextPick = { ...rowStudentPick };
        allSecs.forEach((s) => {
          if (!nextPick[s.id]) nextPick[s.id] = students[0].id;
        });
        setRowStudentPick(nextPick);
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/admin/users/', { method: 'POST', body: JSON.stringify(newUser) });
      setMsg({ type: 'success', text: `Provisioned ${res.user.full_name} (${res.user.institutional_id}) as ${res.user.role}.` });
      setNewUser({
        full_name: '', official_email: '', institutional_id: '', role: 'STUDENT',
        department: 'CSE', program: '', designation: '', office_room: '', password: '',
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleToggleActive(u) {
    setMsg(null);
    try {
      await apiRequest(`/admin/users/${u.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      setMsg({ type: 'success', text: `${u.full_name} status changed to ${!u.is_active ? 'Active' : 'Suspended'}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleChangeRole(u, nextRole) {
    setMsg(null);
    try {
      await apiRequest(`/admin/users/${u.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      setMsg({ type: 'success', text: `Updated ${u.institutional_id} role to ${nextRole}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleResetPassword(u) {
    const pw = window.prompt(`Enter new password for ${u.full_name} (${u.official_email}):`);
    if (!pw) return;
    try {
      await apiRequest(`/admin/users/${u.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({ new_password: pw }),
      });
      setMsg({ type: 'success', text: `Password reset cleanly for ${u.official_email}.` });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleDeleteUser(u) {
    if (!window.confirm(`Permanently remove account ${u.institutional_id} (${u.full_name})?`)) return;
    try {
      await apiRequest(`/admin/users/${u.id}/`, { method: 'DELETE' });
      setMsg({ type: 'success', text: `Deleted account ${u.institutional_id}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleResetQueueAction(reqId, decision) {
    setMsg(null);
    setIssuedCodeInfo(null);
    try {
      const res = await apiRequest(`/admin/password-resets/${reqId}/`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (res.reset_code) {
        setIssuedCodeInfo({ code: res.reset_code, request_code: res.request_code, expires_at: res.expires_at });
        setMsg({ type: 'success', text: `Issued 6-digit one-time Reset Code for ${res.request_code}: ${res.reset_code} (valid 30 mins).` });
      } else {
        setMsg({ type: 'success', text: `Password reset request updated to ${res.status}.` });
      }
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleCreateDept(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/admin/departments/', { method: 'POST', body: JSON.stringify(newDept) });
      setMsg({ type: 'success', text: `Department ${res.code} created.` });
      setNewDept({
        code: '', name: '', faculty_school: 'School of Engineering, Technology & Sciences',
        head_title: '', annual_budget: 2500000, tuition_per_credit: 6500, building_wing: 'Academic Block',
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleCreateRoom(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/admin/classrooms/', { method: 'POST', body: JSON.stringify(newRoom) });
      setMsg({ type: 'success', text: `Classroom / Lab ${res.room_number} registered.` });
      setNewRoom({
        room_number: '', building: 'Academic Block DMK', floor: '4th Floor',
        seat_capacity: 45, is_lab_facility: false, qr_code_tag: '',
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleCreateSection(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiRequest('/admin/sections/', { method: 'POST', body: JSON.stringify(newSec) });
      setMsg({ type: 'success', text: `Course section ${res.course_code} created & assigned to Instructor!` });
      setNewSec((prev) => ({ ...prev, course_code: '', course_title: '' }));
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleSaveSectionAssignment(sectionId) {
    setMsg(null);
    const draft = secDrafts[sectionId];
    if (!draft) return;
    try {
      const r = await apiRequest(`/admin/sections/${sectionId}/`, {
        method: 'PATCH',
        body: JSON.stringify(draft),
      });
      setMsg({ type: 'success', text: `Saved Course Assignment! Faculty: ${r.faculty_name}` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleAssignStudentToSection(sectionId, stuId) {
    setMsg(null);
    if (!stuId) return;
    try {
      const r = await apiRequest('/enrollments/', {
        method: 'POST',
        body: JSON.stringify({ student_id: stuId, section_id: sectionId }),
      });
      setMsg({
        type: 'success',
        text: r.created ? 'Student assigned to Course & Faculty cleanly! Tuition, Attendance & Gradebook synced.' : 'Student is already assigned to this section.',
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleDropStudentFromSection(sectionId, stuId) {
    setMsg(null);
    try {
      await apiRequest('/admin/unenroll/', {
        method: 'POST',
        body: JSON.stringify({ student_id: stuId, section_id: sectionId }),
      });
      setMsg({ type: 'success', text: 'Student removed from course section cleanly.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleLockGrades(sectionId) {
    try {
      const r = await apiRequest('/grades/lock/', { method: 'POST', body: JSON.stringify({ section_id: sectionId }) });
      setMsg({ type: 'success', text: `Locked ${r.count} grade record(s) and updated student CGPAs.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleUnlockGrades(sectionId) {
    const reason = (unlockReasons[sectionId] || '').trim();
    if (!reason) {
      setMsg({ type: 'error', text: 'Enter an official audit reason before unlocking controller-locked grades.' });
      return;
    }
    try {
      const r = await apiRequest('/grades/unlock/', { method: 'POST', body: JSON.stringify({ section_id: sectionId, reason }) });
      setMsg({ type: 'success', text: `Emergency override applied: unlocked ${r.count} grade record(s) and recalculated CGPA.` });
      setUnlockReasons({ ...unlockReasons, [sectionId]: '' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleRecalcCgpa() {
    try {
      const r = await apiRequest('/admin/recalculate-cgpa/', { method: 'POST', body: '{}' });
      setMsg({ type: 'success', text: `Synchronized credit-weighted CGPA across ${r.updated_students} student record(s).` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const filteredUsers = users.filter((u) => {
    const roleMatch = roleFilter === 'ALL' || u.role === roleFilter;
    const q = searchQ.trim().toLowerCase();
    const textMatch = !q || u.full_name.toLowerCase().includes(q) || u.official_email.toLowerCase().includes(q) || u.institutional_id.toLowerCase().includes(q);
    return roleMatch && textMatch;
  });

  const students = users.filter((u) => u.role === 'STUDENT');
  const facultyOnly = users.filter((u) => u.role === 'FACULTY');
  const instructors = users.filter((u) => u.role === 'FACULTY' || u.role === 'ADMIN');

  const sectionGradeSummary = sections.map((sec) => {
    const secGrades = grades.filter((g) => g.section_id === sec.id);
    return {
      ...sec,
      totalRecords: secGrades.length,
      lockedCount: secGrades.filter((g) => g.lock_status === 'CONTROLLER_LOCKED').length,
      endorsedCount: secGrades.filter((g) => g.lock_status === 'CHAIR_ENDORSED').length,
    };
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Central University Administration &amp; Governance Hub</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Total institutional authority: assign Faculty &amp; Students to classes, view Master Class Schedule, govern Users, Departments, Exams &amp; Finance
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {[
            { id: 'assignments', label: `Faculty & Student Assignment (${sections.length})` },
            { id: 'overview', label: 'Governance Overview' },
            { id: 'users', label: `Users & Recovery (${users.length}${governance?.pending_password_resets ? ` • ${governance.pending_password_resets} Reset` : ''})` },
            { id: 'academics', label: `Departments & Rooms (${departments.length})` },
            { id: 'exams', label: 'Exam & CGPA Control' },
          ].map((t) => (
            <button
              key={t.id}
              className={`btn btn-sm ${subTab === t.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setSubTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {subTab === 'assignments' && (
        <>
          <div className="panel" style={{ borderLeft: '4px solid var(--navy)', background: 'var(--navy-soft)' }}>
            <div style={{ fontSize: '0.88rem', lineHeight: 1.55 }}>
              <strong style={{ color: 'var(--navy)' }}>How Course, Faculty &amp; Student Assignments Work:</strong>
              <ul style={{ margin: '0.35rem 0 0 1.2rem' }}>
                <li><strong>Central Administration (This Screen):</strong> Assigns or reassigns which <strong>Faculty Instructor</strong>, <strong>Room</strong>, and <strong>Class Time Slot</strong> runs each course, and directly assigns or drops <strong>Students</strong>.</li>
                <li><strong>Faculty:</strong> Can also launch new sections and add/remove students on their own taught sections inside <strong>Courses &amp; Materials</strong> or <strong>Academic Directory</strong>.</li>
                <li><strong>Students:</strong> Can browse all scheduled classes &amp; self-enroll in <strong>Courses &amp; Materials</strong>.</li>
              </ul>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Master Class Routine &mdash; Which Faculty Takes Which Class</span>
              <CalendarClock size={18} />
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Faculty Instructor</th>
                    <th>Department</th>
                    <th>Assigned Classes, Schedule Times &amp; Rooms</th>
                    <th>Total Students</th>
                  </tr>
                </thead>
                <tbody>
                  {facultyOnly.map((f) => {
                    const fSecs = sections.filter((s) => s.faculty_id === f.id);
                    const totalEnr = fSecs.reduce((acc, s) => acc + s.enrolled_count, 0);
                    return (
                      <tr key={f.id}>
                        <td>
                          <div><strong>{f.full_name}</strong></div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{f.institutional_id} &bull; {f.official_email}</div>
                        </td>
                        <td><span className="badge badge-info">{f.department}</span></td>
                        <td>
                          {fSecs.length === 0 ? (
                            <span className="badge badge-danger">No Classes Assigned Yet</span>
                          ) : (
                            fSecs.map((s) => (
                              <div key={s.id} style={{ marginBottom: '0.35rem', fontSize: '0.83rem' }}>
                                <strong>{s.course_code} (Sec {String(s.section_number).padStart(2, '0')})</strong> &mdash; {s.course_title}
                                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                                  Time: <strong>{s.schedule_slot}</strong> &bull; Room: <strong>{s.room}</strong> &bull; {s.enrolled_count} student(s)
                                </div>
                              </div>
                            ))
                          )}
                        </td>
                        <td><strong>{totalEnr}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Assign Faculty, Class Time, Room &amp; Students Per Course Section</span>
              <BookOpen size={18} />
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Assign Faculty Instructor</th>
                    <th>Room &amp; Class Time Slot</th>
                    <th>Save Course Setup</th>
                    <th>Assigned Students &amp; Quick Enroll</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((s) => {
                    const draft = secDrafts[s.id] || {
                      faculty_id: s.faculty_id,
                      classroom_id: s.classroom_id || '',
                      schedule_slot: s.schedule_slot,
                    };
                    return (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.course_code} (Sec {String(s.section_number).padStart(2, '0')})</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{s.course_title}</div>
                          <span className="badge badge-info" style={{ marginTop: '0.2rem' }}>{s.credits} Cr &bull; {s.enrolled_count}/{s.capacity}</span>
                        </td>
                        <td>
                          <select
                            value={draft.faculty_id}
                            onChange={(e) => setSecDrafts({ ...secDrafts, [s.id]: { ...draft, faculty_id: e.target.value } })}
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid var(--border)', width: '100%', minWidth: '170px' }}
                          >
                            {instructors.map((f) => (
                              <option key={f.id} value={f.id}>{f.institutional_id} &mdash; {f.full_name}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <select
                              value={draft.classroom_id}
                              onChange={(e) => setSecDrafts({ ...secDrafts, [s.id]: { ...draft, classroom_id: e.target.value } })}
                              style={{ padding: '0.32rem 0.5rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                            >
                              {classrooms.map((r) => (
                                <option key={r.id} value={r.id}>{r.room_number} ({r.seat_capacity} seats)</option>
                              ))}
                            </select>
                            <input
                              value={draft.schedule_slot}
                              onChange={(e) => setSecDrafts({ ...secDrafts, [s.id]: { ...draft, schedule_slot: e.target.value } })}
                              placeholder="e.g. ST 09:40 - 11:10"
                              style={{ padding: '0.32rem 0.5rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.8rem' }}
                            />
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveSectionAssignment(s.id)}
                          >
                            <Save size={13} /> Save
                          </button>
                        </td>
                        <td style={{ minWidth: '250px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.45rem' }}>
                            {s.enrolled_students?.length ? (
                              s.enrolled_students.map((st) => (
                                <span
                                  key={st.id}
                                  className="badge badge-success"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                >
                                  {st.institutional_id} {st.full_name}
                                  <button
                                    type="button"
                                    onClick={() => handleDropStudentFromSection(s.id, st.id)}
                                    title={`Remove ${st.full_name}`}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, display: 'inline-flex' }}
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>No students assigned yet</span>
                            )}
                          </div>
                          {students.length > 0 && (
                            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                              <select
                                value={rowStudentPick[s.id] || students[0].id}
                                onChange={(e) => setRowStudentPick({ ...rowStudentPick, [s.id]: e.target.value })}
                                style={{ padding: '0.28rem 0.4rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.78rem', flex: 1 }}
                              >
                                {students.map((st) => (
                                  <option key={st.id} value={st.id}>{st.institutional_id} &mdash; {st.full_name}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn btn-gold btn-sm"
                                onClick={() => handleAssignStudentToSection(s.id, rowStudentPick[s.id] || students[0].id)}
                              >
                                + Assign
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title"><span>Create New Course Section &amp; Assign Faculty / Time / Classroom</span><PlusCircle size={18} /></div>
            <form onSubmit={handleCreateSection}>
              <div className="form-grid">
                <div className="field">
                  <label>Course Code</label>
                  <input value={newSec.course_code} onChange={(e) => setNewSec({ ...newSec, course_code: e.target.value })} placeholder="e.g. CSE411" required />
                </div>
                <div className="field">
                  <label>Course Title</label>
                  <input value={newSec.course_title} onChange={(e) => setNewSec({ ...newSec, course_title: e.target.value })} placeholder="Software Engineering" required />
                </div>
                <div className="field">
                  <label>Department</label>
                  <input value={newSec.department} onChange={(e) => setNewSec({ ...newSec, department: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Credits</label>
                  <input type="number" step="0.5" value={newSec.credits} onChange={(e) => setNewSec({ ...newSec, credits: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Section #</label>
                  <input type="number" value={newSec.section_number} onChange={(e) => setNewSec({ ...newSec, section_number: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Class Time Slot</label>
                  <input value={newSec.schedule_slot} onChange={(e) => setNewSec({ ...newSec, schedule_slot: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Assigned Faculty</label>
                  <select value={newSec.faculty_id} onChange={(e) => setNewSec({ ...newSec, faculty_id: e.target.value })}>
                    {instructors.map((f) => <option key={f.id} value={f.id}>{f.institutional_id} &mdash; {f.full_name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Assigned Classroom</label>
                  <select value={newSec.classroom_id} onChange={(e) => setNewSec({ ...newSec, classroom_id: e.target.value })}>
                    {classrooms.map((r) => <option key={r.id} value={r.id}>{r.room_number} ({r.seat_capacity} seats)</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm">Create &amp; Assign Course Section</button>
            </form>
          </div>
        </>
      )}

      {subTab === 'overview' && governance && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div>
                <div className="kpi-label">Registered Accounts</div>
                <div className="kpi-value">{governance.active_users} / {governance.total_users}</div>
              </div>
              <div className="kpi-icon"><Users size={22} /></div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">Academic Departments &amp; Courses</div>
                <div className="kpi-value">{governance.departments_count} Depts &bull; {governance.sections_count} Secs</div>
              </div>
              <div className="kpi-icon"><BookOpen size={22} /></div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">Fee Collected / Receivable</div>
                <div className="kpi-value" style={{ fontSize: '1.2rem' }}>
                  BDT {governance.total_collected.toLocaleString()}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  Due: BDT {governance.outstanding_receivables.toLocaleString()}
                </div>
              </div>
              <div className="kpi-icon"><ShieldCheck size={22} /></div>
            </div>
            <div className="kpi-card">
              <div>
                <div className="kpi-label">Pending Admin Approvals</div>
                <div className="kpi-value" style={{ color: (governance.pending_service_requests + governance.pending_expenses) > 0 ? 'var(--warn)' : 'var(--navy)' }}>
                  {governance.pending_service_requests + governance.pending_expenses}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                  {governance.pending_services || governance.pending_service_requests} Services &bull; {governance.pending_expenses} Vouchers
                </div>
              </div>
              <div className="kpi-icon"><Building2 size={22} /></div>
            </div>
          </div>

          <div className="grid-2">
            <div className="panel">
              <div className="panel-title"><span>Stakeholder Role Distribution</span><Users size={18} /></div>
              <table>
                <thead>
                  <tr><th>Institutional Role</th><th>Active Headcount</th></tr>
                </thead>
                <tbody>
                  {ROLE_OPTIONS.map((r) => (
                    <tr key={r.value}>
                      <td><strong>{r.label}</strong> <span className="badge badge-info">{r.value}</span></td>
                      <td><strong>{governance.role_counts?.[r.value] || 0}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel">
              <div className="panel-title"><span>Examination, Facilities &amp; Operations Status</span><ShieldCheck size={18} /></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
                  <span>Classrooms &amp; Smart Labs Registered</span>
                  <strong>{governance.classrooms_count}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
                  <span>Total Student Course Enrollments</span>
                  <strong>{governance.enrollments_count}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
                  <span>Published Examinations</span>
                  <strong>{governance.scheduled_exams_count}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border)' }}>
                  <span>Grade Ledger Status (Draft / Endorsed / Locked)</span>
                  <strong>
                    {governance.grade_locks.draft} / {governance.grade_locks.endorsed} / {governance.grade_locks.locked}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Open Maintenance Work Orders (Escalated)</span>
                  <strong>{governance.open_maintenance} ({governance.escalated_maintenance} escalated)</strong>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {subTab === 'users' && (
        <>
          <div className="panel">
            <div className="panel-title">
              <span>CITS Password Recovery Requests ({resetQueue.filter((r) => r.status === 'PENDING_ADMIN').length} Pending)</span>
              <KeyRound size={18} />
            </div>
            {issuedCodeInfo && (
              <div className="alert-box alert-success">
                <strong>Issued One-Time Reset Code ({issuedCodeInfo.request_code}):</strong>{' '}
                <span style={{ fontFamily: 'monospace', fontSize: '1.15rem', fontWeight: 800, letterSpacing: '0.15em' }}>
                  {issuedCodeInfo.code}
                </span>{' '}
                &mdash; Share this code with the account owner to complete reset on the Login screen (expires in 30 mins).
              </div>
            )}
            {resetQueue.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>No password recovery tickets submitted yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Ticket #</th>
                      <th>User &amp; Role</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resetQueue.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.request_code}</strong></td>
                        <td>
                          <div><strong>{r.institutional_id} &mdash; {r.full_name}</strong></div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{r.official_email} ({r.role})</div>
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>{r.reason_note}</td>
                        <td>
                          <span className={`badge ${r.status === 'COMPLETED' ? 'badge-success' : r.status === 'REJECTED' ? 'badge-danger' : 'badge-warn'}`}>
                            {r.status}
                          </span>
                        </td>
                        <td>
                          {['PENDING_ADMIN', 'APPROVED_CODE'].includes(r.status) && (
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <button className="btn btn-primary btn-sm" onClick={() => handleResetQueueAction(r.id, 'APPROVE')}>
                                {r.status === 'APPROVED_CODE' ? 'Reissue 6-Digit Code' : 'Approve & Issue Code'}
                              </button>
                              <button className="btn btn-danger btn-sm" onClick={() => handleResetQueueAction(r.id, 'REJECT')}>
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Provision New University Account (All Roles)</span>
              <UserPlus size={18} />
            </div>
            <form onSubmit={handleCreateUser}>
              <div className="form-grid">
                <div className="field">
                  <label>Full Name / Office Title</label>
                  <input value={newUser.full_name} onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })} placeholder="Enter name or title" required />
                </div>
                <div className="field">
                  <label>Official Email</label>
                  <input type="email" value={newUser.official_email} onChange={(e) => setNewUser({ ...newUser, official_email: e.target.value })} placeholder="name@iub.edu.bd" required />
                </div>
                <div className="field">
                  <label>Institutional ID</label>
                  <input value={newUser.institutional_id} onChange={(e) => setNewUser({ ...newUser, institutional_id: e.target.value })} placeholder="e.g. FAC-205 / 2410099" required />
                </div>
                <div className="field">
                  <label>Institutional Role</label>
                  <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                    {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Department</label>
                  <input value={newUser.department} onChange={(e) => setNewUser({ ...newUser, department: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Designation / Program</label>
                  <input value={newUser.designation} onChange={(e) => setNewUser({ ...newUser, designation: e.target.value })} placeholder="Lecturer / BSc in CSE" />
                </div>
                <div className="field">
                  <label>Office Room (Optional)</label>
                  <input value={newUser.office_room} onChange={(e) => setNewUser({ ...newUser, office_room: e.target.value })} placeholder="DMK-502" />
                </div>
                <div className="field">
                  <label>Initial Password</label>
                  <input type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} placeholder="Leave blank for default" />
                </div>
              </div>
              <button type="submit" className="btn btn-primary">
                <UserPlus size={16} /> Provision Account
              </button>
            </form>
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>University Directory &amp; Access Control</span>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search ID, name, email..."
                  style={{ padding: '0.4rem 0.65rem', border: '1px solid var(--border)', borderRadius: '6px' }}
                />
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  style={{ padding: '0.4rem 0.65rem', border: '1px solid var(--border)', borderRadius: '6px' }}
                >
                  <option value="ALL">All Roles</option>
                  {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name &amp; Email</th>
                    <th>Department</th>
                    <th>Role Control</th>
                    <th>Status</th>
                    <th>Governance Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.institutional_id}</strong></td>
                      <td>
                        <div><strong>{u.full_name}</strong></div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{u.official_email}</div>
                      </td>
                      <td>{u.department}</td>
                      <td>
                        <select
                          value={u.role}
                          onChange={(e) => handleChangeRole(u, e.target.value)}
                          disabled={u.id === user.id}
                          style={{ padding: '0.3rem 0.45rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                        >
                          {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.value}</option>)}
                        </select>
                      </td>
                      <td>
                        <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                          {u.is_active ? 'ACTIVE' : 'SUSPENDED'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => handleToggleActive(u)}
                            disabled={u.id === user.id}
                            title="Activate or Suspend User"
                          >
                            <Power size={13} /> {u.is_active ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => handleResetPassword(u)}
                            title="Reset Account Password"
                          >
                            <KeyRound size={13} /> Reset PW
                          </button>
                          {u.id !== user.id && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteUser(u)}
                              title="Remove User"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'academics' && (
        <>
          <div className="grid-2">
            <div className="panel">
              <div className="panel-title"><span>Create Academic / Administrative Department</span><PlusCircle size={18} /></div>
              <form onSubmit={handleCreateDept}>
                <div className="form-grid">
                  <div className="field">
                    <label>Dept Code</label>
                    <input value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} placeholder="e.g. ENV" required />
                  </div>
                  <div className="field">
                    <label>Department Name</label>
                    <input value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} placeholder="Environmental Science" required />
                  </div>
                  <div className="field">
                    <label>Annual Budget (BDT)</label>
                    <input type="number" value={newDept.annual_budget} onChange={(e) => setNewDept({ ...newDept, annual_budget: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label>Tuition / Credit (BDT)</label>
                    <input type="number" value={newDept.tuition_per_credit} onChange={(e) => setNewDept({ ...newDept, tuition_per_credit: e.target.value })} required />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary btn-sm">Add Department</button>
              </form>
            </div>

            <div className="panel">
              <div className="panel-title"><span>Register Classroom or Smart Lab</span><Building2 size={18} /></div>
              <form onSubmit={handleCreateRoom}>
                <div className="form-grid">
                  <div className="field">
                    <label>Room Number</label>
                    <input value={newRoom.room_number} onChange={(e) => setNewRoom({ ...newRoom, room_number: e.target.value })} placeholder="e.g. DMK-602" required />
                  </div>
                  <div className="field">
                    <label>Building</label>
                    <input value={newRoom.building} onChange={(e) => setNewRoom({ ...newRoom, building: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label>Seat Capacity</label>
                    <input type="number" value={newRoom.seat_capacity} onChange={(e) => setNewRoom({ ...newRoom, seat_capacity: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label>Facility Type</label>
                    <select value={newRoom.is_lab_facility ? 'LAB' : 'ROOM'} onChange={(e) => setNewRoom({ ...newRoom, is_lab_facility: e.target.value === 'LAB' })}>
                      <option value="ROOM">Lecture Classroom</option>
                      <option value="LAB">Computing / Engineering Lab</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary btn-sm">Register Room</button>
              </form>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title"><span>Registered Departments &amp; Annual Budgets</span></div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Department &amp; School</th>
                    <th>Credit Fee</th>
                    <th>Annual Budget</th>
                    <th>Utilized</th>
                    <th>Sections / Members</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.code}</strong></td>
                      <td>
                        <div><strong>{d.name}</strong></div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{d.faculty_school} &bull; {d.building_wing}</div>
                      </td>
                      <td>BDT {d.tuition_per_credit.toLocaleString()}</td>
                      <td>BDT {d.annual_budget.toLocaleString()}</td>
                      <td>BDT {d.utilized_budget.toLocaleString()}</td>
                      <td>{d.section_count} secs / {d.member_count} members</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'exams' && (
        <div className="panel">
          <div className="panel-title">
            <span>Central Examination Governance, Grade Lock Override &amp; CGPA Sync</span>
            <button className="btn btn-gold btn-sm" onClick={handleRecalcCgpa}>
              <RefreshCw size={14} /> Recalculate All Student CGPAs
            </button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Course Section</th>
                  <th>Instructor</th>
                  <th>Grades Progress</th>
                  <th>Emergency Admin Reason (for Unlock)</th>
                  <th>Governance Action</th>
                </tr>
              </thead>
              <tbody>
                {sectionGradeSummary.map((sec) => (
                  <tr key={sec.id}>
                    <td>
                      <strong>{sec.course_code} (Sec {String(sec.section_number).padStart(2, '0')})</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{sec.course_title}</div>
                    </td>
                    <td>{sec.faculty_name}</td>
                    <td>
                      <span className={`badge ${sec.totalRecords > 0 && sec.lockedCount === sec.totalRecords ? 'badge-success' : 'badge-warn'}`}>
                        {sec.lockedCount}/{sec.totalRecords} Controller Locked
                      </span>
                    </td>
                    <td>
                      <input
                        placeholder="Mandatory reason to unlock..."
                        value={unlockReasons[sec.id] || ''}
                        onChange={(e) => setUnlockReasons({ ...unlockReasons, [sec.id]: e.target.value })}
                        style={{ padding: '0.35rem 0.55rem', border: '1px solid var(--border)', borderRadius: '6px', width: '100%' }}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-gold btn-sm"
                          disabled={sec.totalRecords === 0}
                          onClick={() => handleLockGrades(sec.id)}
                        >
                          <Lock size={13} /> Lock All
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={sec.lockedCount === 0}
                          onClick={() => handleUnlockGrades(sec.id)}
                        >
                          <Unlock size={13} /> Admin Unlock
                        </button>
                      </div>
                    </td>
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
