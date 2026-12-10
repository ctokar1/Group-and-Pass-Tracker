import type { SpotlightWinnerInfo } from '../components/ProjectorOverlay';

export type SmartboardScreen = 'groups' | 'passes' | 'checklist' | 'timer';
export type SyncPeerRole = 'presentation' | 'controller' | 'workspace';

export interface TimerSyncSnapshot {
  timerMode: 'single' | 'chained';
  stageIndex: number;
  secondsRemaining: number;
  customDurationSeconds: number;
  totalPhaseSeconds: number;
  minInput: string;
  secInput: string;
  timerRunning: boolean;
  timerCompleted: boolean;
  showInlineTimer: boolean;
  updatedAtMs: number;
}

export interface LivePresentationState {
  screen: SmartboardScreen;
  projectorLayout: 'grid' | 'floorplan';
  textScale: number;
  showNoiseMeter: boolean;
  showAbsentPanel: boolean;
  fistOpen: boolean;
  showChecklistSidebar?: boolean;
  spotlightWinner: SpotlightWinnerInfo | null;
  timerSnapshot: TimerSyncSnapshot | null;
}

export type LiveSyncMessage =
  | {
      type: 'HELLO';
      tabId: string;
      role: SyncPeerRole;
      activePresentation: boolean;
      sentAt: number;
    }
  | {
      type: 'BYE';
      tabId: string;
      sentAt: number;
    }
  | {
      type: 'REQUEST_STATE';
      tabId: string;
      sentAt: number;
    }
  | {
      type: 'STATE_PATCH';
      tabId: string;
      patch: Partial<LivePresentationState>;
      sentAt: number;
    }
  | {
      type: 'TIMER_SYNC';
      tabId: string;
      timer: TimerSyncSnapshot;
      sentAt: number;
    }
  | {
      type: 'RUN_SPOTLIGHT';
      tabId: string;
      triggerId: number;
      sentAt: number;
    }
  | {
      type: 'TRIGGER_FIST';
      tabId: string;
      open: boolean;
      sentAt: number;
    };

const CHANNEL_NAME = 'tiger_classroom_live_sync_v1';
const STORAGE_KEY = 'tiger_classroom_live_sync_msg_v1';

export function createSyncTabId(): string {
  return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createLiveSyncTransport(
  onMessage: (msg: LiveSyncMessage) => void
): {
  post: (msg: LiveSyncMessage) => void;
  close: () => void;
} {
  let channel: BroadcastChannel | null = null;

  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<LiveSyncMessage>) => {
        if (event.data && typeof event.data === 'object' && 'type' in event.data) {
          onMessage(event.data);
        }
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as LiveSyncMessage;
      if (parsed && typeof parsed === 'object' && 'type' in parsed) {
        onMessage(parsed);
      }
    } catch {
      // ignore malformed messages
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  const post = (msg: LiveSyncMessage) => {
    if (channel) {
      try {
        channel.postMessage(msg);
      } catch {
        // ignore channel post errors
      }
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(msg));
      } catch {
        // ignore storage quota/privacy mode errors
      }
    }
  };

  const close = () => {
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
      channel = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };

  return { post, close };
}
