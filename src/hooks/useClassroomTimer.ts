import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TIMER_STAGES, type TimerStageItem } from '../types/classroom';
import { playProjectorChime } from '../components/ProjectorOverlay';
import type { TimerSyncSnapshot } from '../lib/liveDisplaySync';

interface UseClassroomTimerOptions {
  defaultTimerSeconds: number;
  timerSoundEnabled: boolean;
  timerStages: TimerStageItem[];
  onTimerFinished: (phaseTitle?: string) => void;
  onLocalChange?: (snapshot: TimerSyncSnapshot) => void;
}

export interface ClassroomTimerControls {
  timerMode: 'single' | 'chained';
  stageIndex: number;
  stages: TimerStageItem[];
  activeStage: TimerStageItem;
  secondsRemaining: number;
  totalPhaseSeconds: number;
  minInput: string;
  secInput: string;
  timerRunning: boolean;
  timerCompleted: boolean;
  showInlineTimer: boolean;
  formattedClock: string;
  setShowInlineTimer: React.Dispatch<React.SetStateAction<boolean>>;
  setMinInputValue: (raw: string) => void;
  setSecInputValue: (raw: string) => void;
  blurTypedInputs: () => void;
  startPauseTimer: () => void;
  resetTimer: () => void;
  adjustSeconds: (delta: number) => void;
  applyPresetSeconds: (seconds: number) => void;
  switchTimerMode: (mode: 'single' | 'chained') => void;
  stepStage: (delta: number) => void;
  selectStage: (index: number) => void;
  getSnapshot: () => TimerSyncSnapshot;
  applyRemoteSnapshot: (snapshot: TimerSyncSnapshot) => void;
}

