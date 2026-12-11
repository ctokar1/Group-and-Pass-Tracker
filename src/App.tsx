import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  isAuthorizedTeacherUser,
  signOutTeacher,
} from './lib/firebase';
import {
  addStudent,
  adjustStudentPassCount,
  applyChecklistToAllSections,
  applyDefaultGroupingToAllSections,
  applyFloorPlanToAllSections,
  batchApplyStudentProfiles,
  batchUpdateSectionsOrderAndNames,
  bulkAddStudents,
  clearPassLogs,
  createSection,
  deletePassLogEntry,
  deleteSection,
  deleteStudent,
  ensureWorkspaceAndSeed,
  importBackupToFirestore,
  issueStudentPass,
  markAllAttendance,
  markStudentAbsentAndRemoveFromGroups,
  renameSection,
  renameStudent,
  resetQuarterPasses,
  returnStudentPass,
  sanitizeWorkspaceSettings,
  setActiveSection,
  subscribePassLogs,
  subscribeSections,
  subscribeStudents,
  subscribeWorkspace,
  toggleStudentAttendance,
  updatePassLogEntry,
  updateSectionChecklist,
  updateSectionFloorPlan,
  updateSectionGroups,
  updateSectionPairRules,
  updateSectionPassQueue,
  updateSectionPassStoplight,
  updateSectionSettings,
  updateSectionSpotlightDeck,
  updateStudentBadgeCode,
  updateStudentProfile,
  updateWorkspaceLiveDisplay,
  updateWorkspaceSettings,
  type LegacyOrCloudBackupSection,
  type StudentProfileInput,
} from './lib/classroomService';
import {
  clearGroupRoles,
  dropStudentIntoOpenSeat,
  generateColorGroups,
  rotateGroupRoles,
} from './lib/grouping';
import { evaluateBellSchedule } from './lib/bellSchedule';
import {
  LIMITS,
  PASS_STOPLIGHT_OPTIONS,
  WORKSPACE_ID,
  type ActiveTab,
  type AppSettings,
  type AttendanceStatus,
  type ChecklistItem,
  type ClassSectionDoc,
  type FloorPlanLayout,
  type LiveDisplayConfig,
  type PassAction,
  type PassDestination,
  type PassLogDoc,
  type PassStoplightStatus,
  type StudentDoc,
  type ThemeId,
  type ToastMessage,
  type WorkspaceDoc,
} from './types/classroom';
import { AuthGate } from './components/AuthGate';
import { HeaderBar } from './components/HeaderBar';
import { ColorGroupsTab } from './components/ColorGroupsTab';
import { ClassRosterTab } from './components/ClassRosterTab';
import { HallPassesTab } from './components/HallPassesTab';
import { ChecklistTab } from './components/ChecklistTab';
import { ChecklistDisplay } from './components/ChecklistDisplay';
import { PassMonitorBoard } from './components/PassMonitorBoard';
import { FullScreenPassDisplay } from './components/FullScreenPassDisplay';
import {
  playProjectorChime,
  ProjectorOverlay,
  type SpotlightWinnerInfo,
} from './components/ProjectorOverlay';
import {
  AddSectionModal,
  EditClassNamesModal,
  ProjectorRulesModal,
  QuickMoveModal,
  ResetPassesModal,
} from './components/Modals';
import {
  StudentHistoryModal,
  type StudentHistoryTarget,
} from './components/StudentHistoryModal';
import {
  ReferralsTab,
  type ReferralTabInitialContext,
} from './components/ReferralsTab';
import { StudentInfoModal } from './components/StudentInfoModal';
import { StudentInfoUploadModal } from './components/StudentInfoUploadModal';
import { SettingsModal, type SettingsSubTab } from './components/SettingsModal';
import {
  ClearHistoryModal,
  EditPassLogModal,
} from './components/PassHistoryModals';
import { ShortcutsModal } from './components/ShortcutsModal';
import { PopoutTimerDisplay } from './components/PopoutTimerDisplay';
import { SmartboardPresentationView } from './components/SmartboardPresentationView';
import { SmartboardRemoteBar } from './components/SmartboardRemoteBar';
import { useClassroomTimer, type ClassroomTimerControls } from './hooks/useClassroomTimer';
import {
  createLiveSyncTransport,
  createSyncTabId,
  type LivePresentationState,
  type LiveSyncMessage,
  type SmartboardScreen,
  type SyncPeerRole,
  type TimerSyncSnapshot,
} from './lib/liveDisplaySync';

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

