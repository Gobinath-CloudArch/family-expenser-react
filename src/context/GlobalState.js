import React, { createContext, useState, useEffect, useCallback } from 'react';

export const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzTrK6rH_zgsaUVl0TRRjaxvZvvlvk5ga6pocudZ3fpQtA_AYeOP_T5fuzSHD0RRGRCLQ/exec";
export const API_KEY = "GOBI_FAMILY_SECURE_2026";

export const DEFAULT_EXP_CATS = ['Rent Paid','Groceries','Electricity (EB)','Fuel / Petrol','Dining Out','Parking','Snacks','Credit Card Bill','Credit Card Proxy Spend','Given Loan (Asset)','Gold Loan Paid','Personal Loan Paid','Vehicle Service','Vehicle Insurance','Home Maintenance','Saloon / Parlour','LIC Payment','Post Office Saving','Utility Bills','Shopping','Travel','Other Expense'];
export const DEFAULT_INC_CATS = ['Salary Received','Rent Received','Bonus','Reimbursement','Credit Card Proxy Refund','Received Loan Repayment','Gold Loan Received','Personal Loan Received','Received Individual Loan','Other Income'];

export const GlobalContext = createContext();

export const getLocalISOTime = () => (new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
export const encryptData = (t) => btoa(encodeURIComponent(t || ''));
export const decryptData = (t) => { try { return decodeURIComponent(atob(t || '')); } catch (e) { return 'Error'; } };

const dedup = (arr, sortFn) => {
  if (!Array.isArray(arr)) return [];
  const m = new Map();
  arr.forEach(x => { if (x && x.id) m.set(String(x.id).trim(), x); });
  return Array.from(m.values()).sort(sortFn);
};

export const GlobalProvider = ({ children }) => {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('gf_user')); } catch { return null; } });
  const [theme, setThemeState] = useState(() => localStorage.getItem('gf_theme') || 'dark');
  const [privacyMode, setPrivacyMode] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [ledger, setLedger] = useState(() => dedup(JSON.parse(localStorage.getItem('gf_ledger') || '[]'), (a, b) => new Date(b.date || 0) - new Date(a.date || 0)));
  const [reminders, setReminders] = useState(() => dedup(JSON.parse(localStorage.getItem('gf_reminders') || '[]'), (a, b) => new Date(a.date || 0) - new Date(b.date || 0)));
  const [budgets, setBudgets] = useState(() => JSON.parse(localStorage.getItem('gf_budgets') || '{"Groceries":{"type":"Fixed","val":15000},"Credit Card Bill":{"type":"Percentage","val":15}}'));
  const [users, setUsers] = useState(() => JSON.parse(localStorage.getItem('gf_users') || '["Gobinath","Avadaipriya K."]'));
  const [docs, setDocs] = useState(() => dedup(JSON.parse(localStorage.getItem('gf_docs') || '[]'), (a, b) => String(b.id).localeCompare(String(a.id))));
  const [passwords, setPasswords] = useState(() => dedup(JSON.parse(localStorage.getItem('gf_passwords') || '[]'), (a, b) => String(a.service).localeCompare(String(b.service))));

  const [customExpCats, setCustomExpCats] = useState(() => JSON.parse(localStorage.getItem('gf_custom_exp_cats') || '[]'));
  const [customIncCats, setCustomIncCats] = useState(() => JSON.parse(localStorage.getItem('gf_custom_inc_cats') || '[]'));

  const expCategories = [...DEFAULT_EXP_CATS.slice(0, -1), ...customExpCats.filter(c => !DEFAULT_EXP_CATS.includes(c)), 'Other Expense'];
  const incCategories = [...DEFAULT_INC_CATS.slice(0, -1), ...customIncCats.filter(c => !DEFAULT_INC_CATS.includes(c)), 'Other Income'];

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); localStorage.setItem('gf_theme', theme); }, [theme]);
  useEffect(() => { localStorage.setItem('gf_ledger', JSON.stringify(ledger)); }, [ledger]);
  useEffect(() => { localStorage.setItem('gf_reminders', JSON.stringify(reminders)); }, [reminders]);
  useEffect(() => { localStorage.setItem('gf_budgets', JSON.stringify(budgets)); }, [budgets]);
  useEffect(() => { localStorage.setItem('gf_users', JSON.stringify(users)); }, [users]);
  useEffect(() => { localStorage.setItem('gf_docs', JSON.stringify(docs)); }, [docs]);
  useEffect(() => { localStorage.setItem('gf_passwords', JSON.stringify(passwords)); }, [passwords]);

  const apiGetJSONP = useCallback((params) => new Promise((resolve, reject) => {
    const cb = 'rcb_' + Math.round(100000 * Math.random());
    const script = document.createElement('script');
    const timer = setTimeout(() => { delete window[cb]; if (script.parentNode) script.parentNode.removeChild(script); reject(new Error('Timeout')); }, 14000);
    window[cb] = (data) => { clearTimeout(timer); delete window[cb]; if (script.parentNode) script.parentNode.removeChild(script); resolve(data); };
    const qs = new URLSearchParams({ ...params, apiKey: API_KEY, t: Date.now(), callback: cb }).toString();
    script.src = `${APPS_SCRIPT_URL}?${qs}`;
    script.onerror = () => { clearTimeout(timer); delete window[cb]; if (script.parentNode) script.parentNode.removeChild(script); reject(new Error('Network Error')); };
    document.body.appendChild(script);
  }), []);

  const apiPost = useCallback(async (action, data) => {
    try {
      await fetch(APPS_SCRIPT_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, data, apiKey: API_KEY }) });
      return { ok: true };
    } catch { return { ok: false }; }
  }, []);

  const schedulePush = useCallback((title, body, dateObj = null) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      const delay = dateObj ? Math.max(0, dateObj.getTime() - Date.now()) : 0;
      if (delay <= 2147483647) setTimeout(() => { try { new Notification(title, { body }); } catch {} }, delay);
    }
  }, []);

  const syncFromCloud = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const cd = await apiGetJSONP({ action: 'getDashboard' });
      if (cd && !cd.error) {
        if (Array.isArray(cd.transactions)) setLedger(dedup(cd.transactions, (a, b) => new Date(b.date || 0) - new Date(a.date || 0)));
        if (Array.isArray(cd.reminders)) setReminders(dedup(cd.reminders, (a, b) => new Date(a.date || 0) - new Date(b.date || 0)));
        if (cd.budgets && Object.keys(cd.budgets).length) setBudgets(cd.budgets);
        if (Array.isArray(cd.users) && cd.users.length) setUsers(cd.users);
        if (Array.isArray(cd.docs)) setDocs(dedup(cd.docs, (a, b) => String(b.id).localeCompare(String(a.id))));
        if (Array.isArray(cd.passwords)) setPasswords(dedup(cd.passwords, (a, b) => String(a.service).localeCompare(String(b.service))));
      }
    } catch {}
    setSyncing(false);
  }, [apiGetJSONP, syncing]);

  useEffect(() => {
    if (user) {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
      syncFromCloud();
      const iv = setInterval(syncFromCloud, 20000);
      return () => clearInterval(iv);
    }
  }, [user]); // eslint-disable-line

  const addCustomCategory = (type, name) => {
    const clean = String(name || '').trim();
    if (!clean) return null;
    if (type === 'CREDIT' && !incCategories.includes(clean)) {
      const next = [...customIncCats, clean]; setCustomIncCats(next); localStorage.setItem('gf_custom_inc_cats', JSON.stringify(next));
    } else if (type !== 'CREDIT' && !expCategories.includes(clean)) {
      const next = [...customExpCats, clean]; setCustomExpCats(next); localStorage.setItem('gf_custom_exp_cats', JSON.stringify(next));
    }
    return clean;
  };

  const upsertLedgerRecord = async (record, isEdit = false) => {
    setLedger(prev => dedup([record, ...prev.filter(x => String(x.id) !== String(record.id))], (a, b) => new Date(b.date || 0) - new Date(a.date || 0)));
    await apiPost(isEdit ? 'editTransaction' : 'addTransaction', record);
  };

  const deleteLedgerRecord = async (id) => {
    setLedger(prev => prev.filter(x => String(x.id) !== String(id)));
    await apiPost('deleteTransaction', { id });
  };

  const upsertReminder = async (rec, isEdit = false) => {
    setReminders(prev => dedup([rec, ...prev.filter(x => String(x.id) !== String(rec.id))], (a, b) => new Date(a.date || 0) - new Date(b.date || 0)));
    if (!isEdit && rec.date) schedulePush(`Reminder: ${rec.title}`, `Due: ₹${rec.amount || 0}`, new Date(rec.date));
    await apiPost(isEdit ? 'editReminder' : 'addReminder', rec);
  };

  const deleteReminder = async (id) => {
    setReminders(prev => prev.filter(x => String(x.id) !== String(id)));
    await apiPost('deleteReminder', { id });
  };

  const saveBudget = async (cat, type, val) => {
    setBudgets(prev => ({ ...prev, [cat]: { type, val } }));
    await apiPost('updateBudget', { category: cat, type, val });
  };

  const addDoc = async (docObj) => {
    setDocs(prev => dedup([docObj, ...prev], (a, b) => String(b.id).localeCompare(String(a.id))));
    await apiPost('addDoc', docObj);
  };

  const addPassword = async (passObj) => {
    setPasswords(prev => dedup([passObj, ...prev], (a, b) => String(a.service).localeCompare(String(b.service))));
    await apiPost('addPassword', passObj);
  };

  const deletePassword = async (id) => {
    setPasswords(prev => prev.filter(x => String(x.id) !== String(id)));
    await apiPost('deletePassword', { id });
  };

  const addUser = async (name, password) => {
    if (!users.includes(name)) setUsers(prev => [...prev, name]);
    const db = JSON.parse(localStorage.getItem('gf_local_auth') || '{}');
    db[name.toLowerCase()] = btoa(password);
    localStorage.setItem('gf_local_auth', JSON.stringify(db));
    await apiPost('addUser', { name, password });
  };

  const removeUser = async (name) => {
    setUsers(prev => prev.filter(u => u !== name));
    await apiPost('removeUser', { name });
  };

  const changeUserPassword = async (uid, newPass) => {
    const db = JSON.parse(localStorage.getItem('gf_local_auth') || '{}');
    db[uid.toLowerCase()] = btoa(newPass);
    localStorage.setItem('gf_local_auth', JSON.stringify(db));
    await apiPost('changeUserPassword', { user: uid, newPass });
  };

  const loginUser = (userObj, pass) => {
    const db = JSON.parse(localStorage.getItem('gf_local_auth') || '{}');
    db[userObj.id.toLowerCase()] = btoa(pass);
    db[userObj.name.toLowerCase()] = btoa(pass);
    localStorage.setItem('gf_local_auth', JSON.stringify(db));
    localStorage.setItem('gf_user', JSON.stringify(userObj));
    setUser(userObj);
  };

  const logoutUser = () => { localStorage.removeItem('gf_user'); setUser(null); };

  return (
    <GlobalContext.Provider value={{
      user, loginUser, logoutUser, theme, setTheme: setThemeState, privacyMode, togglePrivacy: () => setPrivacyMode(p => !p),
      syncing, syncFromCloud, apiGetJSONP, apiPost, schedulePush,
      ledger, setLedger, upsertLedgerRecord, deleteLedgerRecord,
      reminders, setReminders, upsertReminder, deleteReminder,
      budgets, setBudgets, saveBudget,
      users, setUsers, addUser, removeUser, changeUserPassword,
      docs, setDocs, addDoc,
      passwords, setPasswords, addPassword, deletePassword,
      expCategories, incCategories, addCustomCategory
    }}>
      {children}
    </GlobalContext.Provider>
  );
};
