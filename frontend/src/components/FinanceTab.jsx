import React, { useEffect, useState } from 'react';
import {
  Wallet, Receipt, CreditCard, CheckCircle2, BadgePercent, FileSpreadsheet, XCircle,
} from 'lucide-react';
import { apiRequest } from '../api';

export default function FinanceTab({ user }) {
  const isFinanceAdmin = ['ADMIN', 'FINANCE_OFFICER'].includes(user.role);
  const [subTab, setSubTab] = useState(isFinanceAdmin || user.role === 'STUDENT' ? 'invoices' : 'expenses');
  const [overview, setOverview] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [students, setStudents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [msg, setMsg] = useState(null);

  // Create student invoice form
  const [invStudentId, setInvStudentId] = useState('');
  const [invCategory, setInvCategory] = useState('TUITION');
  const [invAmount, setInvAmount] = useState('15000');
  const [invDesc, setInvDesc] = useState('');

  // Expense / Payroll voucher form
  const [expDeptId, setExpDeptId] = useState('');
  const [expType, setExpType] = useState('FACULTY_PAYROLL');
  const [expPayee, setExpPayee] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  async function loadAll() {
    try {
      const reqs = [
        apiRequest('/finance/overview/'),
        apiRequest('/finance/invoices/'),
      ];
      if (user.role !== 'STUDENT') {
        reqs.push(apiRequest('/finance/expenses/'));
      }
      if (isFinanceAdmin) {
        reqs.push(apiRequest('/users/?role=STUDENT'));
        reqs.push(apiRequest('/admin/departments/'));
      } else if (user.role !== 'STUDENT') {
        reqs.push(apiRequest('/admin/departments/'));
      }

      const res = await Promise.all(reqs);
      setOverview(res[0]);
      setInvoices(res[1].invoices || []);

      if (user.role !== 'STUDENT') {
        setExpenses(res[2]?.expenses || []);
        if (isFinanceAdmin) {
          const stus = res[3]?.users || [];
          const depts = res[4]?.departments || [];
          setStudents(stus);
          setDepartments(depts);
          if (stus.length && !invStudentId) setInvStudentId(stus[0].id);
          if (depts.length && !expDeptId) setExpDeptId(depts[0].id);
        } else {
          const depts = res[3]?.departments || [];
          setDepartments(depts);
          if (depts.length && !expDeptId) setExpDeptId(depts[0].id);
        }
      }
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleBatchTuition() {
    setMsg(null);
    try {
      const r = await apiRequest('/finance/invoices/', {
        method: 'POST',
        body: JSON.stringify({ action: 'BATCH_TUITION', semester: 'Current Term' }),
      });
      setMsg({ type: 'success', text: `Generated semester tuition invoices for ${r.issued_count} unbilled student(s).` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleCreateInvoice(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await apiRequest('/finance/invoices/', {
        method: 'POST',
        body: JSON.stringify({
          student_id: invStudentId,
          category: invCategory,
          gross_amount: Number(invAmount),
          description: invDesc || `${invCategory} Fee Charge`,
        }),
      });
      setMsg({ type: 'success', text: `Issued invoice ${r.invoice.invoice_no} for BDT ${r.invoice.gross_amount.toLocaleString()}.` });
      setInvDesc('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handlePayInvoice(inv) {
    const raw = window.prompt(
      `Enter payment amount in BDT for ${inv.invoice_no} (Remaining due: BDT ${inv.balance_due}):`,
      String(inv.balance_due),
    );
    if (!raw) return;
    setMsg(null);
    try {
      const r = await apiRequest(`/finance/invoices/${inv.id}/`, {
        method: 'POST',
        body: JSON.stringify({ action: 'PAY', amount: Number(raw) }),
      });
      setMsg({ type: 'success', text: `Payment recorded! Receipt ref: ${r.invoice.payment_reference} (Status: ${r.invoice.status}).` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleWaiveInvoice(inv) {
    const raw = window.prompt(`Enter scholarship/waiver amount in BDT for ${inv.invoice_no} (Gross: BDT ${inv.gross_amount}):`);
    if (raw === null || raw.trim() === '') return;
    setMsg(null);
    try {
      const r = await apiRequest(`/finance/invoices/${inv.id}/`, {
        method: 'POST',
        body: JSON.stringify({ action: 'WAIVE', waiver_amount: Number(raw) }),
      });
      setMsg({ type: 'success', text: `Applied BDT ${r.invoice.waiver_amount.toLocaleString()} waiver on ${inv.invoice_no}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleCreateExpense(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await apiRequest('/finance/expenses/', {
        method: 'POST',
        body: JSON.stringify({
          department_id: expDeptId || null,
          expense_type: expType,
          payee_or_vendor: expPayee,
          amount: Number(expAmount),
          description: expDesc,
        }),
      });
      setMsg({ type: 'success', text: `Voucher ${r.expense.voucher_no} submitted for approval (BDT ${r.expense.amount.toLocaleString()}).` });
      setExpPayee('');
      setExpAmount('');
      setExpDesc('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function handleExpenseDecision(expId, decision) {
    setMsg(null);
    try {
      const r = await apiRequest(`/finance/expenses/${expId}/`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setMsg({ type: 'success', text: `Voucher ${r.expense.voucher_no} marked ${r.expense.status}.` });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const s = overview?.summary || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>University Finance, Tuition Billing &amp; Payroll Treasury</h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
            Student fee ledger, scholarship waivers, departmental budgets, and faculty/staff payroll control
          </p>
        </div>
        {user.role !== 'STUDENT' && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {isFinanceAdmin && (
              <button className={`btn ${subTab === 'invoices' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubTab('invoices')}>
                <Receipt size={16} /> Student Tuition &amp; Fees ({invoices.length})
              </button>
            )}
            <button className={`btn ${subTab === 'expenses' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSubTab('expenses')}>
              <FileSpreadsheet size={16} /> Payroll &amp; Dept Expenses ({expenses.length})
            </button>
          </div>
        )}
      </div>

      {msg && (
        <div className={`alert-box ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {overview?.scope === 'TREASURY' && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Tuition Collected</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>BDT {(s.total_collected || 0).toLocaleString()}</div>
            </div>
            <div className="kpi-icon"><Wallet size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Pending Receivables</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem', color: s.total_receivable > 0 ? 'var(--warn)' : 'var(--navy)' }}>
                BDT {(s.total_receivable || 0).toLocaleString()}
              </div>
            </div>
            <div className="kpi-icon"><Receipt size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Disbursed Payroll &amp; Opex</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>BDT {(s.disbursed_expenses || 0).toLocaleString()}</div>
            </div>
            <div className="kpi-icon"><FileSpreadsheet size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Pending Voucher Approvals</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>BDT {(s.pending_commitments || 0).toLocaleString()}</div>
            </div>
            <div className="kpi-icon"><CheckCircle2 size={22} /></div>
          </div>
        </div>
      )}

      {overview?.scope === 'STUDENT' && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Financial Clearance</div>
              <div className="kpi-value" style={{ fontSize: '1.25rem', color: s.is_financially_cleared ? 'var(--success)' : 'var(--danger)' }}>
                {s.is_financially_cleared ? 'CLEARED FOR EXAMS' : 'DUES PENDING'}
              </div>
            </div>
            <div className="kpi-icon"><CheckCircle2 size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Total Billed (Net)</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>BDT {((s.total_billed || 0) - (s.total_waived || 0)).toLocaleString()}</div>
            </div>
            <div className="kpi-icon"><Receipt size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Total Paid</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem', color: 'var(--success)' }}>BDT {(s.total_paid || 0).toLocaleString()}</div>
            </div>
            <div className="kpi-icon"><CreditCard size={22} /></div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Outstanding Balance</div>
              <div className="kpi-value" style={{ fontSize: '1.3rem', color: s.balance_due > 0 ? 'var(--danger)' : 'var(--navy)' }}>
                BDT {(s.balance_due || 0).toLocaleString()}
              </div>
            </div>
            <div className="kpi-icon"><Wallet size={22} /></div>
          </div>
        </div>
      )}

      {subTab === 'invoices' && (isFinanceAdmin || user.role === 'STUDENT') && (
        <>
          {isFinanceAdmin && (
            <div className="panel">
              <div className="panel-title">
                <span>Issue Student Fee Invoice or Generate Semester Tuition Batch</span>
                <button type="button" className="btn btn-gold btn-sm" onClick={handleBatchTuition}>
                  Batch-Generate Semester Tuition
                </button>
              </div>
              <form onSubmit={handleCreateInvoice} className="form-grid" style={{ alignItems: 'end' }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Student Account</label>
                  <select value={invStudentId} onChange={(e) => setInvStudentId(e.target.value)}>
                    {students.length === 0 ? (
                      <option value="">No registered student accounts yet</option>
                    ) : (
                      students.map((st) => <option key={st.id} value={st.id}>{st.institutional_id} &mdash; {st.full_name}</option>)
                    )}
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Fee Category</label>
                  <select value={invCategory} onChange={(e) => setInvCategory(e.target.value)}>
                    <option value="TUITION">Semester Tuition Fee</option>
                    <option value="EXAM_FEE">Examination Fee</option>
                    <option value="LAB_FEE">Laboratory Fee</option>
                    <option value="HOSTEL_TRANSPORT">Hostel &amp; Shuttle Pass</option>
                    <option value="LIBRARY_FINE">Library Fine</option>
                    <option value="OTHER">Administrative Fee</option>
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Amount (BDT)</label>
                  <input type="number" min="1" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} required />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Description</label>
                  <input value={invDesc} onChange={(e) => setInvDesc(e.target.value)} placeholder="Semester charge particulars" />
                </div>
                <button type="submit" className="btn btn-primary" disabled={!students.length}>Issue Invoice</button>
              </form>
            </div>
          )}

          <div className="panel">
            <div className="panel-title"><span>Student Fee Invoices &amp; Payment Receipts</span><Receipt size={18} /></div>
            {invoices.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>No student fee invoices recorded yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th>Student</th>
                      <th>Category &amp; Particulars</th>
                      <th>Gross</th>
                      <th>Waiver</th>
                      <th>Paid</th>
                      <th>Balance Due</th>
                      <th>Status &amp; Ref</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td><strong>{inv.invoice_no}</strong></td>
                        <td>
                          <div><strong>{inv.student_code}</strong></div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{inv.student_name}</div>
                        </td>
                        <td>
                          <div><span className="badge badge-info">{inv.category}</span></div>
                          <div style={{ fontSize: '0.78rem', marginTop: '0.2rem' }}>{inv.description}</div>
                        </td>
                        <td>BDT {inv.gross_amount.toLocaleString()}</td>
                        <td>BDT {inv.waiver_amount.toLocaleString()}</td>
                        <td>BDT {inv.paid_amount.toLocaleString()}</td>
                        <td><strong>BDT {inv.balance_due.toLocaleString()}</strong></td>
                        <td>
                          <span className={`badge ${inv.status === 'PAID' || inv.status === 'WAIVED' ? 'badge-success' : inv.status === 'PARTIAL' ? 'badge-gold' : 'badge-danger'}`}>
                            {inv.status}
                          </span>
                          {inv.payment_reference && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.15rem' }}>{inv.payment_reference}</div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {inv.balance_due > 0 && (
                              <button className="btn btn-primary btn-sm" onClick={() => handlePayInvoice(inv)}>
                                <CreditCard size={13} /> Record Pay
                              </button>
                            )}
                            {isFinanceAdmin && (
                              <button className="btn btn-outline btn-sm" onClick={() => handleWaiveInvoice(inv)}>
                                <BadgePercent size={13} /> Waiver
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {subTab === 'expenses' && user.role !== 'STUDENT' && (
        <>
          <div className="panel">
            <div className="panel-title"><span>Submit Payroll Voucher or Department Expense Requisition</span><FileSpreadsheet size={18} /></div>
            <form onSubmit={handleCreateExpense}>
              <div className="form-grid">
                <div className="field">
                  <label>Department</label>
                  <select value={expDeptId} onChange={(e) => setExpDeptId(e.target.value)}>
                    <option value="">Central Administration</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.code} &mdash; {d.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Voucher Category</label>
                  <select value={expType} onChange={(e) => setExpType(e.target.value)}>
                    <option value="FACULTY_PAYROLL">Faculty Monthly Payroll</option>
                    <option value="STAFF_PAYROLL">Admin &amp; Staff Payroll</option>
                    <option value="LAB_EQUIPMENT">Lab &amp; IT Equipment</option>
                    <option value="MAINTENANCE_OPEX">Maintenance &amp; Repairs</option>
                    <option value="UTILITIES">Campus Utilities &amp; Power</option>
                    <option value="SCHOLARSHIP_GRANT">Institutional Scholarship Fund</option>
                    <option value="ACADEMIC_EVENT">Academic Seminar / Event</option>
                  </select>
                </div>
                <div className="field">
                  <label>Payee / Vendor / Office</label>
                  <input value={expPayee} onChange={(e) => setExpPayee(e.target.value)} placeholder="Department / Payee name" required />
                </div>
                <div className="field">
                  <label>Amount (BDT)</label>
                  <input type="number" min="1" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="50000" required />
                </div>
              </div>
              <div className="field">
                <label>Purpose &amp; Budget Justification</label>
                <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Enter fiscal voucher purpose..." required />
              </div>
              <button type="submit" className="btn btn-primary">Submit Financial Voucher</button>
            </form>
          </div>

          <div className="panel">
            <div className="panel-title"><span>University Payroll &amp; Budget Expenditure Ledger</span></div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Voucher #</th>
                    <th>Department &amp; Type</th>
                    <th>Payee &amp; Purpose</th>
                    <th>Amount</th>
                    <th>Status</th>
                    {isFinanceAdmin && <th>Governance Approval</th>}
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((ex) => (
                    <tr key={ex.id}>
                      <td><strong>{ex.voucher_no}</strong></td>
                      <td>
                        <strong>{ex.department_code}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{ex.expense_type}</div>
                      </td>
                      <td>
                        <div><strong>{ex.payee_or_vendor}</strong></div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{ex.description}</div>
                      </td>
                      <td><strong>BDT {ex.amount.toLocaleString()}</strong></td>
                      <td>
                        <span className={`badge ${ex.status === 'DISBURSED' ? 'badge-success' : ex.status === 'REJECTED' ? 'badge-danger' : 'badge-warn'}`}>
                          {ex.status}
                        </span>
                      </td>
                      {isFinanceAdmin && (
                        <td>
                          {['PENDING', 'APPROVED'].includes(ex.status) && (
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                              {ex.status === 'PENDING' && (
                                <button className="btn btn-outline btn-sm" onClick={() => handleExpenseDecision(ex.id, 'APPROVE')}>
                                  Approve
                                </button>
                              )}
                              <button className="btn btn-primary btn-sm" onClick={() => handleExpenseDecision(ex.id, 'DISBURSE')}>
                                <CheckCircle2 size={13} /> Disburse
                              </button>
                              <button className="btn btn-danger btn-sm" onClick={() => handleExpenseDecision(ex.id, 'REJECT')}>
                                <XCircle size={13} />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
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
