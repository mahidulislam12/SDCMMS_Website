import React, { useState } from 'react';
import { ArrowRight, KeyRound, ShieldCheck, ArrowLeft } from 'lucide-react';
import { apiRequest, setStoredToken } from '../api';

const PRESET_QUESTIONS = [
  'What is the name of your childhood city or hometown?',
  'What is your favorite childhood school teacher name?',
  'What is your favorite course code or personal recovery phrase?',
];

export default function LoginView({ onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [instId, setInstId] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [role, setRole] = useState('STUDENT');
  const [secQuestion, setSecQuestion] = useState(PRESET_QUESTIONS[0]);
  const [secAnswer, setSecAnswer] = useState('');

  // Forgot password state
  const [fpStep, setFpStep] = useState('lookup'); // 'lookup' | 'question' | 'admin_code'
  const [fpLookupData, setFpLookupData] = useState(null);
  const [fpAnswer, setFpAnswer] = useState('');
  const [fpCode, setFpCode] = useState('');
  const [fpNewPw, setFpNewPw] = useState('');
  const [fpConfirmPw, setFpConfirmPw] = useState('');
  const [fpNote, setFpNote] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const payload =
        mode === 'login'
          ? await apiRequest('/auth/login/', {
              method: 'POST',
              body: JSON.stringify({ email, password }),
            })
          : await apiRequest('/auth/register/', {
              method: 'POST',
              body: JSON.stringify({
                full_name: fullName,
                official_email: email,
                password,
                institutional_id: instId,
                department,
                role,
                security_question: secAnswer.trim() ? secQuestion : '',
                security_answer: secAnswer.trim(),
              }),
            });
      setStoredToken(payload.token);
      onAuthSuccess(payload.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLookupAccount(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password/lookup/', {
        method: 'POST',
        body: JSON.stringify({ official_email: email, institutional_id: instId }),
      });
      setFpLookupData(res);
      if (res.has_approved_code) {
        setFpStep('admin_code');
        setSuccessMsg('An approved 6-digit Admin Reset Code is active for your account. Enter it below.');
      } else if (res.has_security_question) {
        setFpStep('question');
      } else {
        setFpStep('admin_code');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyQuestionReset(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (fpNewPw !== fpConfirmPw) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password/verify-question/', {
        method: 'POST',
        body: JSON.stringify({
          official_email: email,
          institutional_id: instId,
          security_answer: fpAnswer,
          new_password: fpNewPw,
        }),
      });
      switchMode('login');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestAdminReset() {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password/request-admin/', {
        method: 'POST',
        body: JSON.stringify({
          official_email: email,
          institutional_id: instId,
          reason_note: fpNote || 'Forgot password on Sign-In Portal',
        }),
      });
      setSuccessMsg(res.message);
      setFpLookupData((p) => ({ ...(p || {}), pending_request_code: res.request_code }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRedeemCode(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (fpNewPw !== fpConfirmPw) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password/redeem-code/', {
        method: 'POST',
        body: JSON.stringify({
          official_email: email,
          institutional_id: instId,
          reset_code: fpCode,
          new_password: fpNewPw,
        }),
      });
      switchMode('login');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setSuccessMsg('');
    setPassword('');
    setFullName('');
    setSecAnswer('');
    setFpStep('lookup');
    setFpLookupData(null);
    setFpAnswer('');
    setFpCode('');
    setFpNewPw('');
    setFpConfirmPw('');
    setFpNote('');
    if (nextMode !== 'forgot') {
      setEmail('');
      setInstId('');
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-brand-pane">
        <div>
          <div className="iub-brand-card">
            <img src="/iub-logo.png" alt="Independent University, Bangladesh" className="iub-logo-hero" />
            <div>
              <div className="iub-uni-name">Independent University, Bangladesh</div>
              <div className="iub-uni-sub">Institutional Campus Portal</div>
            </div>
          </div>

          <h1 className="auth-title">
            Smart Digital Campus Management &amp; Monitoring System
          </h1>
          <p className="auth-subtitle">
            A unified university governance platform uniting central administration,
            student billing &amp; payroll finance, academic departments, smart classroom attendance,
            room &amp; lab scheduling, examination control, library &amp; maintenance, and registrar services.
          </p>
        </div>

        <div style={{ fontSize: '0.8rem', opacity: 0.78, marginTop: '2rem' }}>
          &copy; {new Date().getFullYear()} Independent University, Bangladesh &mdash; SDCMMS
        </div>
      </div>

      <div className="auth-form-pane">
        <div className="auth-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.1rem' }}>
            <img src="/iub-logo.png" alt="IUB Logo" style={{ width: '46px', height: 'auto' }} />
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy)' }}>
                Independent University, Bangladesh
              </div>
              <h2 style={{ color: 'var(--navy)', margin: 0, fontSize: '1.35rem' }}>
                {mode === 'login' ? 'Sign In to SDCMMS' : mode === 'register' ? 'Register Campus Account' : 'Recover Forgotten Password'}
              </h2>
            </div>
          </div>

          <p style={{ color: 'var(--muted)', fontSize: '0.88rem', marginBottom: '1.1rem' }}>
            {mode === 'login'
              ? 'Enter your institutional email and password to access the portal.'
              : mode === 'register'
              ? 'Enter your details to register a new institutional account.'
              : 'Verify your institutional email and ID to reset your password via Security Question or Administration Reset Code.'}
          </p>

          {error && <div className="alert-box alert-error">{error}</div>}
          {successMsg && <div className="alert-box alert-success">{successMsg}</div>}

          {mode !== 'forgot' ? (
            <form onSubmit={handleSubmit} autoComplete="off">
              {mode === 'register' && (
                <>
                  <div className="field">
                    <label>Full Name</label>
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter full name"
                      required
                    />
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label>Institutional ID</label>
                      <input
                        value={instId}
                        onChange={(e) => setInstId(e.target.value)}
                        placeholder="Enter ID number"
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Role</label>
                      <select value={role} onChange={(e) => setRole(e.target.value)}>
                        <option value="STUDENT">Student</option>
                        <option value="FACULTY">Faculty</option>
                        <option value="EXAM_OFFICE">Examination Office</option>
                        <option value="FINANCE_OFFICER">Finance &amp; Accounts Office</option>
                        <option value="FACILITY_STAFF">Facility &amp; Library Staff</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>Department</label>
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Enter department"
                      required
                    />
                  </div>
                </>
              )}

              <div className="field">
                <label>Institutional Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter institutional email"
                  autoComplete="off"
                  required
                />
              </div>

              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label>Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      style={{ background: 'none', border: 'none', color: 'var(--navy)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="new-password"
                  required
                />
              </div>

              {mode === 'register' && (
                <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', marginBottom: '0.85rem' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy)', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <ShieldCheck size={14} /> Password Recovery Setup (Recommended)
                  </div>
                  <div className="field">
                    <label>Security Recovery Question</label>
                    <select value={secQuestion} onChange={(e) => setSecQuestion(e.target.value)}>
                      {PRESET_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
                    </select>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Your Secret Answer (for Forgot Password)</label>
                    <input
                      value={secAnswer}
                      onChange={(e) => setSecAnswer(e.target.value)}
                      placeholder="Enter memorable answer"
                      required
                    />
                  </div>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '0.35rem' }} disabled={loading}>
                {loading ? 'Processing...' : mode === 'login' ? 'Sign In' : 'Create Account'}
                <ArrowRight size={16} />
              </button>
            </form>
          ) : (
            <div>
              {fpStep === 'lookup' && (
                <form onSubmit={handleLookupAccount} autoComplete="off">
                  <div className="field">
                    <label>Registered Institutional Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter institutional email"
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Registered Institutional ID</label>
                    <input
                      value={instId}
                      onChange={(e) => setInstId(e.target.value)}
                      placeholder="Enter your Student / Faculty / Staff ID"
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                    {loading ? 'Verifying...' : 'Verify Account'} <ArrowRight size={16} />
                  </button>
                </form>
              )}

              {fpStep === 'question' && fpLookupData && (
                <div>
                  <div style={{ padding: '0.7rem', background: 'var(--navy-soft)', borderRadius: '8px', marginBottom: '0.85rem', fontSize: '0.84rem' }}>
                    <strong>Security Question:</strong>
                    <div style={{ color: 'var(--navy)', marginTop: '0.2rem' }}>{fpLookupData.security_question}</div>
                  </div>
                  <form onSubmit={handleVerifyQuestionReset}>
                    <div className="field">
                      <label>Your Secret Answer</label>
                      <input value={fpAnswer} onChange={(e) => setFpAnswer(e.target.value)} placeholder="Enter secret answer" required />
                    </div>
                    <div className="form-grid">
                      <div className="field">
                        <label>New Password</label>
                        <input type="password" value={fpNewPw} onChange={(e) => setFpNewPw(e.target.value)} placeholder="Min 6 chars" required />
                      </div>
                      <div className="field">
                        <label>Confirm New Password</label>
                        <input type="password" value={fpConfirmPw} onChange={(e) => setFpConfirmPw(e.target.value)} placeholder="Repeat password" required />
                      </div>
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                      <KeyRound size={15} /> Reset Password Now
                    </button>
                  </form>
                  <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setFpStep('admin_code')}
                      style={{ background: 'none', border: 'none', color: 'var(--navy)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Forgot your secret answer? Request CITS Admin Reset Code instead
                    </button>
                  </div>
                </div>
              )}

              {fpStep === 'admin_code' && (
                <div>
                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', marginBottom: '0.9rem' }}>
                    <strong style={{ fontSize: '0.84rem', color: 'var(--navy)' }}>Step A: Request 6-Digit Reset Code from Central Administration</strong>
                    <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0.25rem 0 0.5rem' }}>
                      Submit a verified ticket to Central Administration (<code>admin@iub.edu.bd</code>). Once approved, enter the 6-digit code below.
                    </p>
                    <div className="field" style={{ marginBottom: '0.5rem' }}>
                      <input
                        value={fpNote}
                        onChange={(e) => setFpNote(e.target.value)}
                        placeholder="Optional note (e.g. lost password, CSE student)"
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleRequestAdminReset}
                      disabled={loading}
                    >
                      {fpLookupData?.pending_request_code
                        ? `Request Pending: ${fpLookupData.pending_request_code}`
                        : 'Submit Reset Request to Administration'}
                    </button>
                  </div>

                  <form onSubmit={handleRedeemCode}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--navy)', marginBottom: '0.45rem' }}>
                      Step B: Enter Approved 6-Digit Reset Code
                    </div>
                    <div className="field">
                      <label>6-Digit Reset Code (from Admin)</label>
                      <input value={fpCode} onChange={(e) => setFpCode(e.target.value)} placeholder="e.g. 482910" required />
                    </div>
                    <div className="form-grid">
                      <div className="field">
                        <label>New Password</label>
                        <input type="password" value={fpNewPw} onChange={(e) => setFpNewPw(e.target.value)} placeholder="Min 6 chars" required />
                      </div>
                      <div className="field">
                        <label>Confirm Password</label>
                        <input type="password" value={fpConfirmPw} onChange={(e) => setFpConfirmPw(e.target.value)} placeholder="Repeat password" required />
                      </div>
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                      <KeyRound size={15} /> Verify Code &amp; Update Password
                    </button>
                  </form>
                </div>
              )}

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="btn btn-outline btn-sm"
                style={{ width: '100%', marginTop: '0.85rem' }}
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
            </div>
          )}

          {mode !== 'forgot' && (
            <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.86rem', color: 'var(--muted)' }}>
              {mode === 'login' ? (
                <>
                  Need an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    style={{ background: 'none', border: 'none', color: 'var(--navy)', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Register here
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    style={{ background: 'none', border: 'none', color: 'var(--navy)', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Sign in here
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
