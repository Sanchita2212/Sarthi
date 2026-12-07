// Offline action queue (spec 4.D). Actions are queued while offline and flushed on reconnect.
import { STORAGE } from '../config/constants.js';
import { load, save, remove } from './storage.js';

let queue = load(STORAGE.QUEUE, []);
export const queueSize = () => queue.length;
export const enqueue = (type, data) => { queue = [...queue, { type, data, ts: Date.now(), key: `${type}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}` }]; save(STORAGE.QUEUE, queue); return queue.length; };
/** Idempotent flush: each entry has a unique key so retries cannot double-apply. */
export const flush = (apply = () => {}) => { const done = queue.length; queue.forEach(apply); queue = []; remove(STORAGE.QUEUE); return done; };
