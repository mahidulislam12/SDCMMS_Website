import React, { useEffect, useState } from 'react';
import {
  Users, CalendarCheck2, Building2, Wrench, BookOpen, Bell, AlertTriangle,
  CheckCircle2, Wallet, ShieldCheck, Upload, Award, Download, ExternalLink, Activity, Send,
} from 'lucide-react';
import { apiRequest } from '../api';

export default function DashboardTab({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);

  // Quick Faculty Notice / Task state
  const [quickSecId, setQuickSecId] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [quickIsTask, setQuickIsTask] = useState(true);
  const [quickDue, setQuickDue] = useState('');

  async function loadDashboard() {
    try {
      const res = await apiRequest('/dashboard/');
      setData(res);
      if (res.faculty_sections?.length && !quickSecId) {
        setQuickSecId(res.faculty_sections[0].id);
      }
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleQuickFacultySend(e) {
    e.preventDefault();
    setMsg(null);
    if (!quickSecId) return;
    try {
      const r = await apiRequest('/notices/', {
        method: 'POST',
        body: JSON.stringify({
          title: quickTitle,
          content: quickBody,
          section_id: quickSecId,
          target_audience: 'STUDENT',
          is_task: quickIsTask,
          due_date: quickIsTask && quickDue ? quickDue : null,
        }),
      });
      setMsg({
        type: 'success',
        text: `${quickIsTask ? 'Task' : 'Notice'} delivered immediately to students enrolled in ${r.notice?.course_code}!`,
      });
      setQuickTitle('');
      setQuickBody('');
      setQuickDue('');
      await loadDashboard();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  if (error) return <div className="alert-box alert-error">{error}</div>;
  if (!data) return <div className="panel">Loading real-time campus telemetry...</div>;

  const {
    kpis,
    student_courses,
    student_finance,
    student_grades = [],
    gpa_summary,
    recent_materials = [],
    faculty_sections = [],
    role_queues = {},
    admin_feed = [],
    recent_notices = [],
  } = data;

  const primaryActionMap = {
    ADMIN: { tab: 'admin_hub', label: 'Assign Faculty / Students & Admin Hub' },
    FINANCE_OFFICER: { tab: 'finance', label: 'Open Finance & Treasury' },
    EXAM_OFFICE: { tab: 'exams', label: 'Open Examination Control' },
    FACILITY_STAFF: { tab: 'maintenance', label: 'Open Maintenance & Library' },
    FACULTY: { tab: 'courses', label: 'Upload Course Materials & Roster' },
    STUDENT: { tab: 'courses', label: 'Enroll Courses & Submit Tasks' },
  };
  const primaryAction = primaryActionMap[user.role] || primaryActionMap.STUDENT;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Campus Operational Health Dashboard</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
            Signed in as <strong>{user.full_name}</strong> ({user.institutional_id}) &mdash; Live connected campus workspace
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {user.role === 'STUDENT' && (
            <>
              <button className="btn btn-gold" onClick={() => onNavigate('exams')}>
                <Award size={16} /> My Grades &amp; Admit Card
              </button>
              <button className="btn btn-outline" onClick={() => onNavigate('attendance')}>
                <CalendarCheck2 size={16} /> Check-in
              </button>
            </>
          )}
          {user.role === 'FACULTY' && (
            <>
              <button className="btn btn-outline" onClick={() => onNavigate('directory')}>
                <Users size={16} /> Faculty Schedule &amp; Directory
              </button>
              <button className="btn btn-gold" onClick={() => onNavigate('exams')}>
                <Award size={16} /> Submit Grades
              </button>
            </>
          )}
          {user.role === 'ADMIN' && (
            <button className="btn btn-gold" onClick={() => onNavigate('finance')}>
              <Wallet size={16} /> Finance &amp; Treasury
            </button>
          )}
          <button className="btn btn-primary" onClick={() => onNavigate(primaryAction.tab)}>
            {user.role === 'ADMIN' && <ShieldCheck size={16} />} {primaryAction.label}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {kpis.my_pending_confirmations > 0 && (
        <div className="alert-box alert-success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span>
            <strong>Maintenance Sign-off Pending:</strong> {kpis.my_pending_confirmations} repair ticket(s) you reported now have photo proof awaiting your verification.
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('maintenance')}>
            Verify Repair
          </button>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">University Community</div>
            <div className="kpi-value" style={{ fontSize: '1.25rem' }}>
              {kpis.total_students} Students &bull; {kpis.total_faculty} Faculty
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              {kpis.total_departments} Departments &bull; {kpis.total_staff_officers} Officers/Staff
            </div>
          </div>
          <div className="kpi-icon"><Users size={22} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Attendance &amp; Courses</div>
            <div className="kpi-value">{kpis.overall_attendance_pct}%</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              {kpis.active_attendance_sessions} Open Window(s) &bull; {kpis.total_sections} Sections
            </div>
          </div>
          <div className="kpi-icon"><CheckCircle2 size={22} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Course Materials &amp; Rooms</div>
            <div className="kpi-value">{kpis.total_materials || 0} Uploads</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              {kpis.confirmed_bookings} Bookings / {kpis.total_rooms} Rooms
            </div>
          </div>
          <div className="kpi-icon"><Building2 size={22} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Maintenance &amp; Approvals</div>
            <div className="kpi-value" style={{ color: kpis.escalated_tickets > 0 ? 'var(--danger)' : 'var(--navy)' }}>
              {kpis.open_tickets} Tickets
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              {kpis.pending_services} Service Req &bull; {kpis.pending_expenses} Finance Vouchers
            </div>
          </div>
          <div className="kpi-icon"><Wrench size={22} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Library Available Units</div>
            <div className="kpi-value">{kpis.library_available_units}</div>
          </div>
          <div className="kpi-icon"><BookOpen size={22} /></div>
        </div>
      </div>

      {user.role === 'STUDENT' && student_finance && (
        <div className="panel" style={{ borderLeft: `4px solid ${student_finance.is_financially_cleared ? 'var(--success)' : 'var(--warn)'}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <strong>Semester Financial Clearance Status:</strong>{' '}
              <span className={`badge ${student_finance.is_financially_cleared ? 'badge-success' : 'badge-danger'}`}>
                {student_finance.is_financially_cleared ? 'CLEARED FOR EXAMS' : `DUE: BDT ${student_finance.balance_due.toLocaleString()}`}
              </span>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
                Total Billed: BDT {student_finance.total_billed.toLocaleString()} &bull; Paid: BDT {student_finance.total_paid.toLocaleString()}
                {gpa_summary && (
                  <> &bull; <strong>Provisional GPA: {gpa_summary.provisional_gpa.toFixed(2)}</strong> &bull; <strong>Official CGPA: {gpa_summary.official_cgpa.toFixed(2)}</strong></>
                )}
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => onNavigate('finance')}>
              Manage Tuition &amp; Receipts
            </button>
          </div>
        </div>
      )}

      {user.role === 'STUDENT' && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-title">
              <span>New Faculty Tasks, Assignments &amp; Uploads</span>
              <button className="btn btn-outline btn-sm" onClick={() => onNavigate('courses')}>All Courses &amp; Submit</button>
            </div>
            {recent_materials.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>
                No faculty course uploads or assignments yet for your enrolled courses.
              </p>
            ) : (
              recent_materials.map((m) => (
                <div key={m.id} style={{ padding: '0.7rem', marginBottom: '0.6rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ color: 'var(--navy)', fontSize: '0.9rem' }}>
                      [{m.course_code}] {m.title}
                    </strong>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                      <span className="badge badge-info">{m.material_type}</span>
                      {m.submission_status && <span className="badge badge-success">{m.submission_status}</span>}
                    </div>
                  </div>
                  {m.description && <p style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>{m.description}</p>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
                      By {m.uploaded_by} &bull; {new Date(m.created_at).toLocaleString()}
                      {m.due_date && ` • Due: ${m.due_date}`}
                    </span>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {m.attachment_url && (
                        <a className="btn btn-primary btn-sm" href={m.attachment_url} target="_blank" rel="noreferrer">
                          <Download size={12} /> {m.attachment_name || 'Download'}
                        </a>
                      )}
                      {m.external_link && (
                        <a className="btn btn-outline btn-sm" href={m.external_link} target="_blank" rel="noreferrer">
                          <ExternalLink size={12} /> Link
                        </a>
                      )}
                      {['ASSIGNMENT', 'TASK', 'LAB_MANUAL'].includes(m.material_type) && (
                        <button className="btn btn-gold btn-sm" onClick={() => onNavigate('courses')}>
                          Submit
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Live Course Marks &amp; Academic Results</span>
              <button className="btn btn-outline btn-sm" onClick={() => onNavigate('exams')}>Full Grade Sheet</button>
            </div>
            {student_grades.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>Enroll in a course section to view live Faculty marks and results.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Marks</th>
                      <th>Grade</th>
                      <th>Verification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {student_grades.map((g) => (
                      <tr key={g.id}>
                        <td>
                          <strong>{g.course_code}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{g.faculty_name}</div>
                        </td>
                        <td>
                          <strong>{g.total_score}/100</strong>
                          <div style={{ fontSize: '0.73rem', color: 'var(--muted)' }}>
                            Cont {g.continuous_score} + Final {g.final_exam_score}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-info">{g.letter_grade} ({g.grade_points.toFixed(2)})</span>
                        </td>
                        <td>
                          <span className={`badge ${g.lock_status === 'CONTROLLER_LOCKED' ? 'badge-success' : g.total_score > 0 ? 'badge-gold' : 'badge-warn'}`}>
                            {g.lock_status === 'CONTROLLER_LOCKED' ? 'Official Locked' : g.total_score > 0 ? 'Faculty Submitted' : 'Awaiting Marks'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {user.role === 'FACULTY' && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-title">
              <span>My Class Routine (Classes I Take) &amp; Assigned Students</span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button className="btn btn-outline btn-sm" onClick={() => onNavigate('directory')}>All Faculty Routine</button>
                <button className="btn btn-primary btn-sm" onClick={() => onNavigate('courses')}>Manage &amp; Upload</button>
              </div>
            </div>
            {faculty_sections.length === 0 ? (
              <div style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                <p>No course sections are currently assigned to your Faculty ID.</p>
                <p style={{ marginTop: '0.35rem' }}>
                  You can inspect all courses &amp; instructors in <strong>Academic Directory</strong> or <strong>Courses &amp; Materials</strong>, or launch your own section now.
                </p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr><th>Course</th><th>Room &amp; Slot</th><th>Enrolled Students</th><th>Uploads / Ungraded</th></tr>
                </thead>
                <tbody>
                  {faculty_sections.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.course_code} (Sec {String(s.section_number).padStart(2, '0')})</strong><div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{s.course_title}</div></td>
                      <td>{s.room} &bull; {s.schedule_slot}</td>
                      <td>
                        <span className="badge badge-success">{s.enrolled_count} Enrolled</span>
                        {s.enrolled_students?.map((st) => (
                          <div key={st.id} style={{ fontSize: '0.76rem', marginTop: '0.2rem' }}>
                            <strong>{st.institutional_id}</strong> &mdash; {st.full_name}
                          </div>
                        ))}
                      </td>
                      <td>{s.materials_count} file(s) &bull; {s.pending_grades} ungraded</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Quick Send Course Notice or Task to Enrolled Students</span>
              <Send size={18} />
            </div>
            {faculty_sections.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>Offer or receive a course assignment first to post course notices or class tasks to enrolled students.</p>
            ) : (
              <form onSubmit={handleQuickFacultySend}>
                <div className="form-grid">
                  <div className="field">
                    <label>Course Section</label>
                    <select value={quickSecId} onChange={(e) => setQuickSecId(e.target.value)} required>
                      {faculty_sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; {s.enrolled_count} student(s)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Title</label>
                    <input value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} placeholder="e.g. Lab Task 2 / Class Update" required />
                  </div>
                </div>
                <div className="field">
                  <label>Notice / Task Instructions</label>
                  <textarea rows={2} value={quickBody} onChange={(e) => setQuickBody(e.target.value)} placeholder="Visible immediately to all students enrolled in this course..." required />
                </div>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', fontWeight: 600 }}>
                    <input type="checkbox" checked={quickIsTask} onChange={(e) => setQuickIsTask(e.target.checked)} />
                    Tag as Student Task
                  </label>
                  {quickIsTask && (
                    <input type="date" value={quickDue} onChange={(e) => setQuickDue(e.target.value)} style={{ padding: '0.3rem 0.5rem' }} />
                  )}
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Send size={14} /> Send to Enrolled Students
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {['EXAM_OFFICE', 'FINANCE_OFFICER', 'FACILITY_STAFF', 'ADMIN'].includes(user.role) && (
        <div className="panel">
          <div className="panel-title">
            <span>Connected Cross-Department Action Queues</span>
            <Activity size={18} />
          </div>
          <div className="form-grid">
            <div style={{ padding: '0.8rem', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 700 }}>EXAM CONTROL PIPELINE</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy)', margin: '0.2rem 0' }}>
                {role_queues.endorsed_grades_ready || 0} Ready to Lock
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {role_queues.draft_grades || 0} Draft &bull; {role_queues.locked_grades || 0} Locked &bull; {role_queues.upcoming_exams || 0} Exams
              </div>
            </div>
            <div style={{ padding: '0.8rem', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 700 }}>FINANCE &amp; TREASURY</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy)', margin: '0.2rem 0' }}>
                {role_queues.unpaid_invoices || 0} Unpaid Invoices
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                BDT {kpis.total_collected.toLocaleString()} Collected &bull; {role_queues.pending_expenses || 0} Vouchers Pending
              </div>
            </div>
            <div style={{ padding: '0.8rem', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 700 }}>FACILITIES &amp; LIBRARY</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy)', margin: '0.2rem 0' }}>
                {role_queues.open_tickets || 0} Active Work Orders
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {role_queues.pending_confirmation_tickets || 0} Awaiting Sign-off &bull; {role_queues.active_library_loans || 0} Loans
              </div>
            </div>
            <div style={{ padding: '0.8rem', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 700 }}>REGISTRAR &amp; SERVICES</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--navy)', margin: '0.2rem 0' }}>
                {role_queues.pending_services || 0} Open Requests
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                Transcripts, ID Cards, Shuttle, Hostel &amp; Waivers
              </div>
            </div>
          </div>
        </div>
      )}

      {user.role === 'ADMIN' && admin_feed.length > 0 && (
        <div className="panel">
          <div className="panel-title">
            <span>Central Administration Live Campus Feed (All Stakeholders)</span>
            <button className="btn btn-outline btn-sm" onClick={() => onNavigate('notices')}>Full Audit Ledger</button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity &amp; Detail</th></tr>
              </thead>
              <tbody>
                {admin_feed.map((ev) => (
                  <tr key={ev.id}>
                    <td style={{ fontSize: '0.76rem' }}>{new Date(ev.created_at).toLocaleString()}</td>
                    <td>{ev.actor_email}</td>
                    <td><span className="badge badge-info">{ev.action}</span></td>
                    <td style={{ fontSize: '0.8rem' }}><strong>{ev.target_entity}:</strong> {ev.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="panel">
          <div className="panel-title">
            <span>
              {user.role === 'STUDENT' ? 'My Class Schedule, Course Instructors & Attendance' : 'Real-Time Institutional Health Metrics'}
            </span>
            <CalendarCheck2 size={18} />
          </div>

          {user.role === 'STUDENT' ? (
            student_courses.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>No enrolled courses found.</p>
            ) : (
              student_courses.map((c) => (
                <div key={c.section_id} style={{ marginBottom: '1rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{c.course_code} (Sec {String(c.section_number).padStart(2, '0')})</strong> &mdash; {c.course_title}
                      <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                        Faculty: <strong>{c.faculty_name}</strong> &bull; Time: <strong>{c.schedule_slot}</strong> &bull; Room: <strong>{c.room}</strong>
                      </div>
                    </div>
                    <span className={`badge ${c.warning ? 'badge-danger' : 'badge-success'}`}>
                      {c.attendance_pct}% ({c.attended}/{c.total_classes})
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${c.attendance_pct}%`,
                        background: c.warning ? 'var(--danger)' : 'var(--success)',
                      }}
                    />
                  </div>
                  {c.warning && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--danger)', marginTop: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <AlertTriangle size={13} /> Early Warning: Attendance is below 75% institutional threshold!
                    </div>
                  )}
                </div>
              ))
            )
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {[
                { label: 'Attendance Compliance Rate', val: `${kpis.overall_attendance_pct}%`, pct: kpis.overall_attendance_pct, color: 'var(--success)' },
                { label: 'Tuition Fee Collection Coverage', val: `${kpis.fee_collection_pct}%`, pct: kpis.fee_collection_pct, color: 'var(--navy)' },
                { label: 'Controller Grade Lock Coverage', val: `${kpis.grade_lock_pct}%`, pct: kpis.grade_lock_pct, color: 'var(--gold)' },
                { label: 'Maintenance SLA Resolution Rate', val: `${kpis.sla_compliance_pct}%`, pct: kpis.sla_compliance_pct, color: kpis.escalated_tickets ? 'var(--danger)' : 'var(--success)' },
              ].map((m) => (
                <div key={m.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', fontWeight: 600 }}>
                    <span>{m.label}</span>
                    <span>{m.val}</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${m.pct}%`, background: m.color }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-title">
            <span>Course Notices, Tasks &amp; Campus Advisories</span>
            <Bell size={18} />
          </div>
          {recent_notices.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>No notices posted yet.</p>
          ) : (
            recent_notices.map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '0.75rem',
                  marginBottom: '0.65rem',
                  borderRadius: '8px',
                  border: `1px solid ${n.is_emergency ? '#f5c2c2' : n.course_code ? '#bfd2ea' : 'var(--border)'}`,
                  background: n.is_emergency ? 'var(--danger-bg)' : n.course_code ? 'var(--navy-soft)' : 'var(--bg)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                  <strong style={{ fontSize: '0.9rem', color: n.is_emergency ? 'var(--danger)' : 'var(--navy)' }}>
                    {n.is_emergency ? 'EMERGENCY: ' : ''}
                    {n.course_code ? `[${n.course_code} Sec ${String(n.section_number).padStart(2, '0')}] ` : ''}
                    {n.title}
                  </strong>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {n.is_task && <span className="badge badge-gold">TASK{n.due_date ? ` • Due ${n.due_date}` : ''}</span>}
                    <span className="badge badge-info">{n.course_code ? n.course_code : n.target_audience}</span>
                  </div>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text)' }}>{n.content}</p>
                <div style={{ fontSize: '0.73rem', color: 'var(--muted)', marginTop: '0.3rem' }}>
                  Posted by {n.author_name} &bull; {new Date(n.created_at).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