function formatToastError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return 'Could not save changes. Please try again.';
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      const msg = parsed.error.trim();
      if (/missing or insufficient permissions/i.test(msg)) {
        return 'Permission denied — could not save changes. Please verify your sign-in and try again.';
      }
      if (/quota exceeded/i.test(msg)) {
        return 'Daily Firestore quota reached. Please try again later.';
      }
      return msg;
    }
  } catch {
    // plain non-JSON error message
  }
  if (/missing or insufficient permissions/i.test(raw)) {
    return 'Permission denied — could not save changes. Please verify your sign-in and try again.';
  }
  return raw;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceDoc | null>(null);
  const [sections, setSections] = useState<ClassSectionDoc[]>([]);
  const [students, setStudents] = useState<StudentDoc[]>([]);
  const studentsCacheRef = useRef<Record<string, StudentDoc[]>>({});
  const [optimisticSectionPatches, setOptimisticSectionPatches] = useState<
    Record<string, Partial<ClassSectionDoc>>
  >({});
  const optimisticSeqRef = useRef<Record<string, number>>({});
  const [passLogs, setPassLogs] = useState<PassLogDoc[]>([]);
  const [syncing, setSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const saved = sessionStorage.getItem('tiger_active_tab');
    if (
      saved === 'groups' ||
      saved === 'roster' ||
      saved === 'passes' ||
      saved === 'checklist' ||
      saved === 'referrals'
    ) {
      return saved;
    }
    if (saved === 'settings') return 'groups';
    if (saved === 'history') return 'passes';
    return 'passes';
  });

  const [projectorOpen, setProjectorOpen] = useState(false);
  const [spotlightTrigger, setSpotlightTrigger] = useState(0);
  const [timerToggleTrigger, setTimerToggleTrigger] = useState(0);
  const [fistToFiveTrigger, setFistToFiveTrigger] = useState(0);
  const [projectorRulesOpen, setProjectorRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialSubTab, setSettingsInitialSubTab] =
    useState<SettingsSubTab>('themes');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [editClassesOpen, setEditClassesOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<PassLogDoc | null>(null);
  const [passBoardModalOpen, setPassBoardModalOpen] = useState(false);
  const [fullScreenPassOpen, setFullScreenPassOpen] = useState(false);
  const [checklistPresentationOpen, setChecklistPresentationOpen] = useState(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const [timerPopoutOpen, setTimerPopoutOpen] = useState(false);
  const [timerPipContainer, setTimerPipContainer] = useState<HTMLElement | null>(null);
  const timerPipWindowRef = useRef<Window | null>(null);
  const [quickMoveTarget, setQuickMoveTarget] = useState<{
    studentId: string;
    currentGroupId: string;
  } | null>(null);
  const [spotlightWinner, setSpotlightWinner] = useState<SpotlightWinnerInfo | null>(null);
  const [historyTarget, setHistoryTarget] = useState<StudentHistoryTarget | null>(null);
  const [infoModalStudentId, setInfoModalStudentId] = useState<string | null>(null);
  const [reportUploadOpen, setReportUploadOpen] = useState(false);
  const [referralTabContext, setReferralTabContext] =
    useState<ReferralTabInitialContext | null>(null);
  const referralReqCounterRef = useRef(0);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const alertedOverdueKeysRef = useRef<Set<string>>(new Set());
  const lastAutoSwitchedTargetRef = useRef<string | null>(null);
  const pendingPassStudentIdsRef = useRef<Set<string>>(new Set());

  const [previewTheme, setPreviewTheme] = useState<ThemeId | null>(null);
  const [cachedTheme] = useState<ThemeId>(() => {
    if (typeof window === 'undefined') return 'gold';
    const raw = localStorage.getItem('tiger_theme_id');
    if (
      raw === 'gold' ||
      raw === 'sapphire' ||
      raw === 'emerald' ||
      raw === 'violet' ||
      raw === 'crimson' ||
      raw === 'tangerine'
    ) {
      return raw;
    }
    return 'gold';
  });
  const hasInitializedTabRef = useRef(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const viewMode = useMemo(() => {
    if (typeof window === 'undefined') return 'app';
    const raw = new URLSearchParams(window.location.search).get('view');
    if (raw === 'passboard' || raw === 'presentation' || raw === 'controller') {
      return raw;
    }
    return 'app';
  }, []);

  const isPassBoardMode = viewMode === 'passboard';
  const isPresentationMode = viewMode === 'presentation';
  const isControllerMode = viewMode === 'controller';

  const standaloneBoardUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?view=passboard';
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'passboard');
    return url.toString();
  }, []);

  const presentationUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?view=presentation';
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'presentation');
    return url.toString();
  }, []);

  const controllerUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?view=controller';
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'controller');
    return url.toString();
  }, []);

  const fullAppUrl = useMemo(() => {
    if (typeof window === 'undefined') return './';
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    return url.toString();
  }, []);

  // Cross-tab Live Smartboard <-> Controller Sync State
  const syncTabIdRef = useRef<string>(createSyncTabId());
  const syncTransportRef = useRef<ReturnType<typeof createLiveSyncTransport> | null>(null);
  const peersRef = useRef<
    Map<string, { role: SyncPeerRole; activePresentation: boolean; lastSeen: number }>
  >(new Map());
  const [smartboardConnected, setSmartboardConnected] = useState(false);
  const [controllerConnected, setControllerConnected] = useState(false);

  const [presentationScreen, setPresentationScreen] = useState<SmartboardScreen>('groups');
  const [liveProjectorLayout, setLiveProjectorLayout] = useState<'grid' | 'floorplan'>('grid');
  const [liveChecklistSidebar, setLiveChecklistSidebar] = useState(false);
  const [liveTextScale, setLiveTextScale] = useState<number>(() => {
    if (typeof window === 'undefined') return 2;
    const saved = Number(window.localStorage.getItem('tiger_projector_scale_v2'));
    return Number.isFinite(saved) && saved >= 1 && saved <= 5 ? Math.round(saved) : 2;
  });
  const [liveNoiseMeter, setLiveNoiseMeter] = useState(false);
  const [liveAbsentPanel, setLiveAbsentPanel] = useState(false);
  const [liveFistOpen, setLiveFistOpen] = useState(false);

  const lastAppliedLiveDisplayMsRef = useRef<number>(0);
  const lastSpotlightTriggerAtRef = useRef<number>(0);
  const lastRemoteTimerAtRef = useRef<number>(0);
  const timerFirestoreTimeoutRef = useRef<number | null>(null);
  const liveDisplayConfigRef = useRef<LiveDisplayConfig>({
    screen: 'groups',
    projectorLayout: 'grid',
    showChecklistSidebar: false,
    textScale: 2,
    showNoiseMeter: false,
    showAbsentPanel: false,
    fistOpen: false,
    spotlightTriggerAt: 0,
    spotlightWinner: null,
    updatedByTabId: syncTabIdRef.current,
    updatedAtMs: 0,
  });

  if (fatalError) {
    throw fatalError;
  }

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    sessionStorage.setItem('tiger_active_tab', tab);
  };

  const openSettings = useCallback((subTab: SettingsSubTab = 'themes') => {
    setSettingsInitialSubTab(subTab);
    setSettingsOpen(true);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setWorkspaceReady(false);
        setWorkspace(null);
        setSections([]);
        setStudents([]);
        setPassLogs([]);
      }
    });
    return () => unsub();
  }, []);

  const isAuthorized = useMemo(() => isAuthorizedTeacherUser(user), [user]);
  const teacherEmail = useMemo(() => (user?.email || '').trim().toLowerCase(), [user]);

  // Seed & subscribe to shared workspace, sections, and passLogs when authorized
  useEffect(() => {
    if (!authReady || !user || !isAuthorized || !teacherEmail) return;

    let cancelled = false;
    let unsubWorkspace: (() => void) | undefined;
    let unsubSections: (() => void) | undefined;
    let unsubLogs: (() => void) | undefined;

    (async () => {
      try {
        await ensureWorkspaceAndSeed(teacherEmail);
        if (cancelled) return;
        setWorkspaceReady(true);

        unsubWorkspace = subscribeWorkspace(
          (ws) => setWorkspace(ws),
          (err) => setFatalError(err)
        );
        unsubSections = subscribeSections(
          (secs) => setSections(secs),
          (err) => setFatalError(err)
        );
        unsubLogs = subscribePassLogs(
          (logs) => setPassLogs(logs),
          (err) => setFatalError(err)
        );
      } catch (err) {
        if (!cancelled) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubWorkspace?.();
      unsubSections?.();
      unsubLogs?.();
    };
  }, [authReady, user, isAuthorized, teacherEmail]);

  const mergedSections = useMemo(
    () =>
      sections
        .map((sec) => {
          const optPatch = optimisticSectionPatches[sec.id];
          return optPatch ? { ...sec, ...optPatch } : sec;
        })
        .sort(
          (a, b) =>
            (Number(a.order) || 0) - (Number(b.order) || 0) ||
            a.name.localeCompare(b.name) ||
            a.id.localeCompare(b.id)
        ),
    [sections, optimisticSectionPatches]
  );

  const activeSection = useMemo(() => {
    if (mergedSections.length === 0) return undefined;
    const match = workspace?.activeSectionId
      ? mergedSections.find((s) => s.id === workspace.activeSectionId)
      : undefined;
    return match || mergedSections[0];
  }, [mergedSections, workspace]);

  // Subscribe to students of the active section (using per-section cache to avoid empty-state flicker on switch)
  useEffect(() => {
    if (!workspaceReady || !activeSection?.id) {
      setStudents([]);
      return;
    }

    const secId = activeSection.id;
    const cached = studentsCacheRef.current[secId];
    if (cached) {
      setStudents(cached);
    }

    const unsub = subscribeStudents(
      secId,
      (list) => {
        studentsCacheRef.current[secId] = list;
        setStudents(list);
      },
      (err) => setFatalError(err)
    );
    return () => unsub();
  }, [workspaceReady, activeSection?.id]);

  const appSettings = useMemo(
    () => sanitizeWorkspaceSettings(workspace?.settings),
    [workspace?.settings]
  );

  const migratedRolesDefaultRef = useRef(false);
  useEffect(() => {
    if (!workspaceReady || !workspace?.settings || !teacherEmail || migratedRolesDefaultRef.current) {
      return;
    }
    const tab = workspace.settings.defaultTab as string | undefined;
    const hasValidTab =
      tab === 'groups' ||
      tab === 'roster' ||
      tab === 'passes' ||
      tab === 'checklist' ||
      tab === 'referrals';
    if (workspace.settings.rolesOptInDefaulted === true && hasValidTab) {
      return;
    }
    migratedRolesDefaultRef.current = true;
    void updateWorkspaceSettings(appSettings, teacherEmail).catch(() => {
      // ignore background migration failure; sanitizer still defaults cleanly in UI
    });
  }, [workspaceReady, workspace?.settings, teacherEmail, appSettings]);

  const handleTimerFinishedToast = useCallback(
    (phaseTitle?: string) => {
      showToast(phaseTitle ? `🔔 Phase Complete: ${phaseTitle}` : "🔔 Time's Up!");
    },
    [showToast]
  );

  const handleLocalTimerSync = useCallback(
    (snapshot: TimerSyncSnapshot) => {
      syncTransportRef.current?.post({
        type: 'TIMER_SYNC',
        tabId: syncTabIdRef.current,
        timer: snapshot,
        sentAt: Date.now(),
      });
      if (!workspaceReady || !teacherEmail || isPassBoardMode) return;
      if (timerFirestoreTimeoutRef.current !== null) {
        window.clearTimeout(timerFirestoreTimeoutRef.current);
      }
      timerFirestoreTimeoutRef.current = window.setTimeout(() => {
        timerFirestoreTimeoutRef.current = null;
        const now = Date.now();
        const prev = liveDisplayConfigRef.current;
        const nextPayload: LiveDisplayConfig = {
          ...prev,
          updatedByTabId: syncTabIdRef.current,
          updatedAtMs: now,
          timer: {
            timerMode: snapshot.timerMode,
            stageIndex: snapshot.stageIndex,
            secondsRemaining: snapshot.secondsRemaining,
            customDurationSeconds: snapshot.customDurationSeconds,
            totalPhaseSeconds: snapshot.totalPhaseSeconds,
            timerRunning: snapshot.timerRunning,
            timerCompleted: snapshot.timerCompleted,
            showInlineTimer: snapshot.showInlineTimer,
            updatedAtMs: snapshot.updatedAtMs,
          },
        };
        liveDisplayConfigRef.current = nextPayload;
        lastAppliedLiveDisplayMsRef.current = now;
        void updateWorkspaceLiveDisplay(nextPayload, teacherEmail).catch(() => {
          // ignore background timer sync failure
        });
      }, 1000);
    },
    [workspaceReady, teacherEmail, isPassBoardMode]
  );

  useEffect(() => {
    return () => {
      if (timerFirestoreTimeoutRef.current !== null) {
        window.clearTimeout(timerFirestoreTimeoutRef.current);
      }
    };
  }, []);

  const classroomTimer = useClassroomTimer({
    defaultTimerSeconds: appSettings.defaultTimerSeconds,
    timerSoundEnabled: appSettings.timerSoundEnabled,
    timerStages: appSettings.timerStages,
    onTimerFinished: handleTimerFinishedToast,
    onLocalChange: handleLocalTimerSync,
  });

  const classroomTimerRef = useRef<ClassroomTimerControls>(classroomTimer);
  classroomTimerRef.current = classroomTimer;

  const livePresentationSnapshotRef = useRef<LivePresentationState>({
    screen: presentationScreen,
    projectorLayout: liveProjectorLayout,
    showChecklistSidebar: liveChecklistSidebar,
    textScale: liveTextScale,
    showNoiseMeter: liveNoiseMeter,
    showAbsentPanel: liveAbsentPanel,
    fistOpen: liveFistOpen,
    spotlightWinner,
    timerSnapshot: null,
  });
  livePresentationSnapshotRef.current = {
    screen: fullScreenPassOpen
      ? 'passes'
      : checklistPresentationOpen
      ? 'checklist'
      : timerPopoutOpen
      ? 'timer'
      : presentationScreen,
    projectorLayout: liveProjectorLayout,
    showChecklistSidebar: liveChecklistSidebar,
    textScale: liveTextScale,
    showNoiseMeter: liveNoiseMeter,
    showAbsentPanel: liveAbsentPanel,
    fistOpen: liveFistOpen,
    spotlightWinner,
    timerSnapshot: null,
  };

  const isPresentationActiveHere =
    isPresentationMode ||
    projectorOpen ||
    fullScreenPassOpen ||
    checklistPresentationOpen ||
    timerPopoutOpen;
  const isPresentationActiveHereRef = useRef(isPresentationActiveHere);
  isPresentationActiveHereRef.current = isPresentationActiveHere;

  const localModalFlagsRef = useRef({
    projectorOpen,
    fullScreenPassOpen,
    checklistPresentationOpen,
    timerPopoutOpen,
  });
  localModalFlagsRef.current = {
    projectorOpen,
    fullScreenPassOpen,
    checklistPresentationOpen,
    timerPopoutOpen,
  };

  const broadcastStatePatch = useCallback((patch: Partial<LivePresentationState>) => {
    syncTransportRef.current?.post({
      type: 'STATE_PATCH',
      tabId: syncTabIdRef.current,
      patch,
      sentAt: Date.now(),
    });
  }, []);

  const persistLiveDisplay = useCallback(
    (patch: Partial<LiveDisplayConfig>, transportPatch?: Partial<LivePresentationState>) => {
      const now = Date.now();
      const prev = liveDisplayConfigRef.current;
      const merged: LiveDisplayConfig = {
        ...prev,
        ...patch,
        updatedByTabId: syncTabIdRef.current,
        updatedAtMs: now,
      };
      liveDisplayConfigRef.current = merged;
      lastAppliedLiveDisplayMsRef.current = now;

      const bcPatch: Partial<LivePresentationState> = transportPatch ?? {
        ...(patch.screen !== undefined ? { screen: patch.screen } : {}),
        ...(patch.projectorLayout !== undefined ? { projectorLayout: patch.projectorLayout } : {}),
        ...(patch.showChecklistSidebar !== undefined
          ? { showChecklistSidebar: patch.showChecklistSidebar }
          : {}),
        ...(patch.textScale !== undefined ? { textScale: patch.textScale } : {}),
        ...(patch.showNoiseMeter !== undefined ? { showNoiseMeter: patch.showNoiseMeter } : {}),
        ...(patch.showAbsentPanel !== undefined ? { showAbsentPanel: patch.showAbsentPanel } : {}),
        ...(patch.fistOpen !== undefined ? { fistOpen: patch.fistOpen } : {}),
        ...('spotlightWinner' in patch ? { spotlightWinner: patch.spotlightWinner ?? null } : {}),
      };
      if (Object.keys(bcPatch).length > 0) {
        broadcastStatePatch(bcPatch);
      }

      if (workspaceReady && teacherEmail && !isPassBoardMode) {
        void updateWorkspaceLiveDisplay(merged, teacherEmail).catch(() => {
          // ignore transient sync error; local BroadcastChannel remains active
        });
      }
    },
    [broadcastStatePatch, workspaceReady, teacherEmail, isPassBoardMode]
  );

  // Sync Firestore workspace.liveDisplay -> Smartboard & Laptop Remote UI across devices/tabs
  useEffect(() => {
    if (!workspaceReady || isPassBoardMode) return;
    const ld = workspace?.liveDisplay;
    if (!ld) return;
    if (ld.updatedByTabId === syncTabIdRef.current) return;
    if (ld.updatedAtMs <= lastAppliedLiveDisplayMsRef.current) return;

    lastAppliedLiveDisplayMsRef.current = ld.updatedAtMs;
    liveDisplayConfigRef.current = ld;

    setPresentationScreen(ld.screen);
    const modalFlags = localModalFlagsRef.current;
    if (
      !isPresentationMode &&
      (modalFlags.projectorOpen ||
        modalFlags.fullScreenPassOpen ||
        modalFlags.checklistPresentationOpen ||
        modalFlags.timerPopoutOpen)
    ) {
      if (ld.screen === 'groups') {
        setFullScreenPassOpen(false);
        setChecklistPresentationOpen(false);
        setTimerPopoutOpen(false);
        setProjectorOpen(true);
      } else if (ld.screen === 'passes') {
        setProjectorOpen(false);
        setChecklistPresentationOpen(false);
        setTimerPopoutOpen(false);
        setFullScreenPassOpen(true);
      } else if (ld.screen === 'checklist') {
        setProjectorOpen(false);
        setFullScreenPassOpen(false);
        setTimerPopoutOpen(false);
        setChecklistPresentationOpen(true);
      } else if (ld.screen === 'timer') {
        setProjectorOpen(false);
        setFullScreenPassOpen(false);
        setChecklistPresentationOpen(false);
        setTimerPopoutOpen(true);
      }
    }

    setLiveProjectorLayout(ld.projectorLayout);
    setLiveChecklistSidebar(Boolean(ld.showChecklistSidebar));
    setLiveTextScale(ld.textScale);
    try {
      window.localStorage.setItem('tiger_projector_scale_v2', String(ld.textScale));
    } catch {
      // ignore
    }
    setLiveNoiseMeter(ld.showNoiseMeter);
    setLiveAbsentPanel(ld.showAbsentPanel);
    setLiveFistOpen(ld.fistOpen);
    setSpotlightWinner(ld.spotlightWinner ?? null);

    if (
      ld.spotlightTriggerAt > 0 &&
      ld.spotlightTriggerAt > lastSpotlightTriggerAtRef.current &&
      Date.now() - ld.spotlightTriggerAt < 15000
    ) {
      lastSpotlightTriggerAtRef.current = ld.spotlightTriggerAt;
      if (isPresentationMode || localModalFlagsRef.current.projectorOpen) {
        setPresentationScreen('groups');
        setSpotlightTrigger((n) => n + 1);
      }
    }

    if (ld.timer && ld.timer.updatedAtMs > lastRemoteTimerAtRef.current) {
      lastRemoteTimerAtRef.current = ld.timer.updatedAtMs;
      const secs = ld.timer.secondsRemaining;
      classroomTimerRef.current.applyRemoteSnapshot({
        ...ld.timer,
        minInput: String(Math.floor(secs / 60)),
        secInput: String(secs % 60).padStart(2, '0'),
      });
    }
  }, [
    workspaceReady,
    isPassBoardMode,
    workspace?.liveDisplay,
    isPresentationMode,
  ]);

  // Initialize cross-tab BroadcastChannel sync & presence heartbeat
  useEffect(() => {
    if (!workspaceReady || isPassBoardMode) return;

    const myRole: SyncPeerRole = isPresentationMode
      ? 'presentation'
      : isControllerMode
      ? 'controller'
      : 'workspace';

    const recomputePeers = () => {
      const cutoff = Date.now() - 6500;
      let hasSmartboard = false;
      let hasController = false;
      for (const [id, info] of peersRef.current.entries()) {
        if (info.lastSeen < cutoff) {
          peersRef.current.delete(id);
          continue;
        }
        if (info.role === 'presentation' || info.activePresentation) {
          hasSmartboard = true;
        }
        if (info.role === 'controller' || info.role === 'workspace') {
          hasController = true;
        }
      }
      setSmartboardConnected(hasSmartboard);
      setControllerConnected(hasController);
    };

    const transport = createLiveSyncTransport((msg: LiveSyncMessage) => {
      if (msg.tabId === syncTabIdRef.current) return;

      if (msg.type === 'HELLO') {
        const wasKnown = peersRef.current.has(msg.tabId);
        peersRef.current.set(msg.tabId, {
          role: msg.role,
          activePresentation: msg.activePresentation,
          lastSeen: Date.now(),
        });
        recomputePeers();
        if (!wasKnown && isPresentationActiveHereRef.current) {
          transport.post({
            type: 'STATE_PATCH',
            tabId: syncTabIdRef.current,
            patch: livePresentationSnapshotRef.current,
            sentAt: Date.now(),
          });
          transport.post({
            type: 'TIMER_SYNC',
            tabId: syncTabIdRef.current,
            timer: classroomTimerRef.current.getSnapshot(),
            sentAt: Date.now(),
          });
        }
        return;
      }

      if (msg.type === 'BYE') {
        peersRef.current.delete(msg.tabId);
        recomputePeers();
        return;
      }

      if (msg.type === 'REQUEST_STATE') {
        if (isPresentationActiveHereRef.current) {
          transport.post({
            type: 'STATE_PATCH',
            tabId: syncTabIdRef.current,
            patch: livePresentationSnapshotRef.current,
            sentAt: Date.now(),
          });
          transport.post({
            type: 'TIMER_SYNC',
            tabId: syncTabIdRef.current,
            timer: classroomTimerRef.current.getSnapshot(),
            sentAt: Date.now(),
          });
        }
        return;
      }

      if (msg.type === 'STATE_PATCH') {
        const p = msg.patch;
        if (p.screen !== undefined) {
          setPresentationScreen(p.screen);
          const modalFlags = localModalFlagsRef.current;
          if (
            !isPresentationMode &&
            (modalFlags.projectorOpen ||
              modalFlags.fullScreenPassOpen ||
              modalFlags.checklistPresentationOpen ||
              modalFlags.timerPopoutOpen)
          ) {
            if (p.screen === 'groups') {
              setFullScreenPassOpen(false);
              setChecklistPresentationOpen(false);
              setTimerPopoutOpen(false);
              setProjectorOpen(true);
            } else if (p.screen === 'passes') {
              setProjectorOpen(false);
              setChecklistPresentationOpen(false);
              setTimerPopoutOpen(false);
              setFullScreenPassOpen(true);
            } else if (p.screen === 'checklist') {
              setProjectorOpen(false);
              setFullScreenPassOpen(false);
              setTimerPopoutOpen(false);
              setChecklistPresentationOpen(true);
            } else if (p.screen === 'timer') {
              setProjectorOpen(false);
              setFullScreenPassOpen(false);
              setChecklistPresentationOpen(false);
              setTimerPopoutOpen(true);
            }
          }
        }
        if (p.projectorLayout !== undefined) setLiveProjectorLayout(p.projectorLayout);
        if (p.showChecklistSidebar !== undefined) setLiveChecklistSidebar(p.showChecklistSidebar);
        if (p.textScale !== undefined) {
          setLiveTextScale(p.textScale);
          try {
            window.localStorage.setItem('tiger_projector_scale_v2', String(p.textScale));
          } catch {
            // ignore
          }
        }
        if (p.showNoiseMeter !== undefined) setLiveNoiseMeter(p.showNoiseMeter);
        if (p.showAbsentPanel !== undefined) setLiveAbsentPanel(p.showAbsentPanel);
        if (p.fistOpen !== undefined) setLiveFistOpen(p.fistOpen);
        if ('spotlightWinner' in p) {
          setSpotlightWinner(p.spotlightWinner ?? null);
        }
        return;
      }

      if (msg.type === 'TIMER_SYNC') {
        classroomTimerRef.current.applyRemoteSnapshot(msg.timer);
        return;
      }

      if (msg.type === 'RUN_SPOTLIGHT') {
        if (isPresentationMode || localModalFlagsRef.current.projectorOpen) {
          setPresentationScreen('groups');
          setSpotlightTrigger((n) => n + 1);
        }
        return;
      }

      if (msg.type === 'TRIGGER_FIST') {
        setLiveFistOpen(msg.open);
      }
    });

    syncTransportRef.current = transport;

    const sendHello = () => {
      transport.post({
        type: 'HELLO',
        tabId: syncTabIdRef.current,
        role: myRole,
        activePresentation: isPresentationActiveHereRef.current,
        sentAt: Date.now(),
      });
    };

    sendHello();
    transport.post({
      type: 'REQUEST_STATE',
      tabId: syncTabIdRef.current,
      sentAt: Date.now(),
    });

    const heartbeatId = window.setInterval(() => {
      sendHello();
      recomputePeers();
    }, 2000);

    const handleBeforeUnload = () => {
      transport.post({
        type: 'BYE',
        tabId: syncTabIdRef.current,
        sentAt: Date.now(),
      });
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.clearInterval(heartbeatId);
      handleBeforeUnload();
      transport.close();
      syncTransportRef.current = null;
    };
  }, [
    workspaceReady,
    isPassBoardMode,
    isPresentationMode,
    isControllerMode,
  ]);

  const effectiveTheme: ThemeId =
    previewTheme ?? (workspaceReady ? appSettings.theme : cachedTheme);

  // Keep DOM and PiP window theme attributes synchronized
  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    if (workspaceReady && !previewTheme) {
      try {
        localStorage.setItem('tiger_theme_id', effectiveTheme);
      } catch {
        // ignore storage errors
      }
    }
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.document.documentElement.dataset.theme = effectiveTheme;
    }
    if (timerPipWindowRef.current && !timerPipWindowRef.current.closed) {
      timerPipWindowRef.current.document.documentElement.dataset.theme = effectiveTheme;
    }
  }, [effectiveTheme, workspaceReady, previewTheme]);

  // Apply configured default starting tab on fresh session
  useEffect(() => {
    if (!workspaceReady || hasInitializedTabRef.current) return;
    hasInitializedTabRef.current = true;
    const saved = sessionStorage.getItem('tiger_active_tab');
    if (!saved && appSettings.defaultTab) {
      setActiveTab(appSettings.defaultTab);
    }
  }, [workspaceReady, appSettings.defaultTab]);

  const bellEvaluation = useMemo(
    () => evaluateBellSchedule(nowMs, activeSection?.id, mergedSections, appSettings),
    [nowMs, activeSection?.id, mergedSections, appSettings]
  );

  const hasStudentsOut = useMemo(
    () => students.some((s) => s.outTimestamp > 0),
    [students]
  );
  const needsFastClock =
    bellEvaluation.deadZone.locked ||
    (appSettings.overdueSoundEnabled && hasStudentsOut);
  const hasBellScheduleTick = Boolean(
    bellEvaluation.activeProfile && bellEvaluation.activeProfile.slots.length > 0
  );

  // Smart adaptive clock: 1s only during active Dead Zones or overdue-alert passes; otherwise minute-boundary aligned when bell schedule has slots
  useEffect(() => {
    if (!workspaceReady) return;
    if (needsFastClock) {
      const id = window.setInterval(() => setNowMs(Date.now()), 1000);
      return () => window.clearInterval(id);
    }
    let timeoutId: number | null = null;
    let cancelled = false;
    const scheduleNext = () => {
      const delay = hasBellScheduleTick
        ? Math.max(500, 60000 - (Date.now() % 60000) + 120)
        : 30000;
      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        setNowMs(Date.now());
        scheduleNext();
      }, delay);
    };
    scheduleNext();
    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [workspaceReady, needsFastClock, hasBellScheduleTick]);

  // Overdue pass subtle audio chime alert
  useEffect(() => {
    if (!workspaceReady || !appSettings.overdueSoundEnabled) return;
    const thresholdSec = Math.max(1, appSettings.longPassAlertMinutes) * 60;
    for (const st of students) {
      if (st.outTimestamp <= 0) continue;
      const elapsedSec = Math.floor((nowMs - st.outTimestamp) / 1000);
      if (elapsedSec >= thresholdSec) {
        const key = `${st.id}_${st.outTimestamp}`;
        if (!alertedOverdueKeysRef.current.has(key)) {
          alertedOverdueKeysRef.current.add(key);
          playProjectorChime();
          showToast(
            `Overdue pass: ${st.name} (${appSettings.longPassAlertMinutes}+ min)`,
            'error'
          );
        }
      }
    }
  }, [workspaceReady, appSettings.overdueSoundEnabled, appSettings.longPassAlertMinutes, students, nowMs, showToast]);

  // Automatic bell-schedule period switching
  useEffect(() => {
    if (!workspaceReady || !appSettings.autoSwitchPeriod) {
      lastAutoSwitchedTargetRef.current = null;
      return;
    }
    const targetId = bellEvaluation.nextAutoSwitchSectionId;
    if (!targetId) {
      lastAutoSwitchedTargetRef.current = null;
      return;
    }
    if (lastAutoSwitchedTargetRef.current === targetId) return;
    lastAutoSwitchedTargetRef.current = targetId;

    if (!activeSection || targetId === activeSection.id) return;
    const targetSection = sections.find((s) => s.id === targetId);
    if (!targetSection) return;

    const outgoingSection = activeSection;
    const lingeringOut = students.filter((s) => s.outTimestamp > 0);

    void (async () => {
      try {
        for (const st of lingeringOut) {
          const dest = (st.activeDestination as PassDestination) || 'Restroom';
          const exempt = appSettings.exemptDestinations.includes(dest);
          await returnStudentPass(
            outgoingSection.id,
            outgoingSection.name,
            st,
            teacherEmail,
            exempt
          );
        }
        await setActiveSection(targetId, teacherEmail);
        setSpotlightWinner(null);
        showToast(`Auto-switched to ${targetSection.name} for upcoming bell`);
      } catch (err) {
        console.error('Bell auto-switch failed:', err);
        showToast(formatToastError(err), 'error');
      }
    })();
  }, [
    workspaceReady,
    appSettings.autoSwitchPeriod,
    appSettings.exemptDestinations,
    bellEvaluation.nextAutoSwitchSectionId,
    activeSection,
    sections,
    students,
    teacherEmail,
    showToast,
  ]);

  const withSync = useCallback(async (fn: () => Promise<void>) => {
    setSyncing(true);
    try {
      await fn();
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      console.error('Firestore sync action failed:', errorObj);
      showToast(formatToastError(errorObj), 'error');
      throw errorObj;
    } finally {
      setSyncing(false);
    }
  }, [showToast]);

  const applyOptimisticSectionUpdate = useCallback(
    async (
      sectionId: string,
      patch: Partial<ClassSectionDoc>,
      persistFn: () => Promise<void>
    ) => {
      const nextSeq = (optimisticSeqRef.current[sectionId] || 0) + 1;
      optimisticSeqRef.current[sectionId] = nextSeq;
      setOptimisticSectionPatches((prev) => ({
        ...prev,
        [sectionId]: { ...(prev[sectionId] || {}), ...patch },
      }));
      try {
        await withSync(persistFn);
      } finally {
        if (optimisticSeqRef.current[sectionId] === nextSeq) {
          setOptimisticSectionPatches((prev) => {
            if (!prev[sectionId]) return prev;
            const next = { ...prev };
            delete next[sectionId];
            return next;
          });
        }
      }
    },
    [withSync]
  );

  // Handlers defined before early returns aren't strictly needed except for keyboard shortcut ref
  const shortcutHandlersRef = useRef<{
    openSpotlight: () => void;
    generateGroups: () => void;
    rotateRoles: () => void;
    toggleTimer: () => void;
  }>({
    openSpotlight: () => {},
    generateGroups: () => {},
    rotateRoles: () => {},
    toggleTimer: () => {},
  });

  // Global keyboard & presenter clicker shortcuts
  useEffect(() => {
    if (!workspaceReady || isPassBoardMode) return;
    const anyBlockingModal =
      settingsOpen ||
      addSectionOpen ||
      editClassesOpen ||
      resetModalOpen ||
      clearHistoryOpen ||
      Boolean(editingLog) ||
      Boolean(historyTarget) ||
      Boolean(infoModalStudentId) ||
      reportUploadOpen ||
      Boolean(quickMoveTarget) ||
      projectorRulesOpen ||
      passBoardModalOpen ||
      fullScreenPassOpen ||
      checklistPresentationOpen;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (checklistPresentationOpen) {
        if (e.key === 'Escape' && !document.fullscreenElement) {
          e.preventDefault();
          setChecklistPresentationOpen(false);
        }
        return;
      }

      if (anyBlockingModal) return;

      if (timerPopoutOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setTimerPopoutOpen(false);
          return;
        }
        if (e.code === 'Space' || e.key === ' ' || e.key.toLowerCase() === 't') {
          e.preventDefault();
          if (document.activeElement instanceof HTMLButtonElement) {
            document.activeElement.blur();
          }
          shortcutHandlersRef.current.toggleTimer();
        }
        return;
      }

      if (shortcutsOpen) {
        if (e.key === '?' || e.key === 'Escape') {
          e.preventDefault();
          setShortcutsOpen(false);
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        shortcutHandlersRef.current.openSpotlight();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 't') {
        e.preventDefault();
        setProjectorOpen(true);
        setTimerToggleTrigger((n) => n + 1);
      } else if (lower === 'g') {
        e.preventDefault();
        shortcutHandlersRef.current.generateGroups();
      } else if (lower === 'r') {
        e.preventDefault();
        shortcutHandlersRef.current.rotateRoles();
      } else if (lower === 'p') {
        e.preventDefault();
        setProjectorOpen((v) => !v);
      } else if (lower === 'f') {
        e.preventDefault();
        setProjectorOpen(true);
        setFistToFiveTrigger((n) => n + 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    workspaceReady,
    isPassBoardMode,
    shortcutsOpen,
    settingsOpen,
    addSectionOpen,
    editClassesOpen,
    resetModalOpen,
    clearHistoryOpen,
    editingLog,
    historyTarget,
    infoModalStudentId,
    reportUploadOpen,
    quickMoveTarget,
    projectorRulesOpen,
    passBoardModalOpen,
    fullScreenPassOpen,
    checklistPresentationOpen,
    timerPopoutOpen,
  ]);

  // Ref-backed stable callbacks for ProjectorOverlay so 1s clock ticks never re-render Projector View
  const projectorCallbacksRef = useRef<{
    onOpenPopoutTimer: () => void;
    onUpdateSpotlightDeck: (patch: { spotlightCalledIds?: string[]; spotlightDeckMode?: boolean }) => Promise<void>;
    onReshuffle: () => void;
    onRotateRoles: () => void;
    onClearRoles: () => void;
    onRemoveStudentRole: (groupId: string, studentId: string) => void;
    onToggleLockStudent: (groupId: string, studentId: string) => void;
    onAdjustGroupPoints: (groupId: string, delta: number) => void;
    onSaveFloorPlan: (layout: FloorPlanLayout) => Promise<void>;
    onMoveStudent: (studentId: string, fromGroupId: string, toGroupId: string) => void;
    onRemoveAbsentFromGroups: (student: StudentDoc) => Promise<void>;
    onRestorePresentStudent: (student: StudentDoc) => Promise<void>;
    onSpotlightWinnerToast: (winner: SpotlightWinnerInfo | null) => void;
  }>({
    onOpenPopoutTimer: () => {},
    onUpdateSpotlightDeck: async () => {},
    onReshuffle: () => {},
    onRotateRoles: () => {},
    onClearRoles: () => {},
    onRemoveStudentRole: () => {},
    onToggleLockStudent: () => {},
    onAdjustGroupPoints: () => {},
    onSaveFloorPlan: async () => {},
    onMoveStudent: () => {},
    onRemoveAbsentFromGroups: async () => {},
    onRestorePresentStudent: async () => {},
    onSpotlightWinnerToast: () => {},
  });

  const stableProjectorHandlers = useMemo(
    () => ({
      onOpenPopoutTimer: () => projectorCallbacksRef.current.onOpenPopoutTimer(),
      onSpotlightWinner: (w: SpotlightWinnerInfo | null) =>
        projectorCallbacksRef.current.onSpotlightWinnerToast(w),
      onUpdateSpotlightDeck: (patch: { spotlightCalledIds?: string[]; spotlightDeckMode?: boolean }) =>
        projectorCallbacksRef.current.onUpdateSpotlightDeck(patch),
      onNotifyError: (msg: string) => showToast(msg, 'error'),
      onClose: () => setProjectorOpen(false),
      onOpenGroupRules: () => setProjectorRulesOpen(true),
      onOpenSettings: () => setSettingsOpen(true),
      onOpenShortcuts: () => setShortcutsOpen(true),
      onReshuffle: () => projectorCallbacksRef.current.onReshuffle(),
      onRotateRoles: () => projectorCallbacksRef.current.onRotateRoles(),
      onClearRoles: () => projectorCallbacksRef.current.onClearRoles(),
      onRemoveStudentRole: (gid: string, sid: string) =>
        projectorCallbacksRef.current.onRemoveStudentRole(gid, sid),
      onToggleLockStudent: (gid: string, sid: string) =>
        projectorCallbacksRef.current.onToggleLockStudent(gid, sid),
      onAdjustGroupPoints: (gid: string, delta: number) =>
        projectorCallbacksRef.current.onAdjustGroupPoints(gid, delta),
      onSaveFloorPlan: (layout: FloorPlanLayout) =>
        projectorCallbacksRef.current.onSaveFloorPlan(layout),
      onMoveStudent: (sid: string, fromGid: string, toGid: string) =>
        projectorCallbacksRef.current.onMoveStudent(sid, fromGid, toGid),
      onOpenQuickMove: (studentId: string, currentGroupId: string) =>
        setQuickMoveTarget({ studentId, currentGroupId }),
      onRemoveAbsentFromGroups: (st: StudentDoc) =>
        projectorCallbacksRef.current.onRemoveAbsentFromGroups(st),
      onRestorePresentStudent: (st: StudentDoc) =>
        projectorCallbacksRef.current.onRestorePresentStudent(st),
    }),
    [showToast]
  );

  if (!authReady || !user || !isAuthorized) {
    return <AuthGate authReady={authReady} user={user} isAuthorized={isAuthorized} />;
  }

  if (!workspaceReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3 max-w-sm w-full">
          <div className="text-3xl">🐾</div>
          <h2 className="font-bold text-base text-white">Loading Classroom Workspace</h2>
          <p className="text-xs text-slate-400">Syncing periods, rosters, and live hall passes...</p>
        </div>
      </div>
    );
  }

  const currentlyOutCount = students.filter((s) => s.outTimestamp > 0).length;

  const openStudentHistory = (target: StudentHistoryTarget) => {
    const liveMatch = target.liveStudent || students.find((s) => s.id === target.id);
    setHistoryTarget({
      ...target,
      sectionName: target.sectionName || activeSection?.name,
      liveStudent: liveMatch,
    });
  };

  const openStudentDocHistory = (st: StudentDoc) => {
    openStudentHistory({
      id: st.id,
      name: st.name,
      sectionId: st.sectionId,
      sectionName: activeSection?.name,
      passesUsed: st.passesUsed,
      outTimestamp: st.outTimestamp,
      liveStudent: st,
    });
  };

  const openReferralModal = (ctx?: Omit<ReferralTabInitialContext, 'requestKey'>) => {
    referralReqCounterRef.current += 1;
    setReferralTabContext({
      ...(ctx || {}),
      requestKey: referralReqCounterRef.current,
    });
    handleTabChange('referrals');
  };

  // Handlers
  const handleSwitchSection = (secId: string) => {
    const target = sections.find((s) => s.id === secId);
    void withSync(async () => {
      await setActiveSection(secId, teacherEmail);
      setSpotlightWinner(null);
      if (target) showToast(`Switched to ${target.name}`);
    }).catch(() => undefined);
  };

  const handleCreateSection = async (name: string) => {
    const maxOrder = sections.reduce((max, s) => Math.max(max, s.order), -1);
    await withSync(async () => {
      await createSection(name, maxOrder + 1, teacherEmail, {
        quickSize: appSettings.defaultQuickSize,
        quickCount: appSettings.defaultQuickCount,
        forceExactCount: appSettings.defaultForceExactCount,
      });
      showToast(`Created section: ${name}`);
    });
  };

  const handleRenameSection = async (newName: string, targetSectionId?: string) => {
    const targetId = targetSectionId || activeSection?.id;
    if (!targetId) return;
    const cleanName = newName.trim().slice(0, LIMITS.SECTION_NAME_MAX);
    if (!cleanName) return;
    await applyOptimisticSectionUpdate(targetId, { name: cleanName }, async () => {
      await renameSection(targetId, cleanName, teacherEmail);
      showToast(`Class renamed to ${cleanName}`);
    });
  };

  const handleSaveSectionChanges = async (
    updates: Array<{ sectionId: string; name: string; order: number }>
  ) => {
    const validUpdates = updates
      .map((u, idx) => ({
        sectionId: u.sectionId,
        name: u.name.trim().slice(0, LIMITS.SECTION_NAME_MAX),
        order: Number.isFinite(u.order) ? Math.max(0, Math.round(u.order)) : idx,
      }))
      .filter((u) => u.name.length > 0);
    if (validUpdates.length === 0) return;

    await withSync(async () => {
      await batchUpdateSectionsOrderAndNames(validUpdates, teacherEmail);
      showToast(
        validUpdates.length === 1
          ? `Updated ${validUpdates[0].name}`
          : 'Saved class period order & names'
      );
    });
  };

  const handleDeleteSectionById = async (sectionId: string) => {
    if (mergedSections.length <= 1) {
      showToast('Cannot delete the only class period!', 'error');
      return;
    }
    const target = mergedSections.find((s) => s.id === sectionId);
    const fallback = mergedSections.find((s) => s.id !== sectionId) || mergedSections[0];
    const isDeletingActive = activeSection?.id === sectionId;
    await withSync(async () => {
      await deleteSection(sectionId, fallback.id, teacherEmail, isDeletingActive);
      if (isDeletingActive) {
        setSpotlightWinner(null);
      }
      showToast(target ? `Deleted ${target.name}` : 'Class period deleted');
    });
  };

  const handleDeleteSection = async () => {
    if (!activeSection) return;
    await handleDeleteSectionById(activeSection.id);
  };

  const handleSelectQuickSize = (size: number) => {
    if (!activeSection) return;
    const nextSize =
      activeSection.quickSize === size && activeSection.quickCount > 0 ? 0 : size;
    void withSync(async () => {
      await updateSectionSettings(
        activeSection.id,
        {
          quickSize: nextSize,
          quickCount: activeSection.quickCount,
          forceExactCount: activeSection.forceExactCount,
        },
        teacherEmail
      );
    }).catch(() => undefined);
  };

  const handleSelectQuickCount = (count: number) => {
    if (!activeSection) return;
    const nextCount = activeSection.quickCount === count ? 0 : count;
    void withSync(async () => {
      await updateSectionSettings(
        activeSection.id,
        {
          quickSize: activeSection.quickSize,
          quickCount: nextCount,
          forceExactCount: activeSection.forceExactCount,
        },
        teacherEmail
      );
    }).catch(() => undefined);
  };

  const handleToggleForceCount = (forced: boolean) => {
    if (!activeSection) return;
    void withSync(async () => {
      await updateSectionSettings(
        activeSection.id,
        {
          quickSize: activeSection.quickSize,
          quickCount: activeSection.quickCount,
          forceExactCount: forced,
        },
        teacherEmail
      );
    }).catch(() => undefined);
  };

  const handleGenerateGroups = () => {
    if (!activeSection) return;
    const presentCount = students.filter((s) => s.present).length;
    if (presentCount === 0) {
      showToast('No students marked present in roster!', 'error');
      return;
    }
    const { groups: nextGroups, nextRecentPairKeys } = generateColorGroups(
      students,
      activeSection,
      {
        assignRoles: appSettings.autoRotateRoles,
        avoidRecentPairs: appSettings.avoidRecentPairs,
      }
    );
    setSpotlightWinner(null);
    void applyOptimisticSectionUpdate(
      activeSection.id,
      { groups: nextGroups, recentPairKeys: nextRecentPairKeys },
      async () => {
        await updateSectionGroups(
          activeSection.id,
          nextGroups,
          teacherEmail,
          nextRecentPairKeys
        );
        showToast('Shuffled color groups!');
      }
    ).catch(() => undefined);
  };

  const handleRotateRoles = () => {
    if (!activeSection || !activeSection.groups || activeSection.groups.length === 0) {
      showToast('Generate groups first before rotating roles!', 'error');
      return;
    }
    const nextGroups = rotateGroupRoles(activeSection.groups);
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
      showToast('Rotated classroom roles!');
    }).catch(() => undefined);
  };

  const handleClearRoles = () => {
    if (!activeSection || !activeSection.groups || activeSection.groups.length === 0) return;
    const nextGroups = clearGroupRoles(activeSection.groups);
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
      showToast('Removed classroom roles from all tables');
    }).catch(() => undefined);
  };

  const handleRemoveStudentRole = (groupId: string, studentId: string) => {
    if (!activeSection) return;
    const nextGroups = activeSection.groups.map((g) => {
      if (g.id !== groupId || !g.roles || !(studentId in g.roles)) return g;
      const nextRoles = { ...g.roles };
      delete nextRoles[studentId];
      return { ...g, roles: nextRoles };
    });
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
    }).catch(() => undefined);
  };

  const handleToggleLockStudent = (groupId: string, studentId: string) => {
    if (!activeSection) return;
    const nextGroups = activeSection.groups.map((g) => {
      if (g.id !== groupId) return g;
      const locked = g.lockedStudentIds || [];
      const nextLocked = locked.includes(studentId)
        ? locked.filter((id) => id !== studentId)
        : [...locked, studentId];
      return { ...g, lockedStudentIds: nextLocked };
    });
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
    }).catch(() => undefined);
  };

  const handleAdjustGroupPoints = (groupId: string, delta: number) => {
    if (!activeSection) return;
    const nextGroups = activeSection.groups.map((g) =>
      g.id === groupId
        ? { ...g, points: Math.max(-999, Math.min(999, (g.points || 0) + delta)) }
        : g
    );
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
    }).catch(() => undefined);
  };

  const handleResetAllGroupPoints = () => {
    if (!activeSection || activeSection.groups.length === 0) return;
    const nextGroups = activeSection.groups.map((g) => ({ ...g, points: 0 }));
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
      showToast('Reset all table points to 0');
    }).catch(() => undefined);
  };

  const handleSaveFloorPlan = async (layout: FloorPlanLayout) => {
    if (!activeSection) return;
    await applyOptimisticSectionUpdate(activeSection.id, { floorPlan: layout }, async () => {
      await updateSectionFloorPlan(activeSection.id, layout, teacherEmail);
    });
  };

  const handleApplyFloorPlanToAll = async (layout: FloorPlanLayout) => {
    await withSync(async () => {
      await applyFloorPlanToAllSections(sections, layout, teacherEmail);
      showToast(`Applied room map to all ${sections.length} periods!`);
    });
  };

  const handleUpdatePairRules = async (patch: {
    keepApartPairs?: string[];
    pairTogetherPairs?: string[];
    recentPairKeys?: string[];
  }) => {
    if (!activeSection) return;
    await withSync(async () => {
      await updateSectionPairRules(activeSection.id, patch, teacherEmail);
      if (patch.recentPairKeys && patch.recentPairKeys.length === 0) {
        showToast('Cleared recent pairing memory');
      }
    });
  };

  const handleToggleAutoRotateRoles = (enabled: boolean) => {
    void withSync(async () => {
      await updateWorkspaceSettings(
        { ...appSettings, autoRotateRoles: enabled },
        teacherEmail
      );
      showToast(enabled ? 'Auto-assign roles enabled' : 'Auto-assign roles disabled');
    }).catch(() => undefined);
  };

  const handleToggleAvoidRecentPairs = (enabled: boolean) => {
    void withSync(async () => {
      await updateWorkspaceSettings(
        { ...appSettings, avoidRecentPairs: enabled },
        teacherEmail
      );
      showToast(enabled ? 'Pairing memory enabled' : 'Pairing memory disabled');
    }).catch(() => undefined);
  };

  const handleUpdateSpotlightDeck = async (patch: {
    spotlightCalledIds?: string[];
    spotlightDeckMode?: boolean;
  }) => {
    if (!activeSection) return;
    await applyOptimisticSectionUpdate(activeSection.id, patch, async () => {
      await updateSectionSpotlightDeck(activeSection.id, patch, teacherEmail);
    });
  };

  const handleMoveStudent = (studentId: string, fromGroupId: string, toGroupId: string) => {
    if (!activeSection || fromGroupId === toGroupId) return;
    const nextGroups = activeSection.groups.map((g) => {
      if (g.id === fromGroupId) {
        return {
          ...g,
          studentIds: g.studentIds.filter((id) => id !== studentId),
          lockedStudentIds: (g.lockedStudentIds || []).filter((id) => id !== studentId),
        };
      }
      if (g.id === toGroupId) {
        return {
          ...g,
          studentIds: g.studentIds.includes(studentId) ? g.studentIds : [...g.studentIds, studentId],
        };
      }
      return g;
    });
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
    }).catch(() => undefined);
  };

  const handleRemoveStudentFromGroup = (groupId: string, studentId: string) => {
    if (!activeSection) return;
    const nextGroups = activeSection.groups.map((g) => {
      if (g.id !== groupId) return g;
      const nextRoles = g.roles ? { ...g.roles } : undefined;
      if (nextRoles) delete nextRoles[studentId];
      return {
        ...g,
        studentIds: g.studentIds.filter((id) => id !== studentId),
        lockedStudentIds: (g.lockedStudentIds || []).filter((id) => id !== studentId),
        ...(nextRoles ? { roles: nextRoles } : {}),
      };
    });
    void applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
    }).catch(() => undefined);
  };

  const handleAddStudent = async (name: string, badgeCode: string = '') => {
    if (!activeSection) return;
    await withSync(async () => {
      await addStudent(activeSection.id, name, teacherEmail, badgeCode);
      showToast(`Added ${name} to roster`);
    });
  };

  const handleBulkImport = async (entries: Array<{ name: string; badgeCode?: string }>) => {
    if (!activeSection) return;
    await withSync(async () => {
      const added = await bulkAddStudents(activeSection.id, entries, teacherEmail);
      showToast(`Imported ${added} students`);
    });
  };

  const handleSetAttendanceStatus = async (studentId: string, status: AttendanceStatus) => {
    if (!activeSection) return;
    await withSync(async () => {
      await toggleStudentAttendance(
        activeSection.id,
        studentId,
        status !== 'absent',
        teacherEmail,
        status
      );
    });
  };

  const handleDropTardyIntoSeat = async (studentId: string) => {
    if (!activeSection) return;
    const target = students.find((s) => s.id === studentId);
    if (!target) return;
    if (!activeSection.groups || activeSection.groups.length === 0) {
      showToast('Generate color groups first before seating a tardy student!', 'error');
      return;
    }
    const nextGroups = dropStudentIntoOpenSeat(
      studentId,
      activeSection.groups,
      activeSection.keepApartPairs || [],
      appSettings.autoRotateRoles
    );
    await withSync(async () => {
      await toggleStudentAttendance(activeSection.id, studentId, true, teacherEmail, 'tardy');
      await updateSectionGroups(activeSection.id, nextGroups, teacherEmail);
      showToast(`Seated ${target.name} in an open table seat`);
    });
  };

  const handleUpdateBadgeCode = async (studentId: string, badgeCode: string) => {
    if (!activeSection) return;
    await withSync(async () => {
      await updateStudentBadgeCode(activeSection.id, studentId, badgeCode, teacherEmail);
      showToast('Updated student badge ID');
    });
  };

  const handleMarkAllAttendance = async (present: boolean) => {
    if (!activeSection) return;
    await withSync(async () => {
      await markAllAttendance(activeSection.id, students, present, teacherEmail);
      showToast(present ? 'Marked all present' : 'Marked all absent');
    });
  };

  const handleRenameStudent = async (studentId: string, newName: string) => {
    if (!activeSection) return;
    const cleanName = newName.trim().slice(0, LIMITS.STUDENT_NAME_MAX);
    if (!cleanName) return;
    await withSync(async () => {
      await renameStudent(activeSection.id, studentId, cleanName, teacherEmail);
      setSpotlightWinner((prev) =>
        prev?.studentId === studentId ? { ...prev, studentName: cleanName } : prev
      );
      setHistoryTarget((prev) =>
        prev?.id === studentId
          ? {
              ...prev,
              name: cleanName,
              liveStudent: prev.liveStudent
                ? { ...prev.liveStudent, name: cleanName }
                : prev.liveStudent,
            }
          : prev
      );
      showToast(`Renamed student to ${cleanName}`);
    });
  };

  const handleSaveStudentProfile = async (
    studentId: string,
    profile: StudentProfileInput & { name: string; badgeCode: string }
  ) => {
    if (!activeSection) return;
    const cleanName = profile.name.trim().slice(0, LIMITS.STUDENT_NAME_MAX);
    await withSync(async () => {
      await updateStudentProfile(activeSection.id, studentId, profile, teacherEmail);
      if (cleanName) {
        setSpotlightWinner((prev) =>
          prev?.studentId === studentId ? { ...prev, studentName: cleanName } : prev
        );
        setHistoryTarget((prev) =>
          prev?.id === studentId
            ? {
                ...prev,
                name: cleanName,
                liveStudent: prev.liveStudent
                  ? { ...prev.liveStudent, name: cleanName }
                  : prev.liveStudent,
              }
            : prev
        );
      }
      showToast(`Saved student info for ${cleanName || profile.name}`);
    });
  };

  const handleApplyReportUpload = async ({
    updates,
    newStudents,
  }: {
    updates: Array<{ studentId: string; profile: StudentProfileInput }>;
    newStudents: Array<{ name: string } & StudentProfileInput>;
  }) => {
    if (!activeSection) return;
    await withSync(async () => {
      let updatedCount = 0;
      let addedCount = 0;
      if (updates.length > 0) {
        updatedCount = await batchApplyStudentProfiles(activeSection.id, updates, teacherEmail);
      }
      if (newStudents.length > 0) {
        addedCount = await bulkAddStudents(activeSection.id, newStudents, teacherEmail);
      }
      const parts: string[] = [];
      if (updatedCount > 0) parts.push(`updated ${updatedCount} student${updatedCount === 1 ? '' : 's'}`);
      if (addedCount > 0) parts.push(`added ${addedCount} new student${addedCount === 1 ? '' : 's'}`);
      showToast(parts.length > 0 ? `Synced report: ${parts.join(' & ')}` : 'No changes applied');
    });
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!activeSection) return;
    const target = students.find((s) => s.id === studentId);
    await withSync(async () => {
      await deleteStudent(
        activeSection.id,
        studentId,
        activeSection.groups,
        teacherEmail,
        activeSection.passQueue || [],
        {
          keepApartPairs: activeSection.keepApartPairs,
          pairTogetherPairs: activeSection.pairTogetherPairs,
          recentPairKeys: activeSection.recentPairKeys,
          spotlightCalledIds: activeSection.spotlightCalledIds,
        }
      );
      if (spotlightWinner?.studentId === studentId) {
        setSpotlightWinner(null);
      }
      if (historyTarget?.id === studentId) {
        setHistoryTarget(null);
      }
      if (infoModalStudentId === studentId) {
        setInfoModalStudentId(null);
      }
      showToast(`Removed ${target?.name || 'Student'}`);
    });
  };

  const handleIssuePass = async (
    student: StudentDoc,
    destination: PassDestination = 'Restroom'
  ) => {
    if (!activeSection) return;
    if (student.outTimestamp > 0 || pendingPassStudentIdsRef.current.has(student.id)) {
      return;
    }
    const maxPasses = appSettings.maxQuarterPasses;
    const maxConcurrent = appSettings.maxConcurrentPasses ?? 1;
    const activeOutList = students.filter((s) => s.outTimestamp > 0);
    if (maxConcurrent > 0 && activeOutList.length >= maxConcurrent) {
      showToast(
        maxConcurrent === 1
          ? `Only 1 student out at a time! ${activeOutList[0].name} is currently out — add ${student.name} to the line instead.`
          : `Max ${maxConcurrent} students out at a time (${activeOutList.length}/${maxConcurrent} out) — add ${student.name} to the line instead.`,
        'error'
      );
      return;
    }
    const quotaExempt = appSettings.exemptDestinations.includes(destination);
    if (!quotaExempt && student.passesUsed >= maxPasses) {
      showToast(`${student.name} has 0/${maxPasses} passes remaining!`, 'error');
      return;
    }
    pendingPassStudentIdsRef.current.add(student.id);
    try {
      await withSync(async () => {
        await issueStudentPass(
          activeSection.id,
          activeSection.name,
          student,
          teacherEmail,
          activeSection.passQueue || [],
          maxPasses,
          destination,
          quotaExempt
        );
        const remainingAfter = Math.max(0, maxPasses - (student.passesUsed + 1));
        showToast(
          quotaExempt
            ? `Issued ${destination} pass to ${student.name} (Quota-Exempt)`
            : `Issued ${destination} pass to ${student.name} (${remainingAfter}/${maxPasses} left)`
        );
      });
    } finally {
      pendingPassStudentIdsRef.current.delete(student.id);
    }
  };

  const handleReturnStudent = async (student: StudentDoc) => {
    if (!activeSection) return;
    if (student.outTimestamp <= 0 || pendingPassStudentIdsRef.current.has(student.id)) {
      return;
    }
    const activeDest = (student.activeDestination as PassDestination) || 'Restroom';
    const quotaExempt = appSettings.exemptDestinations.includes(activeDest);
    pendingPassStudentIdsRef.current.add(student.id);
    try {
      await withSync(async () => {
        await returnStudentPass(
          activeSection.id,
          activeSection.name,
          student,
          teacherEmail,
          quotaExempt
        );
        showToast(`${student.name} returned to class`);
      });
    } finally {
      pendingPassStudentIdsRef.current.delete(student.id);
    }
  };

  const handleAddToQueue = async (studentId: string) => {
    if (!activeSection) return;
    const maxPasses = appSettings.maxQuarterPasses;
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    if (st.outTimestamp > 0) {
      showToast(`${st.name} is already out!`, 'error');
      return;
    }
    if (st.passesUsed >= maxPasses) {
      showToast(`${st.name} has 0/${maxPasses} passes remaining!`, 'error');
      return;
    }
    const existing = activeSection.passQueue || [];
    if (existing.includes(studentId)) {
      showToast(`${st.name} is already in line!`);
      return;
    }
    const nextQueue = [...existing, studentId];
    await withSync(async () => {
      await updateSectionPassQueue(activeSection.id, nextQueue, teacherEmail);
      showToast(`Added ${st.name} to restroom line (#${nextQueue.length})`);
    });
  };

  const handleRemoveFromQueue = async (studentId: string) => {
    if (!activeSection) return;
    const existing = activeSection.passQueue || [];
    const nextQueue = existing.filter((id) => id !== studentId);
    await withSync(async () => {
      await updateSectionPassQueue(activeSection.id, nextQueue, teacherEmail);
    });
  };

  const handleMoveQueueUp = async (studentId: string) => {
    if (!activeSection) return;
    const existing = [...(activeSection.passQueue || [])];
    const idx = existing.indexOf(studentId);
    if (idx <= 0) return;
    [existing[idx - 1], existing[idx]] = [existing[idx], existing[idx - 1]];
    await withSync(async () => {
      await updateSectionPassQueue(activeSection.id, existing, teacherEmail);
    });
  };

  const handleClearQueue = async () => {
    if (!activeSection) return;
    await withSync(async () => {
      await updateSectionPassQueue(activeSection.id, [], teacherEmail);
      showToast('Cleared restroom line');
    });
  };

  const handleUpdatePassStoplight = async (status: PassStoplightStatus) => {
    if (!activeSection) return;
    const option = PASS_STOPLIGHT_OPTIONS.find((o) => o.id === status);
    await applyOptimisticSectionUpdate(
      activeSection.id,
      { passStoplight: status },
      async () => {
        await updateSectionPassStoplight(activeSection.id, status, teacherEmail);
        showToast(
          option
            ? `Pass Stoplight: ${option.colorName} (${option.ruleTitle})`
            : `Pass Stoplight set to ${status}`
        );
      }
    );
  };

  const handleUpdateMaxConcurrentPasses = async (nextLimit: number) => {
    const clamped = Math.max(0, Math.min(30, Math.round(nextLimit)));
    await withSync(async () => {
      await updateWorkspaceSettings(
        { ...appSettings, maxConcurrentPasses: clamped },
        teacherEmail
      );
      showToast(
        clamped === 0
          ? 'Allowed out: Unlimited'
          : `Allowed out: ${clamped} ${clamped === 1 ? 'student' : 'students'} at a time`
      );
    });
  };

  const handleSaveChecklist = async (
    sectionId: string,
    patch: { checklistTitle?: string; checklistItems?: ChecklistItem[] }
  ) => {
    await applyOptimisticSectionUpdate(sectionId, patch, async () => {
      await updateSectionChecklist(sectionId, patch, teacherEmail);
    });
  };

  const handleCopyChecklistToAll = async (title: string, items: ChecklistItem[]) => {
    await withSync(async () => {
      await applyChecklistToAllSections(mergedSections, title, items, teacherEmail);
      showToast(`Copied checklist to all ${mergedSections.length} periods!`);
    });
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    if (!activeSection) return;
    const currentItems = activeSection.checklistItems || [];
    const nextItems = currentItems.map((it) =>
      it.id === itemId ? { ...it, done: !it.done } : it
    );
    await handleSaveChecklist(activeSection.id, { checklistItems: nextItems });
  };

  const handleResetChecklistChecks = async () => {
    if (!activeSection) return;
    const currentItems = activeSection.checklistItems || [];
    if (currentItems.every((it) => !it.done)) return;
    const nextItems = currentItems.map((it) => ({ ...it, done: false }));
    await handleSaveChecklist(activeSection.id, { checklistItems: nextItems });
    showToast('Reset checklist checks for class');
  };

  const handleOpenSpotlight = () => {
    if (!activeSection) return;
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const assignedCount = (activeSection.groups || []).reduce(
      (sum, g) => sum + g.studentIds.filter((sid) => studentMap.has(sid)).length,
      0
    );
    if (assignedCount === 0) {
      showToast('Generate groups first before picking a student!', 'error');
      return;
    }
    setProjectorOpen(true);
    setSpotlightTrigger((n) => n + 1);
  };

  // Update ref for keyboard shortcuts
  shortcutHandlersRef.current = {
    openSpotlight: handleOpenSpotlight,
    generateGroups: handleGenerateGroups,
    rotateRoles: handleRotateRoles,
    toggleTimer: classroomTimer.startPauseTimer,
  };

  const handleOpenPopoutTimer = () => {
    if (timerPipWindowRef.current && !timerPipWindowRef.current.closed) {
      timerPipWindowRef.current.focus();
      return;
    }
    setTimerPopoutOpen(true);
  };

  const handleFloatTimerPip = async () => {
    if (timerPipWindowRef.current && !timerPipWindowRef.current.closed) {
      timerPipWindowRef.current.focus();
      return;
    }
    const pipApi = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;

    if (pipApi && typeof pipApi.requestWindow === 'function') {
      try {
        const pipWin = await pipApi.requestWindow({ width: 580, height: 690 });
        timerPipWindowRef.current = pipWin;
        pipWin.document.title = 'Activity Timer — Tiger GroupCraft';
        pipWin.document.documentElement.className = document.documentElement.className;
        pipWin.document.documentElement.dataset.theme = effectiveTheme;
        pipWin.document.body.className = 'bg-slate-950 text-slate-100 antialiased m-0 p-0';

        document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
          pipWin.document.head.appendChild(node.cloneNode(true));
        });

        const mountNode = pipWin.document.createElement('div');
        mountNode.className = 'h-screen overflow-hidden';
        pipWin.document.body.appendChild(mountNode);
        setTimerPipContainer(mountNode);
        setTimerPopoutOpen(false);

        pipWin.addEventListener('pagehide', () => {
          setTimerPipContainer(null);
          timerPipWindowRef.current = null;
        });
        return;
      } catch {
        // Fall through to helpful toast while keeping the large in-app modal open
      }
    }

    showToast('Floating PiP window is unavailable in this browser — using full-screen timer.');
  };

  const handleOpenPassPopout = async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return;
    }
    const pipApi = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;

    if (pipApi && typeof pipApi.requestWindow === 'function') {
      try {
        const pipWin = await pipApi.requestWindow({ width: 560, height: 740 });
        pipWindowRef.current = pipWin;
        pipWin.document.title = 'Restroom Kiosk — Tiger GroupCraft';
        pipWin.document.documentElement.className = document.documentElement.className;
        pipWin.document.documentElement.dataset.theme = effectiveTheme;
        pipWin.document.body.className = 'bg-slate-950 text-slate-100 antialiased m-0 p-0';

        // Copy all stylesheets so Tailwind v4 styles work inside the pop-out window
        document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
          pipWin.document.head.appendChild(node.cloneNode(true));
        });

        const mountNode = pipWin.document.createElement('div');
        mountNode.className = 'h-screen overflow-hidden';
        pipWin.document.body.appendChild(mountNode);
        setPipContainer(mountNode);

        pipWin.addEventListener('pagehide', () => {
          setPipContainer(null);
          pipWindowRef.current = null;
        });
        return;
      } catch {
        // Fall back to in-app PassMonitor modal (with Separate Window link) if PiP is blocked
      }
    }

    setPassBoardModalOpen(true);
  };

  const handleAdjustPassCount = async (student: StudentDoc, delta: number) => {
    if (!activeSection) return;
    const maxPasses = appSettings.maxQuarterPasses;
    const next = student.passesUsed + delta;
    if (next < 0 || next > maxPasses) return;
    await withSync(async () => {
      await adjustStudentPassCount(
        activeSection.id,
        activeSection.name,
        student,
        delta,
        teacherEmail,
        maxPasses
      );
    });
  };

  const handleResetQuarterPasses = async () => {
    if (!activeSection) return;
    await withSync(async () => {
      await resetQuarterPasses(activeSection.id, activeSection.name, students, teacherEmail);
      showToast(`Quarter passes reset for ${activeSection.name}!`);
    });
  };

  const handleSaveSettings = async (nextSettings: AppSettings) => {
    await withSync(async () => {
      await updateWorkspaceSettings(nextSettings, teacherEmail);
      setPreviewTheme(null);
      showToast('Settings saved & synced!');
    });
  };

  const handleApplyGroupingDefaultsToAll = async (defaults: {
    quickSize: number;
    quickCount: number;
    forceExactCount: boolean;
  }) => {
    await withSync(async () => {
      await applyDefaultGroupingToAllSections(sections, defaults, teacherEmail);
      showToast(`Applied grouping defaults to all ${sections.length} periods!`);
    });
  };

  const handleRemoveAbsentFromProjector = async (student: StudentDoc) => {
    if (!activeSection) return;
    const nextGroups = activeSection.groups.map((g) => ({
      ...g,
      studentIds: g.studentIds.filter((id) => id !== student.id),
    }));
    if (spotlightWinner?.studentId === student.id) {
      setSpotlightWinner(null);
    }
    await applyOptimisticSectionUpdate(activeSection.id, { groups: nextGroups }, async () => {
      await markStudentAbsentAndRemoveFromGroups(
        activeSection.id,
        student.id,
        activeSection.groups,
        teacherEmail
      );
      showToast(`${student.name} marked absent & removed from groups`);
    });
  };

  const handleRestorePresentStudent = async (student: StudentDoc) => {
    if (!activeSection) return;
    await withSync(async () => {
      await toggleStudentAttendance(activeSection.id, student.id, true, teacherEmail, 'present');
      showToast(`Marked ${student.name} present`);
    });
  };

  projectorCallbacksRef.current = {
    onOpenPopoutTimer: handleOpenPopoutTimer,
    onUpdateSpotlightDeck: handleUpdateSpotlightDeck,
    onReshuffle: handleGenerateGroups,
    onRotateRoles: handleRotateRoles,
    onClearRoles: handleClearRoles,
    onRemoveStudentRole: handleRemoveStudentRole,
    onToggleLockStudent: handleToggleLockStudent,
    onAdjustGroupPoints: handleAdjustGroupPoints,
    onSaveFloorPlan: handleSaveFloorPlan,
    onMoveStudent: handleMoveStudent,
    onRemoveAbsentFromGroups: handleRemoveAbsentFromProjector,
    onRestorePresentStudent: handleRestorePresentStudent,
    onSpotlightWinnerToast: (winner: SpotlightWinnerInfo | null) => {
      setSpotlightWinner(winner);
      persistLiveDisplay({ spotlightWinner: winner }, { spotlightWinner: winner });
      if (winner && !projectorOpen && !isPresentationMode) {
        showToast(`Spotlight: ${winner.studentName}!`);
      }
    },
  };

  const handleSaveEditedLog = async (
    log: PassLogDoc,
    patch: {
      action: PassAction;
      destination: PassDestination;
      quotaExempt: boolean;
      passesUsedAfter: number;
      takenAt: number;
      returnedAt: number;
      durationSeconds: number;
    },
    alsoUpdateStudent?: {
      sectionId: string;
      studentId: string;
      passesUsed: number;
      outTimestamp: number;
    }
  ) => {
    await withSync(async () => {
      await updatePassLogEntry(log, patch, teacherEmail, alsoUpdateStudent);
      showToast(`Updated history entry for ${log.studentName}`);
    });
  };

  const handleDeleteLog = async (log: PassLogDoc) => {
    await withSync(async () => {
      await deletePassLogEntry(log.id);
      showToast(`Deleted history entry for ${log.studentName}`);
    });
  };

  const handleClearHistory = async (scopeSectionId: string | 'ALL') => {
    await withSync(async () => {
      const removed = await clearPassLogs(scopeSectionId);
      showToast(
        scopeSectionId === 'ALL'
          ? `Cleared all pass history (${removed} entries)`
          : `Cleared ${removed} pass history entries`
      );
    });
  };

  const copyText = async (text: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast('Copy failed — please copy from browser bar.', 'error');
    }
  };

  const handleCopyGroupsText = () => {
    if (!activeSection) return;
    const studentMap = new Map(students.map((s) => [s.id, s]));
    let text = `🐾 ${activeSection.name} - Color Groups\n\n`;
    activeSection.groups.forEach((g) => {
      const pts = g.points ? ` · ${g.points > 0 ? `+${g.points}` : g.points} pts` : '';
      text += `=== ${g.name} (${g.studentIds.length}${pts}) ===\n`;
      g.studentIds.forEach((id) => {
        const name = studentMap.get(id)?.name;
        if (!name) return;
        const role = g.roles?.[id];
        text += `• ${name}${role ? ` (${role})` : ''}\n`;
      });
      text += '\n';
    });
    void copyText(text, 'Groups copied to clipboard!');
  };

  const handleExportCSV = () => {
    if (!activeSection) return;
    const studentMap = new Map(students.map((s) => [s.id, s]));
    let csv = 'Group Name,Student Name,Role,Points\n';
    activeSection.groups.forEach((g) => {
      g.studentIds.forEach((id) => {
        const name = studentMap.get(id)?.name;
        const role = g.roles?.[id] || '';
        const pts = g.points || 0;
        if (name) {
          csv += `"${g.name.replace(/"/g, '""')}","${name.replace(/"/g, '""')}","${role.replace(/"/g, '""')}",${pts}\n`;
        }
      });
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSection.name.replace(/[^a-z0-9]/gi, '_')}_Groups.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV file exported!');
  };

  const handleExportBackup = async () => {
    await withSync(async () => {
      const exportSections = await Promise.all(
        sections.map(async (sec) => {
          const snap = await getDocs(
            query(
              collection(db, `workspaces/${WORKSPACE_ID}/sections/${sec.id}/students`),
              where('sectionId', '==', sec.id)
            )
          );
          const roster = snap.docs.map((d) => {
            const st = d.data() as StudentDoc;
            return {
              id: st.id,
              name: st.name,
              present: st.present,
              badgeCode: st.badgeCode || '',
              stateId: st.stateId || '',
              gender: st.gender || '',
              pronouns: st.pronouns || '',
              guardians: st.guardians || [],
              passesUsed: st.passesUsed,
              outTimestamp: st.outTimestamp || null,
            };
          });
          return {
            id: sec.id,
            name: sec.name,
            order: sec.order,
            roster,
            groups: sec.groups,
            floorPlan: sec.floorPlan,
            keepApartPairs: sec.keepApartPairs || [],
            pairTogetherPairs: sec.pairTogetherPairs || [],
            settings: {
              quickSize: sec.quickSize,
              quickCount: sec.quickCount,
              forceExactCount: sec.forceExactCount,
            },
          };
        })
      );

      const payload = {
        activeSectionId: activeSection?.id || '',
        sections: exportSections,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Tiger_GroupCraft_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Data backup file exported!');
    });
  };

  const handleImportBackup = async (file: File) => {
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as {
        activeSectionId?: string;
        sections?: LegacyOrCloudBackupSection[];
      };
      if (!parsed || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
        showToast('Invalid backup JSON file!', 'error');
        return;
      }
      await withSync(async () => {
        await importBackupToFirestore(
          parsed.sections!,
          parsed.activeSectionId,
          sections,
          teacherEmail
        );
        showToast('Data backup successfully restored to Google Cloud!');
      });
    } catch {
      showToast('Invalid backup JSON file!', 'error');
    }
  };

  if (isPassBoardMode) {
    return (
      <>
        <PassMonitorBoard
          section={activeSection}
          sections={mergedSections}
          students={students}
          standalone
          maxPasses={appSettings.maxQuarterPasses}
          maxConcurrentPasses={appSettings.maxConcurrentPasses}
          warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
          longPassAlertMinutes={appSettings.longPassAlertMinutes}
          exemptDestinations={appSettings.exemptDestinations}
          deadZone={bellEvaluation.deadZone}
          onSwitchSection={handleSwitchSection}
          onAddToQueue={handleAddToQueue}
          onRemoveFromQueue={handleRemoveFromQueue}
          onMoveQueueUp={handleMoveQueueUp}
          onClearQueue={handleClearQueue}
          onIssuePass={handleIssuePass}
          onReturnStudent={handleReturnStudent}
          onUpdatePassStoplight={handleUpdatePassStoplight}
          onOpenFullScreenPass={() => setFullScreenPassOpen(true)}
        />
        <FullScreenPassDisplay
          open={fullScreenPassOpen}
          section={activeSection}
          students={students}
          maxPasses={appSettings.maxQuarterPasses}
          maxConcurrentPasses={appSettings.maxConcurrentPasses}
          warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
          longPassAlertMinutes={appSettings.longPassAlertMinutes}
          exemptDestinations={appSettings.exemptDestinations}
          deadZone={bellEvaluation.deadZone}
          onUpdatePassStoplight={handleUpdatePassStoplight}
          onUpdateMaxConcurrentPasses={handleUpdateMaxConcurrentPasses}
          onIssuePass={handleIssuePass}
          onReturnStudent={handleReturnStudent}
          onAddToQueue={handleAddToQueue}
          onRemoveFromQueue={handleRemoveFromQueue}
          onMoveQueueUp={handleMoveQueueUp}
          onClose={() => setFullScreenPassOpen(false)}
        />
        <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto px-4 py-2.5 rounded-xl font-bold text-xs shadow-2xl flex items-center gap-2 ${
                toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-amber-400 text-black'
              }`}
            >
              <span>{toast.type === 'error' ? '⚠️' : '✅'}</span>
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      </>
    );
  }

  const handleRemoteSetScreen = (nextScreen: SmartboardScreen, nextLayout?: 'grid' | 'floorplan') => {
    setPresentationScreen(nextScreen);
    if (nextLayout) {
      setLiveProjectorLayout(nextLayout);
    }
    persistLiveDisplay({
      screen: nextScreen,
      ...(nextLayout ? { projectorLayout: nextLayout } : {}),
    });
    const screenLabel =
      nextScreen === 'passes'
        ? 'Bathroom Passes'
        : nextScreen === 'checklist'
        ? 'Daily Checklist'
        : nextScreen === 'timer'
        ? 'Big Timer'
        : nextLayout === 'floorplan'
        ? 'Room Map'
        : 'Groups';
    showToast(`Smartboard → ${screenLabel}`);
  };

  const handleToggleChecklistSidebar = () => {
    const next = !liveChecklistSidebar;
    setLiveChecklistSidebar(next);
    if (next && (presentationScreen === 'checklist' || presentationScreen === 'timer')) {
      setPresentationScreen('groups');
      persistLiveDisplay({ screen: 'groups', showChecklistSidebar: true });
      showToast('Smartboard → Groups + Checklist');
    } else {
      persistLiveDisplay({ showChecklistSidebar: next });
      showToast(
        next ? 'Checklist shown beside Smartboard view' : 'Checklist sidebar hidden'
      );
    }
  };

  const handleRemoteSpotlight = () => {
    if (!activeSection) return;
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const assignedCount = (activeSection.groups || []).reduce(
      (sum, g) => sum + g.studentIds.filter((sid) => studentMap.has(sid)).length,
      0
    );
    if (assignedCount === 0) {
      showToast('Generate groups first before picking a student!', 'error');
      return;
    }
    const triggerAt = Date.now();
    lastSpotlightTriggerAtRef.current = triggerAt;
    setPresentationScreen('groups');
    persistLiveDisplay({
      screen: 'groups',
      spotlightTriggerAt: triggerAt,
    });
    syncTransportRef.current?.post({
      type: 'RUN_SPOTLIGHT',
      tabId: syncTabIdRef.current,
      triggerId: triggerAt,
      sentAt: triggerAt,
    });
    if (projectorOpen) {
      setSpotlightTrigger((n) => n + 1);
    } else if (!smartboardConnected) {
      showToast('Spotlight sent to Smartboard');
    }
  };

  if (isPresentationMode) {
    return (
      <>
        <SmartboardPresentationView
          screen={presentationScreen}
          onChangeScreen={(next) => {
            setPresentationScreen(next);
            persistLiveDisplay({ screen: next });
          }}
          showChecklistSidebar={liveChecklistSidebar}
          onChangeChecklistSidebar={(next) => {
            setLiveChecklistSidebar(next);
            persistLiveDisplay({ showChecklistSidebar: next });
          }}
          onToggleChecklistItem={(id) =>
            void handleToggleChecklistItem(id).catch(() => undefined)
          }
          onResetChecklistChecks={() =>
            void handleResetChecklistChecks().catch(() => undefined)
          }
          controllerConnected={controllerConnected}
          controllerUrl={controllerUrl}
          fullAppUrl={fullAppUrl}
          section={activeSection}
          students={students}
          spotlightWinner={spotlightWinner}
          spotlightTrigger={spotlightTrigger}
          timerToggleTrigger={timerToggleTrigger}
          fistToFiveTrigger={fistToFiveTrigger}
          timerSoundEnabled={appSettings.timerSoundEnabled}
          timer={classroomTimer}
          projectorLayout={liveProjectorLayout}
          onChangeProjectorLayout={(next) => {
            setLiveProjectorLayout(next);
            persistLiveDisplay({ projectorLayout: next });
          }}
          textScale={liveTextScale}
          onChangeTextScale={(next) => {
            setLiveTextScale(next);
            persistLiveDisplay({ textScale: next });
          }}
          showNoiseMeter={liveNoiseMeter}
          onChangeNoiseMeter={(next) => {
            setLiveNoiseMeter(next);
            persistLiveDisplay({ showNoiseMeter: next });
          }}
          showAbsentPanel={liveAbsentPanel}
          onChangeAbsentPanel={(next) => {
            setLiveAbsentPanel(next);
            persistLiveDisplay({ showAbsentPanel: next });
          }}
          fistOpen={liveFistOpen}
          onChangeFistOpen={(next) => {
            setLiveFistOpen(next);
            persistLiveDisplay({ fistOpen: next });
          }}
          maxPasses={appSettings.maxQuarterPasses}
          maxConcurrentPasses={appSettings.maxConcurrentPasses}
          warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
          longPassAlertMinutes={appSettings.longPassAlertMinutes}
          exemptDestinations={appSettings.exemptDestinations}
          deadZone={bellEvaluation.deadZone}
          onSpotlightWinner={stableProjectorHandlers.onSpotlightWinner}
          onUpdateSpotlightDeck={stableProjectorHandlers.onUpdateSpotlightDeck}
          onNotifyError={stableProjectorHandlers.onNotifyError}
          onOpenGroupRules={stableProjectorHandlers.onOpenGroupRules}
          onOpenSettings={stableProjectorHandlers.onOpenSettings}
          onOpenShortcuts={stableProjectorHandlers.onOpenShortcuts}
          onReshuffle={stableProjectorHandlers.onReshuffle}
          onRotateRoles={stableProjectorHandlers.onRotateRoles}
          onClearRoles={stableProjectorHandlers.onClearRoles}
          onRemoveStudentRole={stableProjectorHandlers.onRemoveStudentRole}
          onToggleLockStudent={stableProjectorHandlers.onToggleLockStudent}
          onAdjustGroupPoints={stableProjectorHandlers.onAdjustGroupPoints}
          onSaveFloorPlan={stableProjectorHandlers.onSaveFloorPlan}
          onMoveStudent={stableProjectorHandlers.onMoveStudent}
          onOpenQuickMove={stableProjectorHandlers.onOpenQuickMove}
          onRemoveAbsentFromGroups={stableProjectorHandlers.onRemoveAbsentFromGroups}
          onRestorePresentStudent={stableProjectorHandlers.onRestorePresentStudent}
          onUpdatePassStoplight={handleUpdatePassStoplight}
          onUpdateMaxConcurrentPasses={handleUpdateMaxConcurrentPasses}
          onIssuePass={handleIssuePass}
          onReturnStudent={handleReturnStudent}
          onAddToQueue={handleAddToQueue}
          onRemoveFromQueue={handleRemoveFromQueue}
          onMoveQueueUp={handleMoveQueueUp}
        />

        <ProjectorRulesModal
          open={projectorRulesOpen}
          section={activeSection}
          autoRotateRoles={appSettings.autoRotateRoles}
          onSelectQuickSize={handleSelectQuickSize}
          onSelectQuickCount={handleSelectQuickCount}
          onToggleForceCount={handleToggleForceCount}
          onToggleAutoRotateRoles={handleToggleAutoRotateRoles}
          onReshuffleAndClose={() => {
            handleGenerateGroups();
            setProjectorRulesOpen(false);
          }}
          onClose={() => setProjectorRulesOpen(false)}
        />

        <QuickMoveModal
          target={quickMoveTarget}
          section={activeSection}
          students={students}
          onExecuteMove={(toGroupId) => {
            if (quickMoveTarget) {
              handleMoveStudent(
                quickMoveTarget.studentId,
                quickMoveTarget.currentGroupId,
                toGroupId
              );
            }
            setQuickMoveTarget(null);
          }}
          onClose={() => setQuickMoveTarget(null)}
        />

        <SettingsModal
          open={settingsOpen}
          initialSubTab={settingsInitialSubTab}
          settings={appSettings}
          sections={mergedSections}
          sectionsCount={mergedSections.length}
          activeSection={activeSection}
          students={students}
          activeSectionName={activeSection?.name}
          onPreviewTheme={(theme) =>
            setPreviewTheme(theme === appSettings.theme ? null : theme)
          }
          onSave={handleSaveSettings}
          onApplyGroupingToAllSections={handleApplyGroupingDefaultsToAll}
          onSelectQuickSize={handleSelectQuickSize}
          onSelectQuickCount={handleSelectQuickCount}
          onToggleForceCount={handleToggleForceCount}
          onToggleAutoRotateRoles={handleToggleAutoRotateRoles}
          onToggleAvoidRecentPairs={handleToggleAvoidRecentPairs}
          onUpdatePairRules={handleUpdatePairRules}
          onGenerateGroups={handleGenerateGroups}
          onRenameSection={handleRenameSection}
          onOpenEditClasses={() => setEditClassesOpen(true)}
          onDeleteSection={handleDeleteSection}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onClose={() => {
            setPreviewTheme(null);
            setSettingsOpen(false);
          }}
        />

        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto px-4 py-2.5 rounded-xl font-bold text-xs shadow-2xl flex items-center gap-2 ${
                toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-amber-400 text-black'
              }`}
            >
              <span>{toast.type === 'error' ? '⚠️' : '✅'}</span>
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <HeaderBar
        sections={mergedSections}
        activeSectionId={activeSection?.id || ''}
        teacherEmail={teacherEmail}
        syncing={syncing}
        activeTab={activeTab}
        currentlyOutCount={currentlyOutCount}
        currentBellSlotLabel={bellEvaluation.currentSlotLabel}
        presentationUrl={presentationUrl}
        controllerUrl={controllerUrl}
        isControllerMode={isControllerMode}
        onSwitchSection={handleSwitchSection}
        onOpenAddSection={() => setAddSectionOpen(true)}
        onOpenEditSections={() => setEditClassesOpen(true)}
        onOpenProjector={() => setProjectorOpen(true)}
        onOpenSpotlight={handleOpenSpotlight}
        onOpenPopoutTimer={handleOpenPopoutTimer}
        onOpenPassPopout={() => void handleOpenPassPopout()}
        onOpenSettings={() => openSettings('themes')}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onSignOut={() => void signOutTeacher()}
        onSwitchTab={handleTabChange}
      />

      <SmartboardRemoteBar
        smartboardConnected={smartboardConnected}
        presentationUrl={presentationUrl}
        screen={presentationScreen}
        projectorLayout={liveProjectorLayout}
        showChecklistSidebar={liveChecklistSidebar}
        textScale={liveTextScale}
        showNoiseMeter={liveNoiseMeter}
        fistOpen={liveFistOpen}
        spotlightWinner={spotlightWinner}
        timer={classroomTimer}
        onSetSmartboardScreen={handleRemoteSetScreen}
        onToggleChecklistSidebar={handleToggleChecklistSidebar}
        onRunRemoteSpotlight={handleRemoteSpotlight}
        onClearSpotlightWinner={() => {
          setSpotlightWinner(null);
          persistLiveDisplay({ spotlightWinner: null });
        }}
        onToggleFist={() => {
          const next = !liveFistOpen;
          setLiveFistOpen(next);
          if (next) {
            setPresentationScreen('groups');
            persistLiveDisplay({ screen: 'groups', fistOpen: true });
          } else {
            persistLiveDisplay({ fistOpen: false });
          }
        }}
        onToggleNoiseMeter={() => {
          const next = !liveNoiseMeter;
          setLiveNoiseMeter(next);
          if (next) {
            setPresentationScreen('groups');
            persistLiveDisplay({ screen: 'groups', showNoiseMeter: true });
          } else {
            persistLiveDisplay({ showNoiseMeter: false });
          }
        }}
        onAdjustTextScale={(delta) => {
          const next = Math.max(1, Math.min(5, liveTextScale + delta));
          setLiveTextScale(next);
          try {
            window.localStorage.setItem('tiger_projector_scale_v2', String(next));
          } catch {
            // ignore
          }
          persistLiveDisplay({ textScale: next });
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {activeTab === 'groups' && (
          <ColorGroupsTab
            section={activeSection}
            students={students}
            autoRotateRoles={appSettings.autoRotateRoles}
            onToggleAutoRotateRoles={handleToggleAutoRotateRoles}
            onGenerateGroups={handleGenerateGroups}
            onRotateRoles={handleRotateRoles}
            onClearRoles={handleClearRoles}
            onRemoveStudentRole={handleRemoveStudentRole}
            onToggleLockStudent={handleToggleLockStudent}
            onAdjustGroupPoints={handleAdjustGroupPoints}
            onResetAllGroupPoints={handleResetAllGroupPoints}
            onSaveFloorPlan={handleSaveFloorPlan}
            onApplyFloorPlanToAll={handleApplyFloorPlanToAll}
            onMoveStudent={handleMoveStudent}
            onRemoveStudentFromGroup={handleRemoveStudentFromGroup}
            onOpenQuickMove={(studentId, currentGroupId) =>
              setQuickMoveTarget({ studentId, currentGroupId })
            }
            onCopyText={handleCopyGroupsText}
            onExportCSV={handleExportCSV}
            onPrint={() => window.print()}
            onOpenGroupRules={() => openSettings('group_rules')}
          />
        )}

        {activeTab === 'roster' && (
          <ClassRosterTab
            section={activeSection}
            students={students}
            maxPasses={appSettings.maxQuarterPasses}
            onAddStudent={handleAddStudent}
            onBulkImport={handleBulkImport}
            onSetAttendanceStatus={handleSetAttendanceStatus}
            onDropTardyIntoSeat={handleDropTardyIntoSeat}
            onRenameStudent={handleRenameStudent}
            onUpdateBadgeCode={handleUpdateBadgeCode}
            onMarkAllAttendance={handleMarkAllAttendance}
            onDeleteStudent={handleDeleteStudent}
            onOpenStudentHistory={openStudentDocHistory}
            onOpenStudentInfo={(st) => setInfoModalStudentId(st.id)}
            onOpenReportUpload={() => setReportUploadOpen(true)}
            onOpenReferralEmail={(st) =>
              openReferralModal(
                st
                  ? {
                      studentId: st.id,
                      studentName: st.name,
                      defaultInfractions:
                        st.attendanceStatus === 'tardy'
                          ? ['tardy']
                          : st.attendanceStatus === 'absent' || !st.present
                          ? ['cutting']
                          : st.passesUsed >= appSettings.maxQuarterPasses
                          ? ['bathroom']
                          : ['tardy'],
                      defaultOccurrence:
                        st.passesUsed >= appSettings.maxQuarterPasses
                          ? Math.max(1, st.passesUsed)
                          : 1,
                    }
                  : undefined
              )
            }
          />
        )}

        {activeTab === 'passes' && (
          <HallPassesTab
            section={activeSection}
            students={students}
            passLogs={passLogs}
            maxPasses={appSettings.maxQuarterPasses}
            maxConcurrentPasses={appSettings.maxConcurrentPasses}
            warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
            longPassAlertMinutes={appSettings.longPassAlertMinutes}
            exemptDestinations={appSettings.exemptDestinations}
            deadZone={bellEvaluation.deadZone}
            onIssuePass={handleIssuePass}
            onReturnStudent={handleReturnStudent}
            onAdjustPassCount={handleAdjustPassCount}
            onAddToQueue={handleAddToQueue}
            onRemoveFromQueue={handleRemoveFromQueue}
            onMoveQueueUp={handleMoveQueueUp}
            onClearQueue={handleClearQueue}
            onOpenPassPopout={() => void handleOpenPassPopout()}
            onOpenFullScreenPass={() => setFullScreenPassOpen(true)}
            onUpdatePassStoplight={handleUpdatePassStoplight}
            onOpenResetModal={() => setResetModalOpen(true)}
            onOpenStudentHistory={openStudentDocHistory}
            onOpenStudentHistoryTarget={openStudentHistory}
            onEditLog={setEditingLog}
            onDeleteLog={(log) => void handleDeleteLog(log).catch(() => undefined)}
            onOpenClearHistory={() => setClearHistoryOpen(true)}
            onOpenReferralEmail={(ctx) =>
              openReferralModal(
                ctx
                  ? {
                      ...ctx,
                      defaultInfractions: ['bathroom'],
                    }
                  : { defaultInfractions: ['bathroom'] }
              )
            }
          />
        )}

        {activeTab === 'checklist' && (
          <ChecklistTab
            key={activeSection?.id || 'none'}
            section={activeSection}
            sectionsCount={mergedSections.length}
            showChecklistSidebar={liveChecklistSidebar}
            onSaveChecklist={handleSaveChecklist}
            onCopyChecklistToAll={handleCopyChecklistToAll}
            onPresentOnSmartboard={() => handleRemoteSetScreen('checklist')}
            onOpenLocalPresentation={() => setChecklistPresentationOpen(true)}
            onToggleChecklistSidebar={handleToggleChecklistSidebar}
          />
        )}

        {activeTab === 'referrals' && (
          <ReferralsTab
            initialContext={referralTabContext}
            section={activeSection}
            students={students}
            passLogs={passLogs}
            maxPasses={appSettings.maxQuarterPasses}
            teacherEmail={teacherEmail}
            onOpenStudentInfo={(st) => setInfoModalStudentId(st.id)}
            onCopied={(msg) => showToast(msg)}
          />
        )}
      </main>

      {/* Projector View Overlay */}
      <ProjectorOverlay
        open={projectorOpen}
        section={activeSection}
        students={students}
        spotlightWinner={spotlightWinner}
        spotlightTrigger={spotlightTrigger}
        timerToggleTrigger={timerToggleTrigger}
        fistToFiveTrigger={fistToFiveTrigger}
        timerSoundEnabled={appSettings.timerSoundEnabled}
        timer={classroomTimer}
        controllerUrl={controllerUrl}
        checklistSidebar={
          liveChecklistSidebar ? (
            <ChecklistDisplay
              mode="sidebar"
              section={activeSection}
              onToggleItem={(id) => void handleToggleChecklistItem(id).catch(() => undefined)}
              onExpandFullScreen={() => {
                setProjectorOpen(false);
                setChecklistPresentationOpen(true);
              }}
              onClose={() => {
                setLiveChecklistSidebar(false);
                persistLiveDisplay({ showChecklistSidebar: false });
              }}
            />
          ) : undefined
        }
        controlledLayout={liveProjectorLayout}
        onChangeLayout={(next) => {
          setLiveProjectorLayout(next);
          persistLiveDisplay({ projectorLayout: next });
        }}
        controlledTextScale={liveTextScale}
        onChangeTextScale={(next) => {
          setLiveTextScale(next);
          persistLiveDisplay({ textScale: next });
        }}
        controlledNoiseMeter={liveNoiseMeter}
        onChangeNoiseMeter={(next) => {
          setLiveNoiseMeter(next);
          persistLiveDisplay({ showNoiseMeter: next });
        }}
        controlledAbsentPanel={liveAbsentPanel}
        onChangeAbsentPanel={(next) => {
          setLiveAbsentPanel(next);
          persistLiveDisplay({ showAbsentPanel: next });
        }}
        controlledFistOpen={liveFistOpen}
        onChangeFistOpen={(next) => {
          setLiveFistOpen(next);
          persistLiveDisplay({ fistOpen: next });
        }}
        onOpenPopoutTimer={stableProjectorHandlers.onOpenPopoutTimer}
        onSpotlightWinner={stableProjectorHandlers.onSpotlightWinner}
        onUpdateSpotlightDeck={stableProjectorHandlers.onUpdateSpotlightDeck}
        onNotifyError={stableProjectorHandlers.onNotifyError}
        onClose={stableProjectorHandlers.onClose}
        onOpenGroupRules={stableProjectorHandlers.onOpenGroupRules}
        onOpenSettings={stableProjectorHandlers.onOpenSettings}
        onOpenShortcuts={stableProjectorHandlers.onOpenShortcuts}
        onReshuffle={stableProjectorHandlers.onReshuffle}
        onRotateRoles={stableProjectorHandlers.onRotateRoles}
        onClearRoles={stableProjectorHandlers.onClearRoles}
        onRemoveStudentRole={stableProjectorHandlers.onRemoveStudentRole}
        onToggleLockStudent={stableProjectorHandlers.onToggleLockStudent}
        onAdjustGroupPoints={stableProjectorHandlers.onAdjustGroupPoints}
        onSaveFloorPlan={stableProjectorHandlers.onSaveFloorPlan}
        onMoveStudent={stableProjectorHandlers.onMoveStudent}
        onOpenQuickMove={stableProjectorHandlers.onOpenQuickMove}
        onRemoveAbsentFromGroups={stableProjectorHandlers.onRemoveAbsentFromGroups}
        onRestorePresentStudent={stableProjectorHandlers.onRestorePresentStudent}
      />

      {/* Large Animated Pop-Out Timer Overlay */}
      {timerPopoutOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-6"
          onClick={() => setTimerPopoutOpen(false)}
        >
          <div
            className="w-full max-w-4xl h-[92vh] max-h-[820px] rounded-3xl overflow-hidden border border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <PopoutTimerDisplay
              timer={classroomTimer}
              sectionName={activeSection?.name}
              timerSoundEnabled={appSettings.timerSoundEnabled}
              onFloatPip={() => void handleFloatTimerPip()}
              onOpenSettings={() => {
                setTimerPopoutOpen(false);
                setSettingsOpen(true);
              }}
              onClose={() => setTimerPopoutOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Document PiP Floating Timer Portal */}
      {timerPipContainer &&
        createPortal(
          <PopoutTimerDisplay
            timer={classroomTimer}
            sectionName={activeSection?.name}
            timerSoundEnabled={appSettings.timerSoundEnabled}
            standalone
            onOpenSettings={() => {
              setSettingsOpen(true);
              window.focus();
            }}
            onClose={() => {
              timerPipWindowRef.current?.close();
              timerPipWindowRef.current = null;
              setTimerPipContainer(null);
            }}
          />,
          timerPipContainer
        )}

      {/* Document PiP Floating Window Portal */}
      {pipContainer &&
        createPortal(
          <PassMonitorBoard
            section={activeSection}
            students={students}
            maxPasses={appSettings.maxQuarterPasses}
            maxConcurrentPasses={appSettings.maxConcurrentPasses}
            warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
            longPassAlertMinutes={appSettings.longPassAlertMinutes}
            exemptDestinations={appSettings.exemptDestinations}
            deadZone={bellEvaluation.deadZone}
            onAddToQueue={handleAddToQueue}
            onRemoveFromQueue={handleRemoveFromQueue}
            onMoveQueueUp={handleMoveQueueUp}
            onClearQueue={handleClearQueue}
            onIssuePass={handleIssuePass}
            onReturnStudent={handleReturnStudent}
            onUpdatePassStoplight={handleUpdatePassStoplight}
            onOpenFullScreenPass={() => {
              pipWindowRef.current?.close();
              pipWindowRef.current = null;
              setPipContainer(null);
              setFullScreenPassOpen(true);
            }}
            standaloneUrl={standaloneBoardUrl}
            onClose={() => {
              pipWindowRef.current?.close();
              pipWindowRef.current = null;
              setPipContainer(null);
            }}
          />,
          pipContainer
        )}

      {/* Fallback In-App Modal for Browsers / Iframes Without Document PiP */}
      {passBoardModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPassBoardModalOpen(false)}
        >
          <div
            className="bg-slate-950 border border-slate-800 rounded-3xl max-w-xl w-full h-[85vh] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <PassMonitorBoard
              section={activeSection}
              students={students}
              maxPasses={appSettings.maxQuarterPasses}
              maxConcurrentPasses={appSettings.maxConcurrentPasses}
              warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
              longPassAlertMinutes={appSettings.longPassAlertMinutes}
              exemptDestinations={appSettings.exemptDestinations}
              deadZone={bellEvaluation.deadZone}
              onAddToQueue={handleAddToQueue}
              onRemoveFromQueue={handleRemoveFromQueue}
              onMoveQueueUp={handleMoveQueueUp}
              onClearQueue={handleClearQueue}
              onIssuePass={handleIssuePass}
              onReturnStudent={handleReturnStudent}
              onUpdatePassStoplight={handleUpdatePassStoplight}
              onOpenFullScreenPass={() => {
                setPassBoardModalOpen(false);
                setFullScreenPassOpen(true);
              }}
              standaloneUrl={standaloneBoardUrl}
              onClose={() => setPassBoardModalOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Full Screen Student-Friendly Hall Pass & Stoplight Display */}
      <FullScreenPassDisplay
        open={fullScreenPassOpen}
        section={activeSection}
        students={students}
        maxPasses={appSettings.maxQuarterPasses}
        maxConcurrentPasses={appSettings.maxConcurrentPasses}
        warnPassAlertMinutes={appSettings.warnPassAlertMinutes}
        longPassAlertMinutes={appSettings.longPassAlertMinutes}
        exemptDestinations={appSettings.exemptDestinations}
        deadZone={bellEvaluation.deadZone}
        controllerUrl={controllerUrl}
        checklistSidebar={
          liveChecklistSidebar ? (
            <ChecklistDisplay
              mode="sidebar"
              section={activeSection}
              onToggleItem={(id) => void handleToggleChecklistItem(id).catch(() => undefined)}
              onExpandFullScreen={() => {
                setFullScreenPassOpen(false);
                setChecklistPresentationOpen(true);
              }}
              onClose={() => {
                setLiveChecklistSidebar(false);
                persistLiveDisplay({ showChecklistSidebar: false });
              }}
            />
          ) : undefined
        }
        onUpdatePassStoplight={handleUpdatePassStoplight}
        onUpdateMaxConcurrentPasses={handleUpdateMaxConcurrentPasses}
        onIssuePass={handleIssuePass}
        onReturnStudent={handleReturnStudent}
        onAddToQueue={handleAddToQueue}
        onRemoveFromQueue={handleRemoveFromQueue}
        onMoveQueueUp={handleMoveQueueUp}
        onClose={() => setFullScreenPassOpen(false)}
      />

      {/* Full Screen Daily Checklist Presentation Overlay */}
      {checklistPresentationOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col overflow-hidden">
          <ChecklistDisplay
            mode="fullscreen"
            section={activeSection}
            textScale={liveTextScale}
            onChangeTextScale={(next) => {
              setLiveTextScale(next);
              persistLiveDisplay({ textScale: next });
            }}
            onToggleItem={(id) => void handleToggleChecklistItem(id).catch(() => undefined)}
            onResetChecks={() => void handleResetChecklistChecks().catch(() => undefined)}
            showInlineExit
            onClose={() => setChecklistPresentationOpen(false)}
          />
        </div>
      )}

      <ProjectorRulesModal
        open={projectorRulesOpen}
        section={activeSection}
        autoRotateRoles={appSettings.autoRotateRoles}
        onSelectQuickSize={handleSelectQuickSize}
        onSelectQuickCount={handleSelectQuickCount}
        onToggleForceCount={handleToggleForceCount}
        onToggleAutoRotateRoles={handleToggleAutoRotateRoles}
        onReshuffleAndClose={() => {
          handleGenerateGroups();
          setProjectorRulesOpen(false);
        }}
        onClose={() => setProjectorRulesOpen(false)}
      />

      <AddSectionModal
        open={addSectionOpen}
        onCreate={handleCreateSection}
        onClose={() => setAddSectionOpen(false)}
      />

      <EditClassNamesModal
        open={editClassesOpen}
        sections={mergedSections}
        activeSectionId={activeSection?.id || ''}
        onSaveSections={handleSaveSectionChanges}
        onDeleteSection={handleDeleteSectionById}
        onClose={() => setEditClassesOpen(false)}
      />

      <QuickMoveModal
        target={quickMoveTarget}
        section={activeSection}
        students={students}
        onExecuteMove={(toGroupId) => {
          if (quickMoveTarget) {
            handleMoveStudent(
              quickMoveTarget.studentId,
              quickMoveTarget.currentGroupId,
              toGroupId
            );
          }
          setQuickMoveTarget(null);
        }}
        onClose={() => setQuickMoveTarget(null)}
      />

      <ResetPassesModal
        open={resetModalOpen}
        sectionName={activeSection?.name || 'this section'}
        maxPasses={appSettings.maxQuarterPasses}
        onConfirm={handleResetQuarterPasses}
        onClose={() => setResetModalOpen(false)}
      />

      <StudentHistoryModal
        target={
          historyTarget
            ? {
                ...historyTarget,
                liveStudent:
                  students.find((s) => s.id === historyTarget.id) ||
                  historyTarget.liveStudent,
              }
            : null
        }
        passLogs={passLogs}
        maxPasses={appSettings.maxQuarterPasses}
        longPassAlertMinutes={appSettings.longPassAlertMinutes}
        onReturnStudent={handleReturnStudent}
        onEditLog={setEditingLog}
        onCopiedReport={(msg) => showToast(msg)}
        onOpenReferralEmail={(target) => {
          setHistoryTarget(null);
          openReferralModal({
            studentId: target.id,
            studentName: target.name,
            defaultInfractions: ['bathroom'],
            defaultOccurrence: Math.max(
              1,
              target.liveStudent?.passesUsed ?? target.passesUsed ?? 1
            ),
          });
        }}
        onClose={() => setHistoryTarget(null)}
      />

      <StudentInfoModal
        student={
          infoModalStudentId
            ? students.find((s) => s.id === infoModalStudentId) || null
            : null
        }
        sectionName={activeSection?.name}
        onSaveProfile={handleSaveStudentProfile}
        onCopied={(msg) => showToast(msg)}
        onOpenReferralEmail={(st) =>
          openReferralModal({
            studentId: st.id,
            studentName: st.name,
            defaultInfractions:
              st.attendanceStatus === 'tardy'
                ? ['tardy']
                : st.attendanceStatus === 'absent' || !st.present
                ? ['cutting']
                : st.passesUsed >= appSettings.maxQuarterPasses
                ? ['bathroom']
                : ['tardy'],
          })
        }
        onClose={() => setInfoModalStudentId(null)}
      />

      <StudentInfoUploadModal
        open={reportUploadOpen}
        section={activeSection}
        students={students}
        onApplyReport={handleApplyReportUpload}
        onClose={() => setReportUploadOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        initialSubTab={settingsInitialSubTab}
        settings={appSettings}
        sections={mergedSections}
        sectionsCount={mergedSections.length}
        activeSection={activeSection}
        students={students}
        activeSectionName={activeSection?.name}
        onPreviewTheme={(theme) =>
          setPreviewTheme(theme === appSettings.theme ? null : theme)
        }
        onSave={handleSaveSettings}
        onApplyGroupingToAllSections={handleApplyGroupingDefaultsToAll}
        onSelectQuickSize={handleSelectQuickSize}
        onSelectQuickCount={handleSelectQuickCount}
        onToggleForceCount={handleToggleForceCount}
        onToggleAutoRotateRoles={handleToggleAutoRotateRoles}
        onToggleAvoidRecentPairs={handleToggleAvoidRecentPairs}
        onUpdatePairRules={handleUpdatePairRules}
        onGenerateGroups={handleGenerateGroups}
        onRenameSection={handleRenameSection}
        onOpenEditClasses={() => setEditClassesOpen(true)}
        onDeleteSection={handleDeleteSection}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onClose={() => {
          setPreviewTheme(null);
          setSettingsOpen(false);
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <EditPassLogModal
        log={editingLog}
        maxPasses={appSettings.maxQuarterPasses}
        liveStudent={
          editingLog ? students.find((s) => s.id === editingLog.studentId) : undefined
        }
        onSave={handleSaveEditedLog}
        onDelete={handleDeleteLog}
        onClose={() => setEditingLog(null)}
      />

      <ClearHistoryModal
        open={clearHistoryOpen}
        sectionId={activeSection?.id}
        sectionName={activeSection?.name}
        sectionLogCount={
          activeSection
            ? passLogs.filter((l) => l.sectionId === activeSection.id).length
            : 0
        }
        totalLogCount={passLogs.length}
        onConfirmClear={handleClearHistory}
        onClose={() => setClearHistoryOpen(false)}
      />

      {/* Toast Container */}
      <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-xl font-bold text-xs shadow-2xl flex items-center gap-2 ${
              toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-amber-400 text-black'
            }`}
          >
            <span>{toast.type === 'error' ? '⚠️' : '✅'}</span>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
