export default (state, action) => {
  switch (action.type) {
    case 'SET_TRANSACTIONS':
      return { ...state, transactions: action.payload, loading: false };
    case 'ADD_TRANSACTION':
      return { ...state, transactions: [action.payload, ...state.transactions] };
    case 'DELETE_TRANSACTION':
      return {
        ...state,
        transactions: state.transactions.filter(tx => String(tx.id) !== String(action.payload))
      };
    case 'SET_THEME':
      return { ...state, theme: action.payload };
    case 'TOGGLE_PRIVACY':
      return { ...state, privacyMode: !state.privacyMode };
    default:
      return state;
  }
};
