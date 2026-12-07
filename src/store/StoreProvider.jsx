import { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import { reducer, T } from './reducer.js';
import { migrateState } from './migrate.js';
import { buildInitialState } from './initialState.js';
import { STORAGE } from '../config/constants.js';
import { load, save } from '../services/storage.js';

const StoreContext = createContext(null);
// Saved state is migrated, never discarded: an old (v1) save is backed up first, then upgraded in place.
const init = () => {
  const now = Date.now(), raw = load(STORAGE.STATE);
  if (raw && !raw.schemaVersion) save(STORAGE.BACKUP_V1, raw);
  return migrateState(raw, now) || buildInitialState(now);
};

export function StoreProvider({ children }) {
  const [state, rawDispatch] = useReducer(reducer, undefined, init);
  useEffect(() => { save(STORAGE.STATE, state); }, [state]); // changes persist after reload (spec 9.13)
  const value = useMemo(() => ({
    state,
    dispatch: (type, payload) => rawDispatch({ type, payload, now: Date.now() }),
    // Reset demo data: the current state is kept under a backup key first, then replaced by the seeded dataset.
    resetDemo: () => { save(STORAGE.BACKUP_RESET, state); rawDispatch({ type: T.RESET_DEMO, now: Date.now() }); },
  }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
export const useStore = () => { const v = useContext(StoreContext); if (!v) throw new Error('useStore outside StoreProvider'); return v; };
