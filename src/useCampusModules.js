import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { requestElectricity, requestServices, requestTransactions } from './campusClient.js';
import { isNativeApp, refreshNativeState } from './nativeBridge.js';
import useNativeState from './useNativeState.js';

const EMPTY_ELECTRICITY = { state: 'idle', message: null, updatedAt: null, balanceFen: null, roomLabel: null, subsidyFen: null, unitPriceFen: null };
const EMPTY_SERVICES = { state: 'idle', message: null, items: [] };
const EMPTY_TRANSACTIONS = { state: 'idle', message: null, updatedAt: null, items: [], page: 1, pageSize: 10, hasMore: false };

export default function useCampusModules(campus, onSessionCheck) {
  const native = isNativeApp();
  const nativeState = useNativeState();
  const [electricity, setElectricity] = useState(EMPTY_ELECTRICITY);
  const [services, setServices] = useState(EMPTY_SERVICES);
  const [transactions, setTransactions] = useState(EMPTY_TRANSACTIONS);
  const generation = useRef(0);
  const enabled = useRef(false);
  const jobs = useRef({});
  const accountKey = campus.state === 'connected' ? JSON.stringify([campus.student?.displayName, campus.student?.studentNumberMasked]) : null;

  // Each resource owns its request and error; it cannot replace the main account snapshot.
  const load = useCallback(async (key, request, update, empty, extra = {}) => {
    if (!enabled.current) return;
    jobs.current[key]?.abort();
    const controller = new AbortController();
    jobs.current[key] = controller;
    const current = generation.current;
    update({ ...empty, ...extra, state: 'loading' });
    try {
      const result = await request(controller.signal);
      if (controller.signal.aborted || current !== generation.current) return;
      update(result);
      return result;
    } catch (error) {
      if (controller.signal.aborted || current !== generation.current) return;
      const result = { ...empty, ...extra, state: 'error', message: error instanceof TypeError || error instanceof SyntaxError ? '暂时无法读取，请重试。' : error.message };
      update(result);
      return result;
    }
  }, []);

  const loadElectricity = useCallback(() => load('electricity', signal => requestElectricity(signal, onSessionCheck), setElectricity, EMPTY_ELECTRICITY), [load, onSessionCheck]);
  const loadServices = useCallback(() => load('services', signal => requestServices(signal, onSessionCheck), setServices, EMPTY_SERVICES), [load, onSessionCheck]);
  const loadTransactions = useCallback((page = 1) => load('transactions', signal => requestTransactions(page, 10, signal, onSessionCheck), setTransactions, EMPTY_TRANSACTIONS, { page }), [load, onSessionCheck]);

  useLayoutEffect(() => {
    generation.current += 1;
    Object.values(jobs.current).forEach(controller => controller.abort());
    jobs.current = {};
    enabled.current = !native && campus.state === 'connected';
    setElectricity(EMPTY_ELECTRICITY);
    setServices(EMPTY_SERVICES);
    setTransactions(EMPTY_TRANSACTIONS);
    if (enabled.current) { loadElectricity(); loadServices(); }
    return () => {
      generation.current += 1;
      enabled.current = false;
      Object.values(jobs.current).forEach(controller => controller.abort());
    };
  }, [native, campus.state, accountKey, loadElectricity, loadServices]);

  if (native) return {
    electricity: nativeState.electricity || { ...EMPTY_ELECTRICITY, state: 'official' },
    services: nativeState.services || { ...EMPTY_SERVICES, state: 'ready' }, transactions: EMPTY_TRANSACTIONS,
    loadElectricity: refreshNativeState, loadServices: refreshNativeState, loadTransactions: refreshNativeState,
  };
  return { electricity, services, transactions, loadElectricity, loadServices, loadTransactions };
}