export function useClassroomTimer({
  defaultTimerSeconds,
  timerSoundEnabled,
  timerStages,
  onTimerFinished,
  onLocalChange,
}: UseClassroomTimerOptions): ClassroomTimerControls {
  const safeDefault = Math.max(10, Math.floor(defaultTimerSeconds || 300));
  const stages = timerStages.length > 0 ? timerStages : DEFAULT_TIMER_STAGES;

  const [showInlineTimer, setShowInlineTimerState] = useState(false);
  const [timerMode, setTimerMode] = useState<'single' | 'chained'>('single');
  const [stageIndex, setStageIndex] = useState(0);
  const [secondsRemaining, setSecondsRemaining] = useState(safeDefault);
  const [customDurationSeconds, setCustomDurationSeconds] = useState(safeDefault);
  const [totalPhaseSeconds, setTotalPhaseSeconds] = useState(safeDefault);
  const [minInput, setMinInput] = useState(() => String(Math.floor(safeDefault / 60)));
  const [secInput, setSecInput] = useState(() =>
    String(safeDefault % 60).padStart(2, '0')
  );
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerCompleted, setTimerCompleted] = useState(false);

  const prevDefaultRef = useRef(safeDefault);
  const onLocalChangeRef = useRef(onLocalChange);
  onLocalChangeRef.current = onLocalChange;
  const onTimerFinishedRef = useRef(onTimerFinished);
  onTimerFinishedRef.current = onTimerFinished;
  const stagesRef = useRef(stages);
  stagesRef.current = stages;
  const timerSoundEnabledRef = useRef(timerSoundEnabled);
  timerSoundEnabledRef.current = timerSoundEnabled;
  const activeStage = stages[Math.min(stageIndex, stages.length - 1)] || stages[0];

  const latestRef = useRef<TimerSyncSnapshot>({
    timerMode,
    stageIndex,
    secondsRemaining,
    customDurationSeconds,
    totalPhaseSeconds,
    minInput,
    secInput,
    timerRunning,
    timerCompleted,
    showInlineTimer,
    updatedAtMs: Date.now(),
  });
  latestRef.current = {
    timerMode,
    stageIndex,
    secondsRemaining,
    customDurationSeconds,
    totalPhaseSeconds,
    minInput,
    secInput,
    timerRunning,
    timerCompleted,
    showInlineTimer,
    updatedAtMs: Date.now(),
  };

  const emitSnapshotPatch = useCallback((patch: Partial<TimerSyncSnapshot>) => {
    const next: TimerSyncSnapshot = {
      ...latestRef.current,
      ...patch,
      updatedAtMs: Date.now(),
    };
    latestRef.current = next;
    onLocalChangeRef.current?.(next);
  }, []);

  const syncInputsFromSeconds = useCallback((totalSecs: number) => {
    const safe = Math.max(0, Math.floor(totalSecs));
    const m = String(Math.floor(safe / 60));
    const s = String(safe % 60).padStart(2, '0');
    setMinInput(m);
    setSecInput(s);
    return { m, s };
  }, []);

  const parseTypedTotalSeconds = useCallback((mRaw: string, sRaw: string): number => {
    const m = Math.max(0, Math.min(999, parseInt(mRaw.replace(/\D/g, ''), 10) || 0));
    const s = Math.max(0, Math.min(5999, parseInt(sRaw.replace(/\D/g, ''), 10) || 0));
    return m * 60 + s;
  }, []);

  const applyTypedTimerValues = useCallback(
    (mRaw: string, sRaw: string, updateCustomBase = true) => {
      const total = parseTypedTotalSeconds(mRaw, sRaw);
      setSecondsRemaining(total);
      setTimerCompleted(false);
      if (updateCustomBase && total > 0) {
        setCustomDurationSeconds(total);
        setTotalPhaseSeconds(total);
      }
      return total;
    },
    [parseTypedTotalSeconds]
  );

  // Sync only when Workspace Settings defaultTimerSeconds changes while idle
  useEffect(() => {
    if (prevDefaultRef.current !== safeDefault) {
      prevDefaultRef.current = safeDefault;
      if (!timerRunning && timerMode === 'single') {
        setCustomDurationSeconds(safeDefault);
        setTotalPhaseSeconds(safeDefault);
        setSecondsRemaining(safeDefault);
        setTimerCompleted(false);
        syncInputsFromSeconds(safeDefault);
      }
    }
  }, [safeDefault, timerRunning, timerMode, syncInputsFromSeconds]);

  // Clamp stageIndex if stages shrink in Settings
  useEffect(() => {
    if (stageIndex >= stages.length) {
      setStageIndex(Math.max(0, stages.length - 1));
    }
  }, [stageIndex, stages.length]);

  // 1s Countdown Interval (reads latestRef cleanly without side effects inside state updaters)
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      const snap = latestRef.current;
      const prev = snap.secondsRemaining;
      const currentStages = stagesRef.current;
      if (prev <= 1) {
        if (snap.timerMode === 'chained' && snap.stageIndex + 1 < currentStages.length) {
          const nextIdx = snap.stageIndex + 1;
          const nextStage = currentStages[nextIdx];
          const nextSecs = nextStage.durationSeconds;
          setStageIndex(nextIdx);
          setTotalPhaseSeconds(nextSecs);
          setSecondsRemaining(nextSecs);
          setTimerCompleted(false);
          const { m, s } = syncInputsFromSeconds(nextSecs);
          if (timerSoundEnabledRef.current) playProjectorChime();
          onTimerFinishedRef.current(nextStage.title);
          emitSnapshotPatch({
            stageIndex: nextIdx,
            totalPhaseSeconds: nextSecs,
            secondsRemaining: nextSecs,
            timerCompleted: false,
            minInput: m,
            secInput: s,
          });
          return;
        }
        setTimerRunning(false);
        setTimerCompleted(true);
        setSecondsRemaining(0);
        const { m, s } = syncInputsFromSeconds(0);
        if (timerSoundEnabledRef.current) playProjectorChime();
        onTimerFinishedRef.current();
        emitSnapshotPatch({
          timerRunning: false,
          timerCompleted: true,
          secondsRemaining: 0,
          minInput: m,
          secInput: s,
        });
        return;
      }

      const next = prev - 1;
      setSecondsRemaining(next);
      syncInputsFromSeconds(next);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, syncInputsFromSeconds, emitSnapshotPatch]);

  const setShowInlineTimer = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (action) => {
      const prev = latestRef.current.showInlineTimer;
      const next = typeof action === 'function' ? action(prev) : action;
      setShowInlineTimerState(next);
      emitSnapshotPatch({ showInlineTimer: next });
    },
    [emitSnapshotPatch]
  );

  const setMinInputValue = useCallback(
    (raw: string) => {
      const cleaned = raw.replace(/\D/g, '').slice(0, 3);
      setMinInput(cleaned);
      const total = applyTypedTimerValues(cleaned, secInput, true);
      emitSnapshotPatch({
        minInput: cleaned,
        secondsRemaining: total,
        timerCompleted: false,
        ...(total > 0 ? { customDurationSeconds: total, totalPhaseSeconds: total } : {}),
      });
    },
    [secInput, applyTypedTimerValues, emitSnapshotPatch]
  );

  const setSecInputValue = useCallback(
    (raw: string) => {
      const cleaned = raw.replace(/\D/g, '').slice(0, 2);
      setSecInput(cleaned);
      const total = applyTypedTimerValues(minInput, cleaned, true);
      emitSnapshotPatch({
        secInput: cleaned,
        secondsRemaining: total,
        timerCompleted: false,
        ...(total > 0 ? { customDurationSeconds: total, totalPhaseSeconds: total } : {}),
      });
    },
    [minInput, applyTypedTimerValues, emitSnapshotPatch]
  );

  const blurTypedInputs = useCallback(() => {
    const total = applyTypedTimerValues(minInput, secInput, true);
    const { m, s } = syncInputsFromSeconds(total);
    emitSnapshotPatch({
      minInput: m,
      secInput: s,
      secondsRemaining: total,
      timerCompleted: false,
      ...(total > 0 ? { customDurationSeconds: total, totalPhaseSeconds: total } : {}),
    });
  }, [minInput, secInput, applyTypedTimerValues, syncInputsFromSeconds, emitSnapshotPatch]);

  const startPauseTimer = useCallback(() => {
    setShowInlineTimerState(true);
    setTimerCompleted(false);
    if (timerRunning) {
      setTimerRunning(false);
      const { m, s } = syncInputsFromSeconds(secondsRemaining);
      emitSnapshotPatch({
        showInlineTimer: true,
        timerCompleted: false,
        timerRunning: false,
        secondsRemaining,
        minInput: m,
        secInput: s,
      });
    } else if (timerMode === 'chained') {
      const dur = secondsRemaining > 0 ? secondsRemaining : activeStage.durationSeconds;
      const nextTotal = secondsRemaining <= 0 ? activeStage.durationSeconds : totalPhaseSeconds;
      if (secondsRemaining <= 0) {
        setTotalPhaseSeconds(activeStage.durationSeconds);
      }
      setSecondsRemaining(dur);
      const { m, s } = syncInputsFromSeconds(dur);
      setTimerRunning(true);
      emitSnapshotPatch({
        showInlineTimer: true,
        timerCompleted: false,
        timerRunning: true,
        secondsRemaining: dur,
        totalPhaseSeconds: nextTotal,
        minInput: m,
        secInput: s,
      });
    } else {
      const total = applyTypedTimerValues(minInput, secInput, true);
      if (total <= 0) {
        const fallback = customDurationSeconds > 0 ? customDurationSeconds : safeDefault;
        setSecondsRemaining(fallback);
        setTotalPhaseSeconds(fallback);
        const { m, s } = syncInputsFromSeconds(fallback);
        setTimerRunning(true);
        emitSnapshotPatch({
          showInlineTimer: true,
          timerCompleted: false,
          timerRunning: true,
          secondsRemaining: fallback,
          totalPhaseSeconds: fallback,
          minInput: m,
          secInput: s,
        });
        return;
      }
      const { m, s } = syncInputsFromSeconds(total);
      const nextTotal =
        total > totalPhaseSeconds || secondsRemaining <= 0 ? total : totalPhaseSeconds;
      if (nextTotal !== totalPhaseSeconds) {
        setTotalPhaseSeconds(nextTotal);
      }
      setTimerRunning(true);
      emitSnapshotPatch({
        showInlineTimer: true,
        timerCompleted: false,
        timerRunning: true,
        secondsRemaining: total,
        totalPhaseSeconds: nextTotal,
        customDurationSeconds: total,
        minInput: m,
        secInput: s,
      });
    }
  }, [
    timerRunning,
    secondsRemaining,
    timerMode,
    activeStage,
    minInput,
    secInput,
    customDurationSeconds,
    safeDefault,
    totalPhaseSeconds,
    syncInputsFromSeconds,
    applyTypedTimerValues,
    emitSnapshotPatch,
  ]);

  const resetTimer = useCallback(() => {
    setTimerRunning(false);
    setTimerCompleted(false);
    const resetTo =
      timerMode === 'chained'
        ? activeStage.durationSeconds
        : customDurationSeconds > 0
        ? customDurationSeconds
        : safeDefault;
    setSecondsRemaining(resetTo);
    setTotalPhaseSeconds(resetTo);
    const { m, s } = syncInputsFromSeconds(resetTo);
    emitSnapshotPatch({
      timerRunning: false,
      timerCompleted: false,
      secondsRemaining: resetTo,
      totalPhaseSeconds: resetTo,
      minInput: m,
      secInput: s,
    });
  }, [
    timerMode,
    activeStage,
    customDurationSeconds,
    safeDefault,
    syncInputsFromSeconds,
    emitSnapshotPatch,
  ]);

  const adjustSeconds = useCallback(
    (delta: number) => {
      const snap = latestRef.current;
      const next = Math.max(0, Math.min(59999, snap.secondsRemaining + delta));
      let nextCustom = snap.customDurationSeconds;
      let nextTotal = snap.totalPhaseSeconds;
      if (!snap.timerRunning && next > 0) {
        nextCustom = next;
        nextTotal = next;
        setCustomDurationSeconds(next);
        setTotalPhaseSeconds(next);
      } else if (next > snap.totalPhaseSeconds) {
        nextTotal = next;
        setTotalPhaseSeconds(next);
      }
      setTimerCompleted(false);
      setSecondsRemaining(next);
      const { m, s } = syncInputsFromSeconds(next);
      emitSnapshotPatch({
        timerCompleted: false,
        secondsRemaining: next,
        customDurationSeconds: nextCustom,
        totalPhaseSeconds: nextTotal,
        minInput: m,
        secInput: s,
      });
    },
    [syncInputsFromSeconds, emitSnapshotPatch]
  );

  const applyPresetSeconds = useCallback(
    (seconds: number) => {
      const safe = Math.max(5, Math.min(59999, Math.round(seconds)));
      setTimerRunning(false);
      setTimerMode('single');
      setTimerCompleted(false);
      setCustomDurationSeconds(safe);
      setTotalPhaseSeconds(safe);
      setSecondsRemaining(safe);
      const { m, s } = syncInputsFromSeconds(safe);
      emitSnapshotPatch({
        timerRunning: false,
        timerMode: 'single',
        timerCompleted: false,
        customDurationSeconds: safe,
        totalPhaseSeconds: safe,
        secondsRemaining: safe,
        minInput: m,
        secInput: s,
      });
    },
    [syncInputsFromSeconds, emitSnapshotPatch]
  );

  const switchTimerMode = useCallback(
    (mode: 'single' | 'chained') => {
      setTimerRunning(false);
      setTimerCompleted(false);
      setTimerMode(mode);
      if (mode === 'chained') {
        setStageIndex(0);
        const first = stages[0];
        setSecondsRemaining(first.durationSeconds);
        setTotalPhaseSeconds(first.durationSeconds);
        const { m, s } = syncInputsFromSeconds(first.durationSeconds);
        emitSnapshotPatch({
          timerRunning: false,
          timerCompleted: false,
          timerMode: 'chained',
          stageIndex: 0,
          secondsRemaining: first.durationSeconds,
          totalPhaseSeconds: first.durationSeconds,
          minInput: m,
          secInput: s,
        });
      } else {
        const target = customDurationSeconds > 0 ? customDurationSeconds : safeDefault;
        setSecondsRemaining(target);
        setTotalPhaseSeconds(target);
        const { m, s } = syncInputsFromSeconds(target);
        emitSnapshotPatch({
          timerRunning: false,
          timerCompleted: false,
          timerMode: 'single',
          secondsRemaining: target,
          totalPhaseSeconds: target,
          minInput: m,
          secInput: s,
        });
      }
    },
    [stages, customDurationSeconds, safeDefault, syncInputsFromSeconds, emitSnapshotPatch]
  );

  const selectStage = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(stages.length - 1, index));
      setTimerRunning(false);
      setTimerCompleted(false);
      setTimerMode('chained');
      setStageIndex(clamped);
      const st = stages[clamped];
      setSecondsRemaining(st.durationSeconds);
      setTotalPhaseSeconds(st.durationSeconds);
      const { m, s } = syncInputsFromSeconds(st.durationSeconds);
      emitSnapshotPatch({
        timerRunning: false,
        timerCompleted: false,
        timerMode: 'chained',
        stageIndex: clamped,
        secondsRemaining: st.durationSeconds,
        totalPhaseSeconds: st.durationSeconds,
        minInput: m,
        secInput: s,
      });
    },
    [stages, syncInputsFromSeconds, emitSnapshotPatch]
  );

  const stepStage = useCallback(
    (delta: number) => {
      selectStage(stageIndex + delta);
    },
    [stageIndex, selectStage]
  );

  const getSnapshot = useCallback((): TimerSyncSnapshot => ({ ...latestRef.current }), []);

  const applyRemoteSnapshot = useCallback((snapshot: TimerSyncSnapshot) => {
    const elapsedSinceSent = snapshot.timerRunning
      ? Math.max(0, Math.floor((Date.now() - snapshot.updatedAtMs) / 1000))
      : 0;
    const adjustedSecs = Math.max(0, snapshot.secondsRemaining - elapsedSinceSent);
    const stillRunning = snapshot.timerRunning && adjustedSecs > 0;
    const completed = snapshot.timerCompleted || (snapshot.timerRunning && adjustedSecs <= 0);

    setTimerMode(snapshot.timerMode);
    setStageIndex(snapshot.stageIndex);
    setCustomDurationSeconds(snapshot.customDurationSeconds);
    setTotalPhaseSeconds(snapshot.totalPhaseSeconds);
    setSecondsRemaining(adjustedSecs);
    setTimerRunning(stillRunning);
    setTimerCompleted(completed);
    setShowInlineTimerState(snapshot.showInlineTimer);
    if (elapsedSinceSent > 0) {
      setMinInput(String(Math.floor(adjustedSecs / 60)));
      setSecInput(String(adjustedSecs % 60).padStart(2, '0'));
    } else {
      setMinInput(snapshot.minInput);
      setSecInput(snapshot.secInput);
    }
  }, []);

  const mins = Math.floor(secondsRemaining / 60);
  const secs = secondsRemaining % 60;
  const formattedClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return useMemo(
    () => ({
      timerMode,
      stageIndex,
      stages,
      activeStage,
      secondsRemaining,
      totalPhaseSeconds,
      minInput,
      secInput,
      timerRunning,
      timerCompleted,
      showInlineTimer,
      formattedClock,
      setShowInlineTimer,
      setMinInputValue,
      setSecInputValue,
      blurTypedInputs,
      startPauseTimer,
      resetTimer,
      adjustSeconds,
      applyPresetSeconds,
      switchTimerMode,
      stepStage,
      selectStage,
      getSnapshot,
      applyRemoteSnapshot,
    }),
    [
      timerMode,
      stageIndex,
      stages,
      activeStage,
      secondsRemaining,
      totalPhaseSeconds,
      minInput,
      secInput,
      timerRunning,
      timerCompleted,
      showInlineTimer,
      formattedClock,
      setShowInlineTimer,
      setMinInputValue,
      setSecInputValue,
      blurTypedInputs,
      startPauseTimer,
      resetTimer,
      adjustSeconds,
      applyPresetSeconds,
      switchTimerMode,
      stepStage,
      selectStage,
      getSnapshot,
      applyRemoteSnapshot,
    ]
  );
}
