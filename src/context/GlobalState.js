import React, { createContext, useReducer, useEffect } from 'react';
import AppReducer from './AppReducer';

const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzTrK6rH_zgsaUVl0TRRjaxvZvvlvk5ga6pocudZ3fpQtA_AYeOP_T5fuzSHD0RRGRCLQ/exec";
const API_KEY = "GOBI_FAMILY_SECURE_2026";

const initialState = {
  transactions: JSON.parse(localStorage.getItem('gf_ledger') || '[]'),
  theme: localStorage.getItem('gf_theme') || 'dark',
  privacyMode: true,
  loading: false
};

export const GlobalContext = createContext(initialState);

export const GlobalProvider = ({ children }) => {
  const [state, dispatch] = useReducer(AppReducer, initialState);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('gf_theme', state.theme);
  }, [state.theme]);

  useEffect(() => {
    localStorage.setItem('gf_ledger', JSON.stringify(state.transactions));
  }, [state.transactions]);

  // Pull latest transactions from your Google Sheets backend via JSONP
  const syncFromCloud = () => {
    const cb = 'react_cb_' + Math.round(100000 * Math.random());
    const script = document.createElement('script');
    window[cb] = (data) => {
      delete window[cb];
      if (script.parentNode) script.parentNode.removeChild(script);
      if (data && Array.isArray(data.transactions)) {
        const standardTxs = data.transactions.filter(
          t => t.type === 'DEBIT' || t.type === 'CREDIT'
        );
        dispatch({ type: 'SET_TRANSACTIONS', payload: standardTxs });
      }
    };
    script.src = `${APPS_SCRIPT_URL}?action=getDashboard&apiKey=${API_KEY}&t=${Date.now()}&callback=${cb}`;
    document.body.appendChild(script);
  };

  useEffect(() => {
    syncFromCloud();
  }, []);

  async function addTransaction(tx) {
    const record = {
      id: 'tx_' + Date.now(),
      date: new Date().toISOString().slice(0, 16),
      type: tx.amount >= 0 ? 'CREDIT' : 'DEBIT',
      category: tx.category || (tx.amount >= 0 ? 'Salary Received' : 'Other Expense'),
      method: tx.method || 'UPI',
      desc: tx.desc,
      notes: 'Added via React App',
      amount: Math.abs(tx.amount),
      user: 'Gobinath'
    };

    dispatch({ type: 'ADD_TRANSACTION', payload: record });

    try {
      await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'addTransaction', data: record, apiKey: API_KEY })
      });
    } catch (e) {}
  }

  async function deleteTransaction(id) {
    dispatch({ type: 'DELETE_TRANSACTION', payload: id });
    try {
      await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'deleteTransaction', data: { id }, apiKey: API_KEY })
      });
    } catch (e) {}
  }

  const setTheme = (theme) => dispatch({ type: 'SET_THEME', payload: theme });
  const togglePrivacy = () => dispatch({ type: 'TOGGLE_PRIVACY' });

  return (
    <GlobalContext.Provider
      value={{
        transactions: state.transactions,
        theme: state.theme,
        privacyMode: state.privacyMode,
        addTransaction,
        deleteTransaction,
        setTheme,
        togglePrivacy,
        syncFromCloud
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
};
