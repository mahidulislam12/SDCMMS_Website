import React, { useEffect, useState } from 'react';
import { Users, BookOpenCheck } from 'lucide-react';
import { apiRequest } from '../api';

export default function StudentsRosterTab({ user }) {
  const [users, setUsers] = useState([]);
  const [sections, setSections] = useState([]);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [msg, setMsg] = useState(null);

  const canEnroll = user.role === 'ADMIN' || user.role === 'FACULTY';

  async function loadAll() {
    try {
      const [uRes, sRes] = await Promise.all([apiRequest('/users/'), apiRequest('/sections/?all=1')]);
      const allUsers = uRes.users || [];
      const allSecs = sRes.sections || [];
      setUsers(allUsers);
      setSections(allSecs);

      const firstStu = allUsers.find((u) => u.role === 'STUDENT');
      if (firstStu && !selectedStudent) setSelectedStudent(firstStu.id);

      const defaultSec =
        user.role === 'FACULTY'
          ? allSecs.find((s) => s.taught_by_me) || allSecs[0]
          : allSecs[0];
      if (defaultSec && !selectedSection) setSelectedSection(defaultSec.id);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleEnroll(e) {
    e.preventDefault();
    setMsg(null);
    try {
      if (user.role === 'ADMIN') {
        const res = await apiRequest('/enrollments/', {
          method: 'POST',
          body: JSON.stringify({ student_id: selectedStudent, section_id: selectedSection }),
        });
        setMsg({
          type: 'success',
          text: res.created ? 'Student enrolled into course section cleanly!' : 'Student was already enrolled in that section.',
        });
      } else {
        const res = await apiRequest(`/courses/${selectedSection}/enroll/`, {
          method: 'POST',
          body: JSON.stringify({ student_id: selectedStudent }),
        });
        setMsg({ type: 'success', text: res.message || 'Student enrolled into your section!' });
      }
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const students = users.filter((u) => u.role === 'STUDENT');
  const facultyUsers = users.filter((u) => u.role === 'FACULTY');
  const enrollableSections = user.role === 'FACULTY' ? sections.filter((s) => s.taught_by_me) : sections;
  const visibleUsers = roleFilter === 'ALL' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Academic Directory, Faculty Class Routine &amp; Course Rosters</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Live faculty-wise class schedule (who teaches which class, when, and where) and enrolled student rosters
          </p>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      <div className="panel">
        <div className="panel-title"><span>Faculty Teaching Schedule &mdash; Which Faculty Takes Which Class</span></div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Faculty Instructor</th>
                <th>Department</th>
                <th>Assigned Classes, Schedule Time &amp; Room</th>
                <th>Enrolled Students</th>
              </tr>
            </thead>
            <tbody>
              {facultyUsers.map((f) => {
                const taught = sections.filter((s) => s.faculty_id === f.id);
                const stuTotal = taught.reduce((sum, s) => sum + s.enrolled_count, 0);
                return (
                  <tr key={f.id}>
                    <td>
                      <div>
                        <strong>{f.full_name}</strong>{' '}
                        {f.id === user.id && <span className="badge badge-gold">You</span>}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{f.institutional_id} &bull; {f.official_email}</div>
                    </td>
                    <td><span className="badge badge-info">{f.department}</span></td>
                    <td>
                      {taught.length === 0 ? (
                        <span className="badge badge-warn">No classes assigned yet</span>
                      ) : (
                        taught.map((s) => (
                          <div key={s.id} style={{ fontSize: '0.82rem', marginBottom: '0.3rem' }}>
                            <strong>{s.course_code} (Sec {String(s.section_number).padStart(2, '0')})</strong> &mdash; {s.course_title}
                            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                              Slot: <strong>{s.schedule_slot}</strong> &bull; Room: <strong>{s.room}</strong>{s.building ? ` (${s.building})` : ''}
                            </div>
                          </div>
                        ))
                      )}
                    </td>
                    <td><strong>{stuTotal}</strong></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {canEnroll && (user.role === 'ADMIN' || enrollableSections.length > 0) && (
        <div className="panel">
          <div className="panel-title">
            <span>{user.role === 'FACULTY' ? 'Add Student into My Course Section' : 'Enroll Student into Course Section'}</span>
            <BookOpenCheck size={18} />
          </div>
          <form onSubmit={handleEnroll} className="form-grid" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Student</label>
              <select value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)}>
                {students.length === 0 ? (
                  <option value="">No registered student accounts yet</option>
                ) : (
                  students.map((s) => (
                    <option key={s.id} value={s.id}>{s.institutional_id} &mdash; {s.full_name}</option>
                  ))
                )}
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Course Section</label>
              <select value={selectedSection} onChange={(e) => setSelectedSection(e.target.value)}>
                {enrollableSections.map((s) => (
                  <option key={s.id} value={s.id}>{s.course_code} (Sec {s.section_number}) &mdash; {s.course_title}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={!students.length || !enrollableSections.length}>
              Assign Enrollment
            </button>
          </form>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <span>Registered Campus Directory &amp; Course Assignments</span>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {[
              { id: 'ALL', label: `All (${users.length})` },
              { id: 'STUDENT', label: `Students (${students.length})` },
              { id: 'FACULTY', label: `Faculty (${users.filter((u) => u.role === 'FACULTY').length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn btn-sm ${roleFilter === f.id ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setRoleFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name &amp; Email</th>
                <th>Role &amp; Dept</th>
                <th>Enrolled Courses / Taught Sections</th>
                <th>CGPA / Designation</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.institutional_id}</strong></td>
                  <td>
                    <div><strong>{u.full_name}</strong></div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{u.official_email}</div>
                  </td>
                  <td>
                    <span className="badge badge-info">{u.role}</span>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.15rem' }}>{u.department}</div>
                  </td>
                  <td style={{ fontSize: '0.8rem', maxWidth: '280px' }}>
                    {u.role === 'STUDENT' ? (
                      u.enrolled_courses?.length ? (
                        u.enrolled_courses.map((c) => (
                          <div key={c.section_id} style={{ marginBottom: '0.2rem' }}>
                            <strong>{c.course_code} (Sec {String(c.section_number).padStart(2, '0')})</strong> &rarr; {c.faculty_name}
                          </div>
                        ))
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>Not enrolled in any course yet</span>
                      )
                    ) : u.role === 'FACULTY' ? (
                      u.taught_courses?.length ? (
                        u.taught_courses.map((c) => (
                          <div key={c.id} style={{ marginBottom: '0.2rem' }}>
                            <strong>{c.course_code} (Sec {String(c.section_number).padStart(2, '0')})</strong> &bull; {c.enrolled_count} student(s)
                          </div>
                        ))
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>No sections assigned yet</span>
                      )
                    ) : (
                      <span style={{ color: 'var(--muted)' }}>{u.office_room || 'Campus Office'}</span>
                    )}
                  </td>
                  <td>{u.role === 'STUDENT' ? `CGPA ${u.current_cgpa.toFixed(2)}` : (u.designation || 'Staff')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-title"><span>All Course Sections &amp; Enrolled Students</span><Users size={18} /></div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Course &amp; Title</th>
                <th>Assigned Faculty</th>
                <th>Room &amp; Slot</th>
                <th>Enrolled Students (Under Course &amp; Faculty)</th>
                <th>Seats</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.course_code} (Sec {String(s.section_number).padStart(2, '0')})</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{s.course_title}</div>
                  </td>
                  <td>
                    <div>
                      <strong>{s.faculty_name}</strong>{' '}
                      {s.taught_by_me && <span className="badge badge-gold">My Section</span>}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{s.faculty_code} &bull; {s.faculty_email}</div>
                  </td>
                  <td>{s.room} &bull; {s.schedule_slot}</td>
                  <td>
                    {s.enrolled_students?.length ? (
                      s.enrolled_students.map((st) => (
                        <div key={st.id} style={{ fontSize: '0.8rem', marginBottom: '0.2rem' }}>
                          <strong>{st.institutional_id}</strong> &mdash; {st.full_name}
                        </div>
                      ))
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>No students enrolled yet</span>
                    )}
                  </td>
                  <td><span className="badge badge-success">{s.enrolled_count} / {s.capacity}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
