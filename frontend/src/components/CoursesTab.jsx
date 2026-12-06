import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen, Upload, Download, ExternalLink, PlusCircle, Trash2, CheckCircle2, XCircle, UserPlus, Users, Send,
} from 'lucide-react';
import { apiRequest } from '../api';

const MATERIAL_TYPES = [
  { value: 'ASSIGNMENT', label: 'Assignment / Homework' },
  { value: 'TASK', label: 'Class Task / Quiz' },
  { value: 'LECTURE_SLIDE', label: 'Lecture Slide / Note' },
  { value: 'LAB_MANUAL', label: 'Lab Manual / Code' },
  { value: 'SYLLABUS', label: 'Course Syllabus / Outline' },
  { value: 'ANNOUNCEMENT', label: 'Course Update / Notice' },
];

export default function CoursesTab({ user }) {
  const isInstructor = ['FACULTY', 'ADMIN'].includes(user.role);
  const fileInputRef = useRef(null);
  const [catalog, setCatalog] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [students, setStudents] = useState([]);
  const [rosterData, setRosterData] = useState(null);
  const [selectedRosterSec, setSelectedRosterSec] = useState('');
  const [addStuId, setAddStuId] = useState('');
  const [filterMode, setFilterMode] = useState(user.role === 'STUDENT' ? 'enrolled' : 'all');
  const [msg, setMsg] = useState(null);

  // Material / Task / Assignment upload form
  const [matSectionId, setMatSectionId] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState('ASSIGNMENT');
  const [matDesc, setMatDesc] = useState('');
  const [matLink, setMatLink] = useState('');
  const [matDue, setMatDue] = useState('');
  const [matFile, setMatFile] = useState(null);

  // Student assignment submission state
  const [openSubmitId, setOpenSubmitId] = useState('');
  const [subText, setSubText] = useState('');
  const [subFile, setSubFile] = useState(null);
  const [openSubsViewId, setOpenSubsViewId] = useState('');
  const [feedbackInputs, setFeedbackInputs] = useState({});

  // Offer course section form
  const [offerForm, setOfferForm] = useState({
    course_code: '',
    course_title: '',
    department: user.department || 'CSE',
    credits: 3.0,
    section_number: 1,
    schedule_slot: 'MW 02:30 - 04:00',
    capacity: 45,
    classroom_id: '',
  });

  async function fetchRoster(secId) {
    if (!secId || user.role === 'STUDENT') return;
    try {
      const rRes = await apiRequest(`/courses/${secId}/roster/`);
      setRosterData(rRes);
    } catch {
      setRosterData(null);
    }
  }

  async function loadAll(overrideRosterSec) {
    try {
      const reqs = [
        apiRequest('/courses/catalog/'),
        apiRequest('/materials/'),
        apiRequest('/classrooms/'),
      ];
      if (user.role !== 'STUDENT') {
        reqs.push(apiRequest('/users/?role=STUDENT'));
      }
      const res = await Promise.all(reqs);
      const courses = res[0].courses || [];
      setCatalog(courses);
      setMaterials(res[1].materials || []);
      const rms = res[2].classrooms || [];
      setRooms(rms);

      if (user.role !== 'STUDENT') {
        const stus = res[3]?.users || [];
        setStudents(stus);
        if (stus.length && !addStuId) setAddStuId(stus[0].id);
      }

      const teachable = courses.filter((c) => user.role === 'ADMIN' || c.taught_by_me);
      if (teachable.length && (!matSectionId || !teachable.some((t) => t.id === matSectionId))) {
        setMatSectionId(teachable[0].id);
      }
      if (rms.length && !offerForm.classroom_id) {
        setOfferForm((p) => ({ ...p, classroom_id: rms[0].id }));
      }

      const activeSec = overrideRosterSec || selectedRosterSec || teachable[0]?.id || courses[0]?.id || '';
      if (activeSec && !selectedRosterSec) setSelectedRosterSec(activeSec);
      if (activeSec && user.role !== 'STUDENT') {
        await fetchRoster(activeSec);
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (selectedRosterSec && user.role !== 'STUDENT') {
      fetchRoster(selectedRosterSec);
    }
  }, [selectedRosterSec]);

  async function handleEnroll(secId, explicitStudentId = null) {
    setMsg(null);
    try {
      const body = explicitStudentId ? { student_id: explicitStudentId } : {};
      const r = await apiRequest(`/courses/${secId}/enroll/`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setMsg({ type: 'success', text: `${r.message} Materials, Attendance, Gradebook & Tuition synced.` });
      await loadAll(secId);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleDrop(secId, explicitStudentId = null) {
    if (!window.confirm('Drop this enrollment from the course section?')) return;
    setMsg(null);
    try {
      const body = explicitStudentId ? { student_id: explicitStudentId } : {};
      const r = await apiRequest(`/courses/${secId}/drop/`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setMsg({ type: 'success', text: r.message });
      await loadAll(secId);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleUploadMaterial(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('section_id', matSectionId);
      fd.append('title', matTitle);
      fd.append('material_type', matType);
      fd.append('description', matDesc);
      if (matLink) fd.append('external_link', matLink);
      if (matDue) fd.append('due_date', matDue);
      if (matFile) fd.append('file', matFile);

      const res = await apiRequest('/materials/', { method: 'POST', body: fd });
      setMsg({
        type: 'success',
        text: `Published "${res.material.title}" to ${res.material.course_code} — now visible on enrolled students' dashboards!`,
      });
      setMatTitle('');
      setMatDesc('');
      setMatLink('');
      setMatDue('');
      setMatFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleSubmitAssignment(e, materialId) {
    e.preventDefault();
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('submission_text', subText);
      if (subFile) fd.append('file', subFile);
      await apiRequest(`/materials/${materialId}/submit/`, { method: 'POST', body: fd });
      setMsg({ type: 'success', text: 'Your task/assignment submission has been sent to the instructor!' });
      setOpenSubmitId('');
      setSubText('');
      setSubFile(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleReviewSubmission(subId) {
    setMsg(null);
    try {
      await apiRequest(`/materials/submissions/${subId}/review/`, {
        method: 'POST',
        body: JSON.stringify({ faculty_feedback: feedbackInputs[subId] || 'Reviewed & Accepted' }),
      });
      setMsg({ type: 'success', text: 'Student submission marked as Reviewed!' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleDeleteMaterial(id) {
    setMsg(null);
    try {
      await apiRequest(`/materials/${id}/`, { method: 'DELETE' });
      setMsg({ type: 'success', text: 'Course material removed.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleOfferCourse(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await apiRequest('/courses/offer/', {
        method: 'POST',
        body: JSON.stringify(offerForm),
      });
      setMsg({ type: 'success', text: `Course section ${r.course_code} is now live! You can enroll students or upload tasks below.` });
      setOfferForm((p) => ({ ...p, course_code: '', course_title: '' }));
      setMatSectionId(r.id);
      setSelectedRosterSec(r.id);
      await loadAll(r.id);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const teachableSections = catalog.filter((c) => user.role === 'ADMIN' || c.taught_by_me);
  const displayedCatalog =
    user.role === 'STUDENT' && filterMode === 'enrolled'
      ? catalog.filter((c) => c.is_enrolled)
      : catalog;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Courses, Assignments, Class Tasks &amp; Study Materials</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Every task, assignment, or slide posted to a course immediately reaches all enrolled students and tracks submissions
          </p>
        </div>
        {user.role === 'STUDENT' && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className={`btn ${filterMode === 'enrolled' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilterMode('enrolled')}>
              My Enrolled Courses ({catalog.filter((c) => c.is_enrolled).length})
            </button>
            <button className={`btn ${filterMode === 'all' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilterMode('all')}>
              All University Courses ({catalog.length})
            </button>
          </div>
        )}
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {isInstructor && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-title">
              <span>Post Course Task, Assignment or Study Material</span>
              <Upload size={18} />
            </div>
            {teachableSections.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>
                Launch a course section on the right (or ask Central Admin to assign an existing section to you) to publish tasks &amp; slides.
              </p>
            ) : (
              <form onSubmit={handleUploadMaterial}>
                <div className="form-grid">
                  <div className="field">
                    <label>Target Course Section</label>
                    <select value={matSectionId} onChange={(e) => setMatSectionId(e.target.value)} required>
                      {teachableSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; {s.enrolled_count} enrolled
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select value={matType} onChange={(e) => setMatType(e.target.value)}>
                      {MATERIAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Title</label>
                    <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder="e.g. Assignment 2 / ER Task" required />
                  </div>
                  <div className="field">
                    <label>Due Date (Optional)</label>
                    <input type="date" value={matDue} onChange={(e) => setMatDue(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <label>Instructions / Task Details</label>
                  <textarea rows={2} value={matDesc} onChange={(e) => setMatDesc(e.target.value)} placeholder="Notes or submission instructions for enrolled students..." />
                </div>
                <div className="form-grid">
                  <div className="field">
                    <label>Attach File (Optional PDF / Slides / Doc)</label>
                    <input ref={fileInputRef} type="file" onChange={(e) => setMatFile(e.target.files?.[0] || null)} />
                  </div>
                  <div className="field">
                    <label>External Resource URL (Optional)</label>
                    <input value={matLink} onChange={(e) => setMatLink(e.target.value)} placeholder="https://..." />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">
                  <Upload size={16} /> Publish to Enrolled Students
                </button>
              </form>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">
              <span>Offer New Course Section</span>
              <PlusCircle size={18} />
            </div>
            <form onSubmit={handleOfferCourse}>
              <div className="form-grid">
                <div className="field">
                  <label>Course Code</label>
                  <input value={offerForm.course_code} onChange={(e) => setOfferForm({ ...offerForm, course_code: e.target.value })} placeholder="e.g. CSE401" required />
                </div>
                <div className="field">
                  <label>Course Title</label>
                  <input value={offerForm.course_title} onChange={(e) => setOfferForm({ ...offerForm, course_title: e.target.value })} placeholder="Artificial Intelligence" required />
                </div>
                <div className="field">
                  <label>Department</label>
                  <input value={offerForm.department} onChange={(e) => setOfferForm({ ...offerForm, department: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Section #</label>
                  <input type="number" min="1" value={offerForm.section_number} onChange={(e) => setOfferForm({ ...offerForm, section_number: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Credits</label>
                  <input type="number" step="0.5" value={offerForm.credits} onChange={(e) => setOfferForm({ ...offerForm, credits: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Seat Capacity</label>
                  <input type="number" min="5" value={offerForm.capacity} onChange={(e) => setOfferForm({ ...offerForm, capacity: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Schedule Slot</label>
                  <input value={offerForm.schedule_slot} onChange={(e) => setOfferForm({ ...offerForm, schedule_slot: e.target.value })} required />
                </div>
                <div className="field">
                  <label>Classroom / Lab</label>
                  <select value={offerForm.classroom_id} onChange={(e) => setOfferForm({ ...offerForm, classroom_id: e.target.value })}>
                    {rooms.map((r) => <option key={r.id} value={r.id}>{r.room_number} ({r.seat_capacity} seats)</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-gold">
                <PlusCircle size={16} /> Publish Course Section
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <span>Course Assignments, Tasks, Slides &amp; Submissions ({materials.length})</span>
          <Upload size={18} />
        </div>
        {materials.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>
            {user.role === 'STUDENT'
              ? 'No tasks, assignments, or materials posted yet for your currently enrolled courses.'
              : 'No course tasks or materials uploaded yet.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Title &amp; Category</th>
                  <th>Instructions</th>
                  <th>Attachment / Link</th>
                  <th>Submission Status / Review</th>
                  {isInstructor && <th>Delete</th>}
                </tr>
              </thead>
              <tbody>
                {materials.map((m) => (
                  <React.Fragment key={m.id}>
                    <tr>
                      <td>
                        <strong>{m.course_code} (Sec {String(m.section_number).padStart(2, '0')})</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{m.uploaded_by}</div>
                      </td>
                      <td>
                        <div><strong>{m.title}</strong></div>
                        <span className="badge badge-info">{m.material_type}</span>
                        {m.due_date && <span className="badge badge-warn" style={{ marginLeft: '0.35rem' }}>Due: {m.due_date}</span>}
                      </td>
                      <td style={{ maxWidth: '250px', fontSize: '0.82rem' }}>{m.description || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {m.attachment_url && (
                            <a className="btn btn-primary btn-sm" href={m.attachment_url} target="_blank" rel="noreferrer">
                              <Download size={13} /> {m.attachment_name || 'Download'}
                            </a>
                          )}
                          {m.external_link && (
                            <a className="btn btn-outline btn-sm" href={m.external_link} target="_blank" rel="noreferrer">
                              <ExternalLink size={13} /> Link
                            </a>
                          )}
                          {!m.attachment_url && !m.external_link && <span style={{ color: 'var(--muted)' }}>Instructions Only</span>}
                        </div>
                      </td>
                      <td>
                        {user.role === 'STUDENT' ? (
                          <div>
                            {m.my_submission && (
                              <div style={{ marginBottom: '0.35rem' }}>
                                <span className={`badge ${m.my_submission.status === 'REVIEWED' ? 'badge-success' : 'badge-gold'}`}>
                                  {m.my_submission.status}
                                </span>
                                {m.my_submission.faculty_feedback && (
                                  <div style={{ fontSize: '0.74rem', color: 'var(--muted)', marginTop: '0.15rem' }}>
                                    Feedback: {m.my_submission.faculty_feedback}
                                  </div>
                                )}
                              </div>
                            )}
                            {['ASSIGNMENT', 'TASK', 'LAB_MANUAL'].includes(m.material_type) && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setOpenSubmitId(openSubmitId === m.id ? '' : m.id)}
                              >
                                <Send size={13} /> {m.my_submission ? 'Resubmit' : 'Submit Task'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setOpenSubsViewId(openSubsViewId === m.id ? '' : m.id)}
                          >
                            Submissions ({m.submissions_count || 0})
                          </button>
                        )}
                      </td>
                      {isInstructor && (
                        <td>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeleteMaterial(m.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>

                    {user.role === 'STUDENT' && openSubmitId === m.id && (
                      <tr>
                        <td colSpan={6} style={{ background: 'var(--bg)' }}>
                          <form onSubmit={(e) => handleSubmitAssignment(e, m.id)} style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'end' }}>
                            <div className="field" style={{ flex: 2, minWidth: '220px', marginBottom: 0 }}>
                              <label>Your Answer / Work Summary / Link</label>
                              <input
                                value={subText}
                                onChange={(e) => setSubText(e.target.value)}
                                placeholder="Write answer, explanation, or repository link..."
                              />
                            </div>
                            <div className="field" style={{ marginBottom: 0 }}>
                              <label>Attach Submission File (Optional)</label>
                              <input type="file" onChange={(e) => setSubFile(e.target.files?.[0] || null)} />
                            </div>
                            <button type="submit" className="btn btn-primary btn-sm">Send Submission</button>
                          </form>
                        </td>
                      </tr>
                    )}

                    {isInstructor && openSubsViewId === m.id && (
                      <tr>
                        <td colSpan={6} style={{ background: 'var(--bg)' }}>
                          {!m.submissions || m.submissions.length === 0 ? (
                            <span style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>No student submissions received yet.</span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                              {m.submissions.map((sub) => (
                                <div key={sub.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', padding: '0.5rem', background: '#fff', borderRadius: '6px', border: '1px solid var(--border)' }}>
                                  <div>
                                    <strong>{sub.student_id} &mdash; {sub.student_name}</strong>{' '}
                                    <span className={`badge ${sub.status === 'REVIEWED' ? 'badge-success' : 'badge-gold'}`}>{sub.status}</span>
                                    {sub.submission_text && <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>{sub.submission_text}</div>}
                                    {sub.attachment_url && (
                                      <a href={sub.attachment_url} target="_blank" rel="noreferrer" style={{ fontSize: '0.78rem' }}>
                                        Download: {sub.attachment_name}
                                      </a>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                    <input
                                      placeholder="Feedback..."
                                      value={feedbackInputs[sub.id] ?? sub.faculty_feedback ?? ''}
                                      onChange={(e) => setFeedbackInputs({ ...feedbackInputs, [sub.id]: e.target.value })}
                                      style={{ padding: '0.3rem 0.5rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.78rem' }}
                                    />
                                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleReviewSubmission(sub.id)}>
                                      Mark Reviewed
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {user.role !== 'STUDENT' && catalog.length > 0 && (
        <div className="panel">
          <div className="panel-title">
            <span>Course Section Student Roster (Students Under Instructor / Course)</span>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <Users size={16} />
              <select
                value={selectedRosterSec}
                onChange={(e) => setSelectedRosterSec(e.target.value)}
                style={{ padding: '0.35rem 0.65rem', borderRadius: '6px', border: '1px solid var(--border)' }}
              >
                {catalog.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.course_code} (Sec {String(s.section_number).padStart(2, '0')}) &mdash; {s.faculty_name} ({s.enrolled_count} enrolled)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {rosterData?.can_manage && students.length > 0 && (
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', marginBottom: '0.9rem', flexWrap: 'wrap', padding: '0.65rem', background: 'var(--bg)', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <strong style={{ fontSize: '0.84rem' }}>Enroll Student into {rosterData.section.course_code}:</strong>
              <select
                value={addStuId}
                onChange={(e) => setAddStuId(e.target.value)}
                style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid var(--border)' }}
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>{st.institutional_id} &mdash; {st.full_name}</option>
                ))}
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleEnroll(selectedRosterSec, addStuId)}>
                <UserPlus size={14} /> Add Student
              </button>
            </div>
          )}

          {!rosterData || rosterData.roster.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>
              No students enrolled in {rosterData?.section?.course_code || 'this section'} yet.
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Student ID</th>
                    <th>Name &amp; Email</th>
                    <th>Attendance %</th>
                    <th>Grade &amp; Lock</th>
                    <th>Finance Clearance</th>
                    {rosterData.can_manage && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {rosterData.roster.map((r) => (
                    <tr key={r.student_id}>
                      <td><strong>{r.institutional_id}</strong></td>
                      <td>
                        <div><strong>{r.full_name}</strong></div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{r.official_email}</div>
                      </td>
                      <td>
                        <span className={`badge ${r.attendance_pct < 75 ? 'badge-danger' : 'badge-success'}`}>
                          {r.attendance_pct}%
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-info">{r.letter_grade} ({r.total_score})</span>{' '}
                        <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{r.lock_status}</span>
                      </td>
                      <td>
                        <span className={`badge ${r.financial_cleared ? 'badge-success' : 'badge-warn'}`}>
                          {r.financial_cleared ? 'Cleared' : `Due BDT ${r.balance_due.toLocaleString()}`}
                        </span>
                      </td>
                      {rosterData.can_manage && (
                        <td>
                          {r.lock_status !== 'CONTROLLER_LOCKED' && (
                            <button className="btn btn-danger btn-sm" onClick={() => handleDrop(selectedRosterSec, r.student_id)}>
                              Remove
                            </button>
                          )}
                        </td>
                      )}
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
            {user.role === 'STUDENT' && filterMode === 'enrolled'
              ? 'My Weekly Class Schedule & Enrolled Courses (Instructor, Time & Room)'
              : 'University Class Routine, Faculty Instructors & Course Offerings'}
          </span>
          <BookOpen size={18} />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Course &amp; Section</th>
                <th>Faculty Instructor</th>
                <th>Credits &amp; Schedule</th>
                <th>Room</th>
                <th>Seats</th>
                {user.role === 'STUDENT' && <th>Enrollment Action</th>}
              </tr>
            </thead>
            <tbody>
              {displayedCatalog.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.course_code} (Sec {String(c.section_number).padStart(2, '0')})</strong>{' '}
                    {c.taught_by_me && <span className="badge badge-gold">Taught by Me</span>}
                    <div style={{ fontSize: '0.8rem' }}>{c.course_title}</div>
                    <span className="badge badge-info" style={{ marginTop: '0.2rem' }}>{c.department} &bull; {c.materials_count} Upload(s)</span>
                  </td>
                  <td>
                    <div><strong>{c.faculty_name}</strong></div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{c.faculty_email}</div>
                  </td>
                  <td>
                    <div><strong>{c.credits} Credits</strong></div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{c.schedule_slot}</div>
                  </td>
                  <td><strong>{c.room}</strong></td>
                  <td>
                    <span className={`badge ${c.seats_available > 0 ? 'badge-success' : 'badge-danger'}`}>
                      {c.enrolled_count} / {c.capacity}
                    </span>
                  </td>
                  {user.role === 'STUDENT' && (
                    <td>
                      {c.is_enrolled ? (
                        <button className="btn btn-danger btn-sm" onClick={() => handleDrop(c.id)}>
                          <XCircle size={14} /> Drop
                        </button>
                      ) : (
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={c.seats_available === 0}
                          onClick={() => handleEnroll(c.id)}
                        >
                          <CheckCircle2 size={14} /> Enroll Now
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
