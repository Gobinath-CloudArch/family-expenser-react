import React, { useState, useContext, useEffect } from 'react';
import { GlobalProvider, GlobalContext, getLocalISOTime, encryptData, decryptData } from './context/GlobalState';
import Login from './components/Login';
import './App.css';

const MENUS = [
  ['home','🏠','Home'],['overview','⌂','Overview'],['records','▤','Records'],
  ['savings','🌱','Savings'],['loans','🏦','Loans'],['analyzer','📈','Analyzer'],
  ['budget','🎯','Budget'],['vehicle','🚗','Vehicle'],['reminders','🔔','Reminders'],
  ['vault','📁','Doc Vault'],['passwords','🔑','Pass Vault'],['statements','📥','Sync/Export'],
  ['settings','⚙','Settings']
];

const calcEmi = (p, d, ar, tm, mode, fee) => {
  const f = Math.max(0, (Number(p) || 0) - (Number(d) || 0));
  const n = Math.max(1, parseInt(tm) || 1);
  const r = mode === 'NO_COST' ? 0 : ((Number(ar) || 0) / 100) / 12;
  const m = r > 0 ? Math.round((f * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1)) : Math.round(f / n);
  return { financed: f, n, r, monthlyEmi: m, totalInterest: Math.max(0, m * n - f), totalPayable: m * n + (Number(fee) || 0) };
};

