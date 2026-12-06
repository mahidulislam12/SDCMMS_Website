import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ShieldCheck,
  BookOpen,
  Wallet,
  ClipboardCheck,
  CalendarCheck2,
  Building2,
  Award,
  Wrench,
  Bell,
  Users,
  LogOut,
  AlertTriangle,
  KeyRound,
  X,
} from 'lucide-react';
import { apiRequest, getStoredToken, setStoredToken } from './api';
import LoginView from './components/LoginView';
import DashboardTab from './components/DashboardTab';
import AdminControlTab from './components/AdminControlTab';
import CoursesTab from './components/CoursesTab';
import FinanceTab from './components/FinanceTab';
import CampusServicesTab from './components/CampusServicesTab';
import AttendanceTab from './components/AttendanceTab';
import SchedulingTab from './components/SchedulingTab';
import ExamsGradesTab from './components/ExamsGradesTab';
import MaintenanceLibraryTab from './components/MaintenanceLibraryTab';
import NoticesAuditTab from './components/NoticesAuditTab';
import StudentsRosterTab from './components/StudentsRosterTab';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [emergencyAlerts, setEmergencyAlerts] = useState([]);

  // Account Security & Change Password Modal
  const [secOpen, setSecOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [secQ, setSecQ] = useState('What is the name of your childhood city or hometown?');
  const [secAns, setSecAns] = useState('');
  const [secMsg, setSecMsg] = useState(null);

  async function fetchMeta() {
    try {
      const dash = await apiRequest('/dashboard/');
      setEmergencyAlerts(dash.emergency_alerts || []);
    } catch {
      // Ignore silent background check if unauthenticated
    }
  }

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    apiRequest('/auth/me/')
      .then((res) => {
        setUser(res.user);
        if (res.user?.security_question) setSecQ(res.user.security_question);
        return fetchMeta();
      })
      .catch(() => setStoredToken(''))
      .finally(() => setBooting(false));
  }, []);

  function handleLoginSuccess(u) {
    setUser(u);
    if (u?.security_question) setSecQ(u.security_question);
    setActiveTab(u.role === 'ADMIN' ? 'admin_hub' : 'dashboard');
    fetchMeta();
  }

  function handleLogout() {
    setStoredToken('');
    setUser(null);
    setEmergencyAlerts([]);
    setSecOpen(false);
  }

  async function handleSecuritySave(e) {
    e.preventDefault();
    setSecMsg(null);
    try {
      const payload = {};
      if (newPw) {
        payload.current_password = curPw;
        payload.new_password = newPw;
      }
      if (secAns.trim()) {
        payload.security_question = secQ;
        payload.security_answer = secAns.trim();
      }
      const res = await apiRequest('/auth/security/', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      setCurPw('');
      setNewPw('');
      setSecAns('');
      setSecMsg({ type: 'success', text: 'Account security settings updated cleanly!' });
    } catch (err) {
      setSecMsg({ type: 'error', text: err.message });
    }
  }

  if (booting) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00467F', fontWeight: 700 }}>
        Connecting to Independent University, Bangladesh &mdash; SDCMMS...
      </div>
    );
  }

  if (!user) {
    return <LoginView onAuthSuccess={handleLoginSuccess} />;
  }

  const allRoles = ['ADMIN', 'FACULTY', 'STUDENT', 'EXAM_OFFICE', 'FINANCE_OFFICER', 'FACILITY_STAFF'];
  const navItems = [
    { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard, roles: allRoles },
    { id: 'admin_hub', label: 'Administration Hub', icon: ShieldCheck, roles: ['ADMIN'] },
    { id: 'courses', label: 'Courses & Materials', icon: BookOpen, roles: ['ADMIN', 'STUDENT', 'FACULTY', 'EXAM_OFFICE'] },
    { id: 'finance', label: 'Finance & Treasury', icon: Wallet, roles: allRoles },
    { id: 'services', label: 'Campus Services Desk', icon: ClipboardCheck, roles: allRoles },
    { id: 'attendance', label: 'Smart Attendance', icon: CalendarCheck2, roles: ['ADMIN', 'FACULTY', 'STUDENT'] },
    { id: 'scheduling', label: 'Room & Lab Booking', icon: Building2, roles: ['ADMIN', 'FACULTY', 'STUDENT', 'FACILITY_STAFF'] },
    { id: 'exams', label: 'Exams & Grades', icon: Award, roles: ['ADMIN', 'FACULTY', 'STUDENT', 'EXAM_OFFICE'] },
    { id: 'maintenance', label: 'Maintenance & Library', icon: Wrench, roles: ['ADMIN', 'FACULTY', 'STUDENT', 'FACILITY_STAFF'] },
    { id: 'notices', label: 'Notices & Audit Log', icon: Bell, roles: allRoles },
    { id: 'directory', label: 'Academic Directory', icon: Users, roles: ['ADMIN', 'FACULTY', 'EXAM_OFFICE', 'FINANCE_OFFICER', 'FACILITY_STAFF'] },
  ].filter((item) => item.roles.includes(user.role));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand-row">
            <img src="/iub-logo.png" alt="IUB" className="sidebar-iub-logo" />
            <div>
              <div className="sidebar-logo-title">SDCMMS</div>
              <div className="sidebar-sub">Independent University, Bangladesh</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-btn ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 700 }}>{user.full_name}</div>
          <div style={{ opacity: 0.72, fontSize: '0.74rem', marginBottom: '0.65rem' }}>
            {user.institutional_id} &bull; {user.department}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <button
              className="btn btn-outline btn-sm"
              style={{ width: '100%' }}
              onClick={() => { setSecMsg(null); setSecOpen(true); }}
            >
              <KeyRound size={14} /> Password &amp; Recovery
            </button>
            <button className="btn btn-outline btn-sm" style={{ width: '100%' }} onClick={handleLogout}>
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ fontWeight: 700, color: 'var(--navy)' }}>
            Independent University, Bangladesh &mdash; Smart Digital Campus Management &amp; Monitoring System
          </div>
          <div className="topbar-meta">
            <span className="role-badge">{user.role.replace(/_/g, ' ')}</span>
          </div>
        </header>

        {emergencyAlerts.map((em) => (
          <div key={em.id} className="emergency-banner">
            <AlertTriangle size={18} />
            <div>
              <strong>EMERGENCY NOTICE: {em.title}</strong> &mdash; {em.content}
            </div>
          </div>
        ))}

        <main className="content-wrap">
          {activeTab === 'dashboard' && <DashboardTab user={user} onNavigate={setActiveTab} />}
          {activeTab === 'admin_hub' && user.role === 'ADMIN' && <AdminControlTab user={user} />}
          {activeTab === 'courses' && <CoursesTab user={user} />}
          {activeTab === 'finance' && <FinanceTab user={user} />}
          {activeTab === 'services' && <CampusServicesTab user={user} />}
          {activeTab === 'attendance' && <AttendanceTab user={user} />}
          {activeTab === 'scheduling' && <SchedulingTab user={user} />}
          {activeTab === 'exams' && <ExamsGradesTab user={user} />}
          {activeTab === 'maintenance' && <MaintenanceLibraryTab user={user} />}
          {activeTab === 'notices' && <NoticesAuditTab user={user} onEmergencyUpdate={fetchMeta} />}
          {activeTab === 'directory' && <StudentsRosterTab user={user} />}
        </main>
      </div>

      {secOpen && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0, 26, 51, 0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem',
          }}
        >
          <div className="panel" style={{ maxWidth: '480px', width: '100%', margin: 0 }}>
            <div className="panel-title">
              <span>Account Password &amp; Recovery Setup</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setSecOpen(false)}>
                <X size={15} />
              </button>
            </div>
            {secMsg && (
              <div className={`alert-box ${secMsg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
                {secMsg.text}
              </div>
            )}
            <form onSubmit={handleSecuritySave}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--navy)', marginBottom: '0.45rem' }}>
                Security Recovery Question ({user.has_security_question ? 'Configured' : 'Not Configured Yet'})
              </div>
              <div className="field">
                <label>Recovery Question</label>
                <input value={secQ} onChange={(e) => setSecQ(e.target.value)} />
              </div>
              <div className="field">
                <label>New Secret Answer (leave blank to keep unchanged)</label>
                <input value={secAns} onChange={(e) => setSecAns(e.target.value)} placeholder="Enter secret answer for Forgot Password" />
              </div>

              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--navy)', margin: '0.75rem 0 0.45rem' }}>
                Change Current Password (Optional)
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Current Password</label>
                  <input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password" />
                </div>
                <div className="field">
                  <label>New Password</label>
                  <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="Min 6 chars" />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                Save Security &amp; Password Settings
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
