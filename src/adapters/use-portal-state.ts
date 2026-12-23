import { useEffect, useRef, useState } from 'preact/hooks';
import { deriveFoldTotals } from '../domain/fold.ts';
import type { GateAction } from '../domain/types.ts';
import {
  PortalAdapterRouter,
  describeGateProvenance,
  type PortalRuntimeState,
} from './router.ts';

export interface PortalController {
  state: PortalRuntimeState;
  busy: boolean;
  decisionError: string | null;
  connectLiveSandbox: () => Promise<void>;
  approveAction: (action: GateAction) => Promise<void>;
  rejectAction: (action: GateAction) => Promise<void>;
  resetSandbox: () => Promise<void>;
}

export function usePortalController(
  initialState: PortalRuntimeState,
): PortalController {
  const [state, setState] = useState<PortalRuntimeState>(initialState);
  const [busy, setBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const routerRef = useRef<PortalAdapterRouter | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const getRouter = (): PortalAdapterRouter => {
    if (!routerRef.current) {
      const origin =
        typeof location !== 'undefined' && location.origin !== 'null'
          ? location.origin
          : '';
      routerRef.current = new PortalAdapterRouter({ origin });
    }
    return routerRef.current;
  };

  const refreshLiveSnapshot = async () => {
    const router = getRouter();
    const next = await router.initialize();
    setState(next);
    if (next.gateMode === 'live_connected') {
      unsubRef.current?.();
      unsubRef.current = router.liveGate.subscribeEvents(
        next.foldState,
        (updatedFold) => {
          const nextTotals = deriveFoldTotals(updatedFold);
          if (updatedFold.halted) {
            setDecisionError(updatedFold.problems.join('; '));
          }
          setState((prev) => {
            if (updatedFold.halted) {
              return {
                ...prev,
                mutationsEnabled: false,
                mutationDisabledReason:
                  'Event stream fold halted — reload or reconnect before mutating proposals',
                gateProvenance: describeGateProvenance(
                  'live_connected',
                  prev.sandbox,
                  updatedFold.lastSeq,
                  true,
                ),
              };
            }
            if (updatedFold.lastSeq < prev.totals.last_event_seq) {
              return prev;
            }
            return {
              ...prev,
              actions: [...updatedFold.actions.values()],
              ledgerEntries: [...updatedFold.ledgerEntries],
              receipts: [...updatedFold.receipts],
              totals: nextTotals,
              gateProvenance: describeGateProvenance(
                'live_connected',
                prev.sandbox,
                updatedFold.lastSeq,
                false,
              ),
            };
          });
        },
        () => {
          unsubRef.current?.();
          unsubRef.current = null;
          void refreshLiveSnapshot().catch(() => undefined);
        },
        { actions: next.actions, totals: next.totals },
      );
    }
  };

  useEffect(() => {
    void refreshLiveSnapshot().catch(() => undefined);
    return () => {
      unsubRef.current?.();
      unsubRef.current = null;
    };
  }, []);

  const connectLiveSandbox = async () => {
    setBusy(true);
    setDecisionError(null);
    try {
      const router = getRouter();
      const connected = await router.liveGate.connectSandbox();
      if (connected.mode === 'live_connected') {
        setState((prev) => ({
          ...prev,
          gateMode: 'live_connected',
          standaloneBannerVisible: false,
          canConnectLiveSandbox: false,
          mutationsEnabled: connected.sandbox.admission === 'open',
          mutationDisabledReason: null,
          config: connected.config,
          sandbox: connected.sandbox,
          actions: connected.actions,
          ledgerEntries: connected.entries,
          receipts: connected.receipts,
          totals: connected.totals,
          foldState: connected.foldState,
          gateProvenance: describeGateProvenance(
            'live_connected',
            connected.sandbox,
            connected.totals.last_event_seq,
          ),
        }));
        await refreshLiveSnapshot();
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const approveAction = async (action: GateAction) => {
    if (!state.mutationsEnabled) return;
    setBusy(true);
    setDecisionError(null);
    try {
      const router = getRouter();
      const reply = await router.liveGate.approveAction(
        action.action_id,
        state.sandbox.generation,
        action.payload_digest,
      );
      if (!reply.ok) {
        setDecisionError(
          `HTTP ${reply.status}: ${reply.body.error ?? 'approve_refused'}`,
        );
      } else if (!unsubRef.current) {
        await refreshLiveSnapshot();
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const rejectAction = async (action: GateAction) => {
    if (!state.mutationsEnabled) return;
    setBusy(true);
    setDecisionError(null);
    try {
      const router = getRouter();
      const reply = await router.liveGate.rejectAction(
        action.action_id,
        state.sandbox.generation,
      );
      if (!reply.ok) {
        setDecisionError(
          `HTTP ${reply.status}: ${reply.body.error ?? 'reject_refused'}`,
        );
      } else if (!unsubRef.current) {
        await refreshLiveSnapshot();
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const resetSandbox = async () => {
    if (!state.mutationsEnabled) return;
    setBusy(true);
    setDecisionError(null);
    try {
      const router = getRouter();
      const reply = await router.liveGate.resetSandbox();
      if (!reply.ok) {
        setDecisionError(
          `HTTP ${reply.status}: ${reply.body.error ?? 'reset_refused'}`,
        );
      } else {
        unsubRef.current?.();
        unsubRef.current = null;
        await refreshLiveSnapshot();
      }
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return {
    state,
    busy,
    decisionError,
    connectLiveSandbox,
    approveAction,
    rejectAction,
    resetSandbox,
  };
}