function Workspace() {
  const ctx = useContext(GlobalContext);
  const { user, logoutUser, theme, setTheme, privacyMode, togglePrivacy, syncing, syncFromCloud,
    ledger, upsertLedgerRecord, deleteLedgerRecord, reminders, upsertReminder, deleteReminder,
    budgets, saveBudget, users, addUser, removeUser, changeUserPassword, docs, addDoc,
    passwords, addPassword, deletePassword, expCategories, incCategories, addCustomCategory } = ctx;

  const [view, setView] = useState('home');
  const [clock, setClock] = useState(new Date());
  const [search, setSearch] = useState('');
  const [monthA, setMonthA] = useState(() => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [monthB, setMonthB] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });

  // Modals State
  const [txModal, setTxModal] = useState(null);
  const [loanModal, setLoanModal] = useState(null);
  const [emiModal, setEmiModal] = useState(null);
  const [emiSched, setEmiSched] = useState(null);
  const [svModal, setSvModal] = useState(null);
  const [svYoY, setSvYoY] = useState(null);
  const [svFuture, setSvFuture] = useState(0);
  const [remModal, setRemModal] = useState(false);
  const [budModal, setBudModal] = useState(false);
  const [docFolder, setDocFolder] = useState(null);
  const [viewImg, setViewImg] = useState(null);
  const [shownPass, setShownPass] = useState({});

  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t); }, []);

  if (!user) return <Login />;

  const blur = privacyMode ? 'blurred' : '';
  const fmt = (n) => <span className={blur}>₹{Number(n || 0).toLocaleString('en-IN')}</span>;
  const stdLedger = ledger.filter(t => !['ACTIVE_LOAN', 'ACTIVE_SAVING', 'EMI_LOAN'].includes(t.type));
  const activeLoans = ledger.filter(t => t.type === 'ACTIVE_LOAN');
  const emiLoans = ledger.filter(t => t.type === 'EMI_LOAN');
  const activeSavings = ledger.filter(t => t.type === 'ACTIVE_SAVING');
  const isAdmin = String(user.id || user.name || '').toLowerCase().includes('gobinath');

  // Voice Assistant
  const startVoice = () => {
    const WS = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!WS) return alert('Voice recognition requires Chrome or Edge.');
    const rec = new WS(); rec.lang = 'en-IN';
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript, l = text.toLowerCase();
      const type = /credit|income|salary|received|repay/.test(l) ? 'CREDIT' : 'DEBIT';
      const am = l.match(/([\d,]+(?:\.\d+)?)/);
      setTxModal({ id: '', date: getLocalISOTime(), type, category: type === 'CREDIT' ? incCategories[0] : expCategories[0], method: 'UPI', desc: text, amount: am ? am[1].replace(/,/g, '') : '', user: user.name, notes: 'Voice Entry', customCat: '', linkAccount: '' });
    };
    rec.start();
  };

  // Save Transaction + Two-Way Sync + Custom Category
  const handleSaveTx = async (e) => {
    e.preventDefault();
    let cat = txModal.category;
    if ((cat === 'Other Expense' || cat === 'Other Income') && txModal.customCat?.trim()) cat = addCustomCategory(txModal.type, txModal.customCat);
    const amt = Number(txModal.amount) || 0;
    const rec = { id: txModal.id || 'tx_' + Date.now(), date: txModal.date, type: txModal.type, category: cat, method: txModal.method, desc: txModal.desc, notes: txModal.notes || '', amount: amt, user: txModal.user || user.name };
    await upsertLedgerRecord(rec, Boolean(txModal.id));

    if (!txModal.id && txModal.linkAccount?.includes('::')) {
      const [kind, lid] = txModal.linkAccount.split('::');
      const target = ledger.find(x => String(x.id) === String(lid));
      if (target) {
        let n = {}; try { n = JSON.parse(target.notes || '{}'); } catch {}
        if (kind === 'LOAN') n.paid = (Number(n.paid) || 0) + amt;
        if (kind === 'EMI') n.paidCount = Math.min(parseInt(n.tenure) || 12, (parseInt(n.paidCount) || 0) + 1);
        if (kind === 'SAVING') n.saved = (Number(n.saved) || 0) + amt;
        await upsertLedgerRecord({ ...target, notes: JSON.stringify(n) }, true);
      }
    }
    setTxModal(null);
  };

  // Render Active View
  const renderView = () => {
    if (view === 'home') {
      const pendingRems = reminders.filter(r => String(r.status || 'Pending').toLowerCase() === 'pending').slice(0, 4);
      return (
        <>
          <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <h2 style={{ fontSize: 26 }}>Welcome, {user.name}!</h2>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>Enterprise Family Finance Workspace</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{clock.toLocaleTimeString('en-IN')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--primary)', fontWeight: 700 }}>{clock.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
            </div>
          </div>
          <div className="panel">
            <h3 style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>🔔 UPCOMING REMINDERS</h3>
            {pendingRems.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>No pending reminders.</p> :
              <div className="quick-grid">{pendingRems.map(r => (
                <div key={r.id} className="quick-tile" style={{ textAlign: 'left', padding: 14 }}>
                  <span className="badge warn">{r.type}</span>
                  <div style={{ fontWeight: 700, marginTop: 8 }}>{r.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{(r.date || '').replace('T', ' ')} • {r.amount ? fmt(r.amount) : '-'}</div>
                </div>
              ))}</div>}
          </div>
          <div className="quick-grid">
            <div className="quick-tile" onClick={() => setTxModal({ id: '', date: getLocalISOTime(), type: 'DEBIT', category: expCategories[0], method: 'UPI', desc: '', amount: '', user: user.name, notes: '', customCat: '', linkAccount: '' })}><div style={{ fontSize: 28 }}>💸</div><h4>Add Expense</h4></div>
            <div className="quick-tile" onClick={() => setTxModal({ id: '', date: getLocalISOTime(), type: 'CREDIT', category: incCategories[0], method: 'UPI', desc: '', amount: '', user: user.name, notes: '', customCat: '', linkAccount: '' })}><div style={{ fontSize: 28 }}>💰</div><h4>Add Income</h4></div>
            <div className="quick-tile" onClick={() => setView('savings')}><div style={{ fontSize: 28 }}>🌱</div><h4>Savings & Post Office</h4></div>
            <div className="quick-tile" onClick={() => setView('loans')}><div style={{ fontSize: 28 }}>🏦</div><h4>Loans & EMIs</h4></div>
          </div>
        </>
      );
    }

    if (view === 'overview') {
      let inc = 0, exp = 0, ccS = 0, ccP = 0, lR = 0;
      stdLedger.forEach(t => {
        if (t.type === 'CREDIT') { if ((t.category || '').includes('Loan')) lR += Number(t.amount || 0); else if (!(t.category || '').includes('Proxy')) inc += Number(t.amount || 0); }
        else if (t.type === 'DEBIT') { if (!(t.category || '').includes('Proxy') && !(t.category || '').includes('Loan') && t.category !== 'Credit Card Bill') exp += Number(t.amount || 0); if (t.method === 'Credit Card') ccS += Number(t.amount || 0); if (t.category === 'Credit Card Bill') ccP += Number(t.amount || 0); }
      });
      return (
        <>
          <div className="kpi-grid">
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>NET BALANCE</div><div className="kpi-val">{fmt((inc + lR) - (exp + ccP))}</div></div>
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>ACTUAL INCOME</div><div className="kpi-val" style={{ color: 'var(--green)' }}>{fmt(inc)}</div></div>
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>ACTUAL EXPENSE</div><div className="kpi-val" style={{ color: 'var(--red)' }}>{fmt(exp)}</div></div>
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>LOANS</div><div className="kpi-val" style={{ color: '#a55eea' }}>{fmt(lR)}</div></div>
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>CC SPENT</div><div className="kpi-val" style={{ color: 'var(--warn)' }}>{fmt(ccS)}</div></div>
            <div className="panel" style={{ margin: 0 }}><div style={{ fontSize: 11, color: 'var(--muted)' }}>CC PAID</div><div className="kpi-val" style={{ color: 'var(--primary)' }}>{fmt(ccP)}</div></div>
          </div>
          <div className="panel">
            <div className="panel-head"><h3>Recent 5 Transactions</h3></div>
            <div className="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th>Amount</th></tr></thead><tbody>
              {stdLedger.slice(0, 5).map(t => (<tr key={t.id}><td>{(t.date || '').replace('T', ' ')}</td><td><span className={`badge ${t.type.toLowerCase()}`}>{t.type}</span></td><td>{t.category}</td><td>{t.desc}</td><td style={{ fontWeight: 700, color: t.type === 'CREDIT' ? 'var(--green)' : 'var(--red)' }}>{t.type === 'CREDIT' ? '+' : '-'}{fmt(t.amount)}</td></tr>))}
            </tbody></table></div>
          </div>
        </>
      );
    }

    if (view === 'records') {
      const q = search.toLowerCase();
      const filtered = stdLedger.filter(t => (t.desc || '').toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q) || String(t.amount).includes(q));
      return (
        <div className="panel">
          <div style={{ marginBottom: 14 }}><input className="input-field" placeholder="Search by description, category, or amount..." value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th>Amount</th><th>Actions</th></tr></thead><tbody>
            {filtered.map(t => (
              <tr key={t.id}>
                <td>{(t.date || '').replace('T', ' ')}</td><td><span className={`badge ${t.type.toLowerCase()}`}>{t.type}</span></td>
                <td>{t.category}</td><td>{t.desc}</td>
                <td style={{ fontWeight: 700, color: t.type === 'CREDIT' ? 'var(--green)' : 'var(--red)' }}>{t.type === 'CREDIT' ? '+' : '-'}{fmt(t.amount)}</td>
                <td>
                  <button className="btn" style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }} onClick={() => setTxModal({ ...t, customCat: '', linkAccount: '' })}>✎</button>
                  <button className="btn danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => window.confirm('Delete?') && deleteLedgerRecord(t.id)}>🗑</button>
                </td>
              </tr>
            ))}
          </tbody></table></div>
        </div>
      );
    }

    if (view === 'savings') {
      let tTarget = 0, tSaved = 0;
      return (
        <>
          <div className="panel">
            <div className="panel-head"><h3>🌱 Active Savings & Post Office Portfolios</h3><button className="btn primary" onClick={() => setSvModal({ id: '', name: '', category: 'Post Office Saving', rate: '8.2', target: '', saved: '0', monthly: '', interest: '0', startDate: '', endDate: '' })}>+ Add Savings</button></div>
            {activeSavings.map(sv => {
              let n = {}; try { n = JSON.parse(sv.notes || '{}'); } catch {}
              const tg = Number(sv.amount || 0), sd = Number(n.saved || 0), rt = Number(n.rate || 0), days = n.startDate ? Math.max(0, Math.round((new Date() - new Date(n.startDate)) / 86400000)) : 0;
              const autoInt = Math.round(sd * (rt / 100) * (days / 365.25)), intr = Number(n.interest) > 0 ? Number(n.interest) : autoInt;
              const pct = tg > 0 ? Math.min(100, Math.round((sd / tg) * 100)) : 0;
              tTarget += tg; tSaved += sd;
              return (
                <div key={sv.id} className="panel" style={{ borderColor: 'var(--primary)', background: 'rgba(255,255,255,0.02)' }}>
                  <div className="panel-head">
                    <h4>{sv.desc} <span className="badge primary">{sv.category}</span></h4>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn primary" style={{ padding: '5px 10px', fontSize: 11 }} onClick={async () => {
                        const amt = Number(window.prompt(`Deposit amount (₹) for ${sv.desc}:`, n.monthly || 1000));
                        if (!amt || amt <= 0) return;
                        await upsertLedgerRecord({ ...sv, notes: JSON.stringify({ ...n, saved: sd + amt }) }, true);
                        await upsertLedgerRecord({ id: 'tx_sv_' + Date.now(), date: getLocalISOTime(), type: 'DEBIT', category: sv.category, method: 'UPI', desc: `Deposit - ${sv.desc}`, notes: 'Synced with Savings', amount: amt, user: user.name }, false);
                      }}>+ Deposit</button>
                      <button className="btn" style={{ padding: '5px 10px', fontSize: 11, borderColor: 'var(--warn)', color: 'var(--warn)' }} onClick={() => { setSvFuture(0); setSvYoY(sv); }}>📅 Year-on-Year</button>
                      <button className="btn" style={{ padding: '5px 8px', fontSize: 11 }} onClick={() => setSvModal({ id: sv.id, name: sv.desc, category: sv.category, target: sv.amount, ...n })}>✎</button>
                      <button className="btn danger" style={{ padding: '5px 8px', fontSize: 11 }} onClick={() => window.confirm('Delete?') && deleteLedgerRecord(sv.id)}>🗑</button>
                    </div>
                  </div>
                  <div className="kpi-grid" style={{ marginBottom: 10 }}>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>TARGET</div><div style={{ fontWeight: 800, color: 'var(--primary)' }}>{fmt(tg)}</div></div>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>SAVED</div><div style={{ fontWeight: 800, color: 'var(--green)' }}>{fmt(sd)}</div></div>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>INTEREST ({rt}%)</div><div style={{ fontWeight: 800, color: 'var(--warn)' }}>{fmt(intr)}</div></div>
                  </div>
                  <div className="bar-bg"><div className="bar-fill" style={{ width: `${pct}%`, background: 'var(--primary)' }} /></div>
                </div>
              );
            })}
            {activeSavings.length === 0 && <p style={{ color: 'var(--muted)' }}>No savings accounts yet. Total: {fmt(tSaved)} / {fmt(tTarget)}</p>}
          </div>
        </>
      );
    }

    if (view === 'loans') {
      return (
        <>
          <div className="panel">
            <div className="panel-head"><h3>🏦 Active Loan Portfolios</h3><button className="btn primary" onClick={() => setLoanModal({ id: '', name: '', category: 'Gold Loan', total: '', paid: '0', rate: '', emi: '', interestPaid: '0', startDate: '', endDate: '' })}>+ Add Loan</button></div>
            {activeLoans.map(al => {
              let n = {}; try { n = JSON.parse(al.notes || '{}'); } catch {}
              const p = Number(al.amount || 0), pd = Number(n.paid || 0), pn = Math.max(0, p - pd), pct = p > 0 ? Math.min(100, Math.round((pd / p) * 100)) : 0;
              return (
                <div key={al.id} className="panel" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <div className="panel-head"><h4>{al.desc} <span className="badge primary">{al.category}</span></h4><div><button className="btn" style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }} onClick={() => setLoanModal({ id: al.id, name: al.desc, category: al.category, total: al.amount, ...n })}>✎</button><button className="btn danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => window.confirm('Delete?') && deleteLedgerRecord(al.id)}>🗑</button></div></div>
                  <div className="kpi-grid" style={{ marginBottom: 8 }}>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>PRINCIPAL</div><strong>{fmt(p)}</strong></div>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>PAID</div><strong style={{ color: 'var(--green)' }}>{fmt(pd)}</strong></div>
                    <div><div style={{ fontSize: 10, color: 'var(--muted)' }}>OUTSTANDING</div><strong style={{ color: 'var(--red)' }}>{fmt(pn)}</strong></div>
                  </div>
                  <div className="bar-bg"><div className="bar-fill" style={{ width: `${pct}%`, background: 'var(--green)' }} /></div>
                </div>
              );
            })}
          </div>

          <div className="panel" style={{ borderColor: 'var(--primary)' }}>
            <div className="panel-head">
              <h3>💳 EMI Loans (Appliances, Electronics & Cards)</h3>
              <button className="btn primary" onClick={() => setEmiModal({ id: '', name: '', category: 'Appliances', mode: 'NO_COST', rate: '0', principal: '', down: '0', tenure: '6', paidCount: '0', lender: '', fee: '0', startDate: new Date().toISOString().split('T')[0], dueDay: '5' })}>+ Add EMI Loan</button>
            </div>
            {emiLoans.map(em => {
              let n = {}; try { n = JSON.parse(em.notes || '{}'); } catch {}
              const m = calcEmi(em.amount, n.down, n.rate, n.tenure, n.mode, n.fee);
              const pc = Math.min(m.n, parseInt(n.paidCount) || 0), rc = m.n - pc;
              return (
                <div key={em.id} className="panel" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <div className="panel-head">
                    <h4>{em.desc} <span className="badge primary">{em.category}</span> <span className="badge credit">{n.mode === 'NO_COST' ? 'No Cost EMI' : `${n.rate}%`}</span></h4>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {rc > 0 && <button className="btn primary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={async () => {
                        await upsertLedgerRecord({ ...em, notes: JSON.stringify({ ...n, paidCount: pc + 1 }) }, true);
                        if (window.confirm(`Log ₹${m.monthlyEmi} in Expense Ledger?`)) {
                          await upsertLedgerRecord({ id: 'tx_emi_' + Date.now(), date: getLocalISOTime(), type: 'DEBIT', category: 'Personal Loan Paid', method: 'UPI', desc: `EMI #${pc + 1}/${m.n} - ${em.desc}`, notes: 'EMI Auto-Log', amount: m.monthlyEmi, user: user.name }, false);
                        }
                      }}>✓ Pay #{pc + 1}</button>}
                      <button className="btn" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setEmiSched({ em, n, m })}>📅 Schedule</button>
                      <button className="btn danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => window.confirm('Delete?') && deleteLedgerRecord(em.id)}>🗑</button>
                    </div>
                  </div>
                  <div style={{ fontSize: 13 }}>Monthly: <strong>{fmt(m.monthlyEmi)}</strong> • Paid: <strong>{pc}/{m.n}</strong> • Remaining: <strong style={{ color: 'var(--red)' }}>{fmt(rc * m.monthlyEmi)}</strong></div>
                  <div className="bar-bg"><div className="bar-fill" style={{ width: `${Math.round((pc / m.n) * 100)}%`, background: 'var(--primary)' }} /></div>
                </div>
              );
            })}
          </div>
        </>
      );
    }

    if (view === 'analyzer') {
      const aA = {}, aB = {};
      stdLedger.forEach(t => { if (t.type === 'DEBIT') { if ((t.date || '').startsWith(monthA)) aA[t.category] = (aA[t.category] || 0) + Number(t.amount || 0); if ((t.date || '').startsWith(monthB)) aB[t.category] = (aB[t.category] || 0) + Number(t.amount || 0); } });
      const cats = [...new Set([...Object.keys(aA), ...Object.keys(aB)])];
      return (
        <div className="panel">
          <div className="panel-head"><h3>📈 Month-over-Month Analyzer</h3><div style={{ display: 'flex', gap: 8 }}><input type="month" className="input-field" value={monthA} onChange={e => setMonthA(e.target.value)} /><input type="month" className="input-field" value={monthB} onChange={e => setMonthB(e.target.value)} /></div></div>
          <div className="table-wrap"><table><thead><tr><th>Category</th><th>{monthA}</th><th>{monthB}</th><th>Difference</th></tr></thead><tbody>
            {cats.map(c => { const d = (aB[c] || 0) - (aA[c] || 0); return (<tr key={c}><td>{c}</td><td>{fmt(aA[c] || 0)}</td><td>{fmt(aB[c] || 0)}</td><td style={{ color: d > 0 ? 'var(--red)' : 'var(--green)', fontWeight: 700 }}>{d > 0 ? '+' : ''}{fmt(d)}</td></tr>); })}
          </tbody></table></div>
        </div>
      );
    }

    if (view === 'budget') {
      const curM = monthB;
      const inc = stdLedger.filter(t => t.type === 'CREDIT' && (t.date || '').startsWith(curM)).reduce((s, t) => s + Number(t.amount || 0), 0) || 68000;
      return (
        <div className="panel">
          <div className="panel-head"><h3>🎯 Monthly Budgets</h3><button className="btn primary" onClick={() => setBudModal(true)}>+ Set Budget</button></div>
          {Object.keys(budgets).map(cat => {
            const b = budgets[cat], target = b.type === 'Percentage' ? (inc * Number(b.val || 0)) / 100 : Number(b.val || 0);
            const spent = stdLedger.filter(t => t.type === 'DEBIT' && t.category === cat && (t.date || '').startsWith(curM)).reduce((s, t) => s + Number(t.amount || 0), 0);
            const pct = target > 0 ? Math.round((spent / target) * 100) : 0;
            return (
              <div key={cat} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><strong>{cat}</strong><span>{fmt(spent)} / {fmt(target)} ({pct}%)</span></div>
                <div className="bar-bg"><div className="bar-fill" style={{ width: `${Math.min(100, pct)}%`, background: pct > 100 ? 'var(--red)' : pct > 85 ? 'var(--warn)' : 'var(--green)' }} /></div>
              </div>
            );
          })}
        </div>
      );
    }

    if (view === 'vehicle') {
      const fuel = stdLedger.filter(t => t.category === 'Fuel / Petrol' || t.category === 'Vehicle Service');
      return (
        <div className="panel">
          <div className="panel-head"><h3>🚗 Vehicle & Fuel Logs</h3><button className="btn primary" onClick={() => setTxModal({ id: '', date: getLocalISOTime(), type: 'DEBIT', category: 'Fuel / Petrol', method: 'UPI', desc: 'Jupiter 125 Petrol', amount: '', user: user.name, notes: '', customCat: '', linkAccount: '' })}>+ Add Fuel/Service</button></div>
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th></tr></thead><tbody>
            {fuel.map(t => (<tr key={t.id}><td>{(t.date || '').split('T')[0]}</td><td>{t.category}</td><td>{t.desc}</td><td style={{ color: 'var(--red)', fontWeight: 700 }}>{fmt(t.amount)}</td></tr>))}
          </tbody></table></div>
        </div>
      );
    }

    if (view === 'reminders') {
      return (
        <div className="panel">
          <div className="panel-head"><h3>🔔 Reminders & Alarms</h3><button className="btn primary" onClick={() => setRemModal(true)}>+ Add Reminder</button></div>
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Status</th><th>Title</th><th>Amount</th><th>Actions</th></tr></thead><tbody>
            {reminders.map(r => (
              <tr key={r.id}>
                <td>{(r.date || '').replace('T', ' ')}</td>
                <td><span className={`badge ${r.status === 'Done' ? 'credit' : 'warn'}`}>{r.status || 'Pending'}</span></td>
                <td><strong>{r.title}</strong></td><td>{r.amount ? fmt(r.amount) : '-'}</td>
                <td>
                  {r.status !== 'Done' && <button className="btn success" style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }} onClick={() => upsertReminder({ ...r, status: 'Done' }, true)}>✓</button>}
                  <button className="btn danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => deleteReminder(r.id)}>🗑</button>
                </td>
              </tr>
            ))}
          </tbody></table></div>
        </div>
      );
    }

    if (view === 'vault') {
      const folders = ['ID Proofs', 'Vehicle Docs', 'Property & Rent', 'Medical', 'Bills & Receipts', 'Other'];
      const handleUpload = (e) => {
        const f = e.target.files[0]; if (!f) return;
        const title = window.prompt('Document Title:', f.name.split('.')[0]); if (!title) return;
        const reader = new FileReader();
        reader.onload = async (ev) => { await addDoc({ id: 'doc_' + Date.now(), date: new Date().toISOString(), title: `${docFolder || 'Other'}::${title}`, b64: ev.target.result }); };
        reader.readAsDataURL(f);
      };
      if (!docFolder) {
        return (
          <div className="panel">
            <div className="panel-head"><h3>📁 Encrypted Doc Vault</h3></div>
            <div className="quick-grid">{folders.map(f => (<div key={f} className="quick-tile" onClick={() => setDocFolder(f)}><div style={{ fontSize: 28 }}>📁</div><h4>{f}</h4></div>))}</div>
          </div>
        );
      }
      const list = docs.filter(d => ((d.title || '').includes('::') ? d.title.split('::')[0] : 'Other') === docFolder);
      return (
        <div className="panel">
          <div className="panel-head"><button className="btn" onClick={() => setDocFolder(null)}>← Back</button><h3>{docFolder}</h3><label className="btn primary" style={{ cursor: 'pointer' }}>+ Upload Image<input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUpload} /></label></div>
          <div className="quick-grid">{list.map(d => (<div key={d.id} className="quick-tile" style={{ padding: 10 }} onClick={() => setViewImg(d.b64)}><img src={d.b64} alt="" style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 8 }} /><div style={{ marginTop: 8, fontWeight: 700, fontSize: 13 }}>{(d.title || '').split('::')[1] || d.title}</div></div>))}</div>
        </div>
      );
    }

    if (view === 'passwords') {
      return (
        <div className="panel">
          <div className="panel-head"><h3>🔑 Encrypted Password Vault</h3><button className="btn primary" onClick={async () => {
            const service = window.prompt('Service / App Name:'); if (!service) return;
            const username = window.prompt('Username / Email:'); if (!username) return;
            const secret = window.prompt('Password:'); if (!secret) return;
            await addPassword({ id: 'pass_' + Date.now(), service, url: '', username, enc_pass: encryptData(secret) });
          }}>+ Add Password</button></div>
          <div className="quick-grid">{passwords.map(p => (
            <div key={p.id} className="quick-tile" style={{ textAlign: 'left', padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{p.service}</strong><button className="btn danger" style={{ padding: '2px 6px', fontSize: 10 }} onClick={() => deletePassword(p.id)}>🗑</button></div>
              <div style={{ fontSize: 12, color: 'var(--muted)', margin: '6px 0' }}>{p.username}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <code style={{ fontSize: 13 }}>{shownPass[p.id] ? decryptData(p.enc_pass) : '••••••••'}</code>
                <button className="btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setShownPass(s => ({ ...s, [p.id]: !s[p.id] }))}>👁️</button>
              </div>
            </div>
          ))}</div>
        </div>
      );
    }

    if (view === 'statements') {
      const exportJSON = () => { const a = document.createElement('a'); a.href = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ ledger, budgets, reminders, docs, passwords, users })); a.download = `Finance_Backup_${new Date().toISOString().split('T')[0]}.json`; a.click(); };
      const exportCSV = () => { const csv = ['Date,Type,Category,Description,Amount,User', ...stdLedger.map(t => `${t.date},${t.type},${t.category},"${t.desc}",${t.amount},${t.user}`)].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'Statement.csv'; a.click(); };
      return (
        <div className="panel">
          <div className="panel-head"><h3>📥 Backup & Export</h3></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={exportJSON}>⬇️ Full JSON Backup</button>
            <button className="btn" onClick={exportCSV}>📊 Export CSV Report</button>
          </div>
        </div>
      );
    }

    if (view === 'settings') {
      return (
        <>
          <div className="panel">
            <div className="panel-head"><h3>☁️ Cloud Sync & Appearance</h3><button className="btn primary" onClick={syncFromCloud}>{syncing ? '⏳ Syncing...' : '🔄 Force Master Sync'}</button></div>
            <div className="form-group"><label>Dashboard Theme (8 Themes)</label>
              <select className="input-field" value={theme} onChange={e => setTheme(e.target.value)}>
                <option value="dark">Professional Dark</option><option value="light">Clean Light</option>
                <option value="neo-glass">Neo Glass</option><option value="love">Romantic</option>
                <option value="cyberpunk">Cyberpunk</option><option value="ocean">Deep Ocean</option>
                <option value="forest">Forest</option><option value="sunset">Sunset</option>
              </select>
            </div>
          </div>
          {isAdmin && (
            <div className="panel">
              <div className="panel-head"><h3>👥 User Management <span className="badge primary">Admin: Gobinath</span></h3>
                <button className="btn primary" onClick={async () => {
                  const name = window.prompt('New User Name:'); if (!name) return;
                  const pw = window.prompt(`Set Cloud Password for ${name}:`); if (!pw) return;
                  await addUser(name.trim(), pw.trim()); alert(`User ${name} added!`);
                }}>+ Add User with Password</button>
              </div>
              <div className="table-wrap"><table><thead><tr><th>User</th><th>Role</th><th>Actions</th></tr></thead><tbody>
                {users.map(u => (
                  <tr key={u}>
                    <td><strong>{u}</strong></td>
                    <td><span className="badge credit">{u.toLowerCase().includes('gobinath') ? 'Admin' : 'Member'}</span></td>
                    <td>
                      <button className="btn" style={{ padding: '4px 8px', fontSize: 11, marginRight: 6 }} onClick={() => { const np = window.prompt(`New password for ${u}:`); if (np) changeUserPassword(u, np); }}>Reset Password</button>
                      {!u.toLowerCase().includes('gobinath') && <button className="btn danger" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => removeUser(u)}>Remove</button>}
                    </td>
                  </tr>
                ))}
              </tbody></table></div>
            </div>
          )}
        </>
      );
    }
    return null;
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-box"><div className="brand-icon">A</div><div style={{ fontSize: 13.5, fontWeight: 700 }}>ஆதிரா மதிவதனி<br /><span style={{ fontSize: 11, color: 'var(--muted)' }}>Family Expenser</span></div></div>
        <nav className="nav-list">
          {MENUS.map(([id, icon, label]) => (
            <button key={id} className={`nav-item ${view === id ? 'active' : ''}`} onClick={() => setView(id)}><span>{icon}</span><span>{label}</span></button>
          ))}
        </nav>
      </aside>

      <main className="main">
        <div className="header-bar">
          <div><h2>{MENUS.find(m => m[0] === view)?.[2]}</h2></div>
          <div className="top-actions">
            <button className="btn" onClick={togglePrivacy}>{privacyMode ? '🙈 Show' : '👁️ Hide'}</button>
            <button className="btn" onClick={startVoice}>🎙️ Voice</button>
            <button className="btn success" onClick={() => setTxModal({ id: '', date: getLocalISOTime(), type: 'CREDIT', category: incCategories[0], method: 'UPI', desc: '', amount: '', user: user.name, notes: '', customCat: '', linkAccount: '' })}>+ Income</button>
            <button className="btn primary" onClick={() => setTxModal({ id: '', date: getLocalISOTime(), type: 'DEBIT', category: expCategories[0], method: 'UPI', desc: '', amount: '', user: user.name, notes: '', customCat: '', linkAccount: '' })}>+ Expense</button>
            <button className="btn danger" onClick={logoutUser}>🚪 Logout</button>
          </div>
        </div>
        {renderView()}
      </main>

      {/* TRANSACTION MODAL */}
      {txModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>{txModal.id ? 'Edit' : 'Add'} {txModal.type === 'CREDIT' ? 'Income' : 'Expense'}</h3><button className="close-btn" onClick={() => setTxModal(null)}>×</button></div>
          <form onSubmit={handleSaveTx}>
            <div className="grid-2">
              <div className="form-group"><label>Date</label><input type="datetime-local" className="input-field" value={txModal.date} onChange={e => setTxModal({ ...txModal, date: e.target.value })} required /></div>
              <div className="form-group"><label>Category</label>
                <select className="input-field" value={txModal.category} onChange={e => setTxModal({ ...txModal, category: e.target.value })}>
                  {(txModal.type === 'CREDIT' ? incCategories : expCategories).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            {(txModal.category === 'Other Expense' || txModal.category === 'Other Income') && (
              <div className="form-group"><label>New Custom Category Name</label><input className="input-field" value={txModal.customCat} onChange={e => setTxModal({ ...txModal, customCat: e.target.value })} placeholder="Auto-saved to categories..." /></div>
            )}
            <div className="form-group"><label>Description</label><input className="input-field" value={txModal.desc} onChange={e => setTxModal({ ...txModal, desc: e.target.value })} required /></div>
            {!txModal.id && (
              <div className="form-group"><label>Link to Loan / EMI / Savings (2-Way Sync)</label>
                <select className="input-field" value={txModal.linkAccount} onChange={e => setTxModal({ ...txModal, linkAccount: e.target.value })}>
                  <option value="">-- None --</option>
                  {activeLoans.map(l => <option key={l.id} value={`LOAN::${l.id}`}>🏦 {l.desc}</option>)}
                  {emiLoans.map(e => <option key={e.id} value={`EMI::${e.id}`}>💳 {e.desc}</option>)}
                  {activeSavings.map(s => <option key={s.id} value={`SAVING::${s.id}`}>🌱 {s.desc}</option>)}
                </select>
              </div>
            )}
            <div className="grid-2">
              <div className="form-group"><label>Amount (₹)</label><input type="number" step="0.01" className="input-field" value={txModal.amount} onChange={e => setTxModal({ ...txModal, amount: e.target.value })} required /></div>
              <div className="form-group"><label>Method</label><select className="input-field" value={txModal.method} onChange={e => setTxModal({ ...txModal, method: e.target.value })}><option>UPI</option><option>Credit Card</option><option>Debit Card</option><option>Cash</option></select></div>
            </div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save & Cloud Sync</button>
          </form>
        </div></div>
      )}

      {/* SAVINGS MODAL */}
      {svModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>{svModal.id ? 'Edit' : 'Add'} Savings Account</h3><button className="close-btn" onClick={() => setSvModal(null)}>×</button></div>
          <form onSubmit={async e => {
            e.preventDefault();
            await upsertLedgerRecord({ id: svModal.id || 'sv_' + Date.now(), date: getLocalISOTime(), type: 'ACTIVE_SAVING', category: svModal.category, method: 'System', desc: svModal.name, amount: Number(svModal.target) || 0, user: user.name, notes: JSON.stringify({ saved: Number(svModal.saved) || 0, rate: Number(svModal.rate) || 0, monthly: Number(svModal.monthly) || 0, interest: Number(svModal.interest) || 0, startDate: svModal.startDate, endDate: svModal.endDate }) }, Boolean(svModal.id));
            setSvModal(null);
          }}>
            <div className="form-group"><label>Scheme Name</label><input className="input-field" value={svModal.name} onChange={e => setSvModal({ ...svModal, name: e.target.value })} required /></div>
            <div className="grid-2">
              <div className="form-group"><label>Category</label><select className="input-field" value={svModal.category} onChange={e => setSvModal({ ...svModal, category: e.target.value })}><option>Post Office Saving</option><option>LIC Premium</option><option>Mutual Fund</option><option>Fixed Deposit (FD)</option><option>Gold Savings</option></select></div>
              <div className="form-group"><label>Interest Rate (%)</label><input type="number" step="0.01" className="input-field" value={svModal.rate} onChange={e => setSvModal({ ...svModal, rate: e.target.value })} /></div>
            </div>
            <div className="grid-2">
              <div className="form-group"><label>Target Goal (₹)</label><input type="number" className="input-field" value={svModal.target} onChange={e => setSvModal({ ...svModal, target: e.target.value })} required /></div>
              <div className="form-group"><label>Saved So Far (₹)</label><input type="number" className="input-field" value={svModal.saved} onChange={e => setSvModal({ ...svModal, saved: e.target.value })} required /></div>
            </div>
            <div className="grid-2">
              <div className="form-group"><label>Start Date</label><input type="date" className="input-field" value={svModal.startDate || ''} onChange={e => setSvModal({ ...svModal, startDate: e.target.value })} /></div>
              <div className="form-group"><label>Maturity Date</label><input type="date" className="input-field" value={svModal.endDate || ''} onChange={e => setSvModal({ ...svModal, endDate: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save Investment</button>
          </form>
        </div></div>
      )}

      {/* ACTUAL-PAID POST OFFICE YEAR-ON-YEAR MODAL */}
      {svYoY && (() => {
        let n = {}; try { n = JSON.parse(svYoY.notes || '{}'); } catch {}
        const rate = Number(n.rate) || 8.2, savedSoFar = Number(n.saved) || 0, startYr = n.startDate ? new Date(n.startDate).getFullYear() : new Date().getFullYear(), curYr = new Date().getFullYear();
        const isPO = (svYoY.category || '').toLowerCase().includes('post office'), totalYrs = isPO ? 21 : 10, depYrs = isPO ? 15 : totalYrs;
        const actualByYr = {}; let matched = 0;
        stdLedger.forEach(t => { if (t.type === 'DEBIT' && (t.desc || '').toLowerCase().includes((svYoY.desc || '').toLowerCase())) { const y = t.date ? new Date(t.date).getFullYear() : curYr; actualByYr[y] = (actualByYr[y] || 0) + Number(t.amount || 0); matched += Number(t.amount || 0); } });
        const unlogged = Math.max(0, savedSoFar - matched); if (unlogged > 0) actualByYr[startYr <= curYr ? startYr : curYr] = (actualByYr[startYr <= curYr ? startYr : curYr] || 0) + unlogged;
        let bal = 0, rows = [];
        for (let yr = 1; yr <= totalYrs; yr++) {
          const cy = startYr + yr - 1, dep = actualByYr[cy] !== undefined ? actualByYr[cy] : (cy > curYr && yr <= depYrs ? Number(svFuture || 0) : 0);
          const yi = Math.round((bal + dep) * (rate / 100)); bal = bal + dep + yi;
          rows.push({ yr, cy, dep, yi, bal, paid: actualByYr[cy] !== undefined });
        }
        return (
          <div className="modal-overlay"><div className="modal" style={{ maxWidth: 660 }}>
            <div className="modal-head"><h3>📅 Year-on-Year (Actual Paid): {svYoY.desc}</h3><button className="close-btn" onClick={() => setSvYoY(null)}>×</button></div>
            <div className="form-group"><label>Optional Future Annual Deposit (₹)</label><input type="number" className="input-field" value={svFuture} onChange={e => setSvFuture(e.target.value)} /></div>
            <div className="table-wrap"><table><thead><tr><th>Year</th><th>Deposit</th><th>Interest ({rate}%)</th><th>Balance</th></tr></thead><tbody>
              {rows.map(r => (<tr key={r.yr}><td>Year {r.yr} ({r.cy}) {r.paid && <span className="badge credit">Paid</span>}</td><td>{fmt(r.dep)}</td><td style={{ color: 'var(--warn)' }}>+{fmt(r.yi)}</td><td style={{ fontWeight: 700, color: 'var(--green)' }}>{fmt(r.bal)}</td></tr>))}
            </tbody></table></div>
          </div></div>
        );
      })()}

      {/* ACTIVE LOAN MODAL */}
      {loanModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>{loanModal.id ? 'Edit' : 'Add'} Active Loan</h3><button className="close-btn" onClick={() => setLoanModal(null)}>×</button></div>
          <form onSubmit={async e => {
            e.preventDefault();
            await upsertLedgerRecord({ id: loanModal.id || 'al_' + Date.now(), date: getLocalISOTime(), type: 'ACTIVE_LOAN', category: loanModal.category, method: 'System', desc: loanModal.name, amount: Number(loanModal.total) || 0, user: user.name, notes: JSON.stringify({ paid: Number(loanModal.paid) || 0, rate: Number(loanModal.rate) || 0, emi: Number(loanModal.emi) || 0, interestPaid: Number(loanModal.interestPaid) || 0, startDate: loanModal.startDate, endDate: loanModal.endDate }) }, Boolean(loanModal.id));
            setLoanModal(null);
          }}>
            <div className="form-group"><label>Loan Name</label><input className="input-field" value={loanModal.name} onChange={e => setLoanModal({ ...loanModal, name: e.target.value })} required /></div>
            <div className="grid-2">
              <div className="form-group"><label>Principal (₹)</label><input type="number" className="input-field" value={loanModal.total} onChange={e => setLoanModal({ ...loanModal, total: e.target.value })} required /></div>
              <div className="form-group"><label>Paid So Far (₹)</label><input type="number" className="input-field" value={loanModal.paid} onChange={e => setLoanModal({ ...loanModal, paid: e.target.value })} required /></div>
            </div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save Loan</button>
          </form>
        </div></div>
      )}

      {/* EMI LOAN MODAL */}
      {emiModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>Add EMI Loan</h3><button className="close-btn" onClick={() => setEmiModal(null)}>×</button></div>
          <form onSubmit={async e => {
            e.preventDefault();
            await upsertLedgerRecord({ id: emiModal.id || 'emi_' + Date.now(), date: getLocalISOTime(), type: 'EMI_LOAN', category: emiModal.category, method: emiModal.lender || 'EMI', desc: emiModal.name, amount: Number(emiModal.principal) || 0, user: user.name, notes: JSON.stringify({ mode: emiModal.mode, rate: emiModal.mode === 'NO_COST' ? 0 : Number(emiModal.rate) || 0, down: Number(emiModal.down) || 0, tenure: parseInt(emiModal.tenure) || 6, paidCount: parseInt(emiModal.paidCount) || 0, lender: emiModal.lender, fee: Number(emiModal.fee) || 0, startDate: emiModal.startDate, dueDay: parseInt(emiModal.dueDay) || 5 }) }, Boolean(emiModal.id));
            setEmiModal(null);
          }}>
            <div className="grid-2">
              <div className="form-group"><label>Item Name</label><input className="input-field" value={emiModal.name} onChange={e => setEmiModal({ ...emiModal, name: e.target.value })} required /></div>
              <div className="form-group"><label>Category</label><select className="input-field" value={emiModal.category} onChange={e => setEmiModal({ ...emiModal, category: e.target.value })}><option>Appliances</option><option>Electronics</option><option>Furniture & Home</option><option>Credit Card EMI</option></select></div>
            </div>
            <div className="grid-2">
              <div className="form-group"><label>Plan</label><select className="input-field" value={emiModal.mode} onChange={e => setEmiModal({ ...emiModal, mode: e.target.value })}><option value="NO_COST">No Cost EMI (0%)</option><option value="STANDARD">Standard (Manual %)</option></select></div>
              <div className="form-group"><label>Interest (%)</label><input type="number" step="0.01" className="input-field" value={emiModal.rate} disabled={emiModal.mode === 'NO_COST'} onChange={e => setEmiModal({ ...emiModal, rate: e.target.value })} /></div>
            </div>
            <div className="grid-2">
              <div className="form-group"><label>Principal (₹)</label><input type="number" className="input-field" value={emiModal.principal} onChange={e => setEmiModal({ ...emiModal, principal: e.target.value })} required /></div>
              <div className="form-group"><label>Tenure (Months)</label><input type="number" className="input-field" value={emiModal.tenure} onChange={e => setEmiModal({ ...emiModal, tenure: e.target.value })} required /></div>
            </div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save EMI Loan</button>
          </form>
        </div></div>
      )}

      {/* EMI SCHEDULE MODAL */}
      {emiSched && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>📅 Schedule: {emiSched.em.desc}</h3><button className="close-btn" onClick={() => setEmiSched(null)}>×</button></div>
          <div className="table-wrap"><table><thead><tr><th>#</th><th>EMI</th><th>Status</th></tr></thead><tbody>
            {Array.from({ length: emiSched.m.n }, (_, i) => (<tr key={i}><td>#{i + 1}</td><td>{fmt(emiSched.m.monthlyEmi)}</td><td><span className={`badge ${i < (parseInt(emiSched.n.paidCount) || 0) ? 'credit' : 'warn'}`}>{i < (parseInt(emiSched.n.paidCount) || 0) ? 'Paid' : 'Upcoming'}</span></td></tr>))}
          </tbody></table></div>
        </div></div>
      )}

      {/* REMINDER MODAL */}
      {remModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>Add Reminder</h3><button className="close-btn" onClick={() => setRemModal(false)}>×</button></div>
          <form onSubmit={async e => {
            e.preventDefault(); const fd = new FormData(e.target);
            await upsertReminder({ id: 'r_' + Date.now(), date: fd.get('date'), title: fd.get('title'), type: fd.get('type'), amount: Number(fd.get('amount')) || null, status: 'Pending' }, false);
            setRemModal(false);
          }}>
            <div className="form-group"><label>Title</label><input name="title" className="input-field" required /></div>
            <div className="grid-2"><div className="form-group"><label>Date & Time</label><input name="date" type="datetime-local" defaultValue={getLocalISOTime()} className="input-field" required /></div><div className="form-group"><label>Type</label><select name="type" className="input-field"><option>Scheduled Payment</option><option>Bill Due</option><option>Important Date</option></select></div></div>
            <div className="form-group"><label>Amount (Optional)</label><input name="amount" type="number" className="input-field" /></div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save Reminder</button>
          </form>
        </div></div>
      )}

      {/* BUDGET MODAL */}
      {budModal && (
        <div className="modal-overlay"><div className="modal">
          <div className="modal-head"><h3>Set Monthly Budget</h3><button className="close-btn" onClick={() => setBudModal(false)}>×</button></div>
          <form onSubmit={async e => {
            e.preventDefault(); const fd = new FormData(e.target);
            await saveBudget(fd.get('cat'), fd.get('type'), Number(fd.get('val')) || 0);
            setBudModal(false);
          }}>
            <div className="form-group"><label>Category</label><select name="cat" className="input-field">{expCategories.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="grid-2"><div className="form-group"><label>Type</label><select name="type" className="input-field"><option value="Fixed">Fixed (₹)</option><option value="Percentage">Percentage (%)</option></select></div><div className="form-group"><label>Value</label><input name="val" type="number" className="input-field" required /></div></div>
            <button type="submit" className="btn primary" style={{ width: '100%', justifyContent: 'center' }}>Save Budget</button>
          </form>
        </div></div>
      )}

      {/* FULLSCREEN DOC VIEWER */}
      {viewImg && (
        <div className="modal-overlay" onClick={() => setViewImg(null)}>
          <img src={viewImg} alt="Doc" style={{ maxWidth: '92vw', maxHeight: '85vh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  );
}

export default function App() {
  return <GlobalProvider><Workspace /></GlobalProvider>;
}
