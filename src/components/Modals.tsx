import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  GripVertical,
  Lock,
  Pencil,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import {
  COLOR_DEFINITIONS,
  LIMITS,
  type ClassSectionDoc,
  type StudentDoc,
} from '../types/classroom';
import { formatRuleSummary } from '../lib/grouping';

/* 1. Spotlight Modal */
interface SpotlightModalProps {
  open: boolean;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  onWinnerPicked: (winner: { studentName: string; groupName: string }) => void;
  onNotifyError: (msg: string) => void;
  onClose: () => void;
}

export const SpotlightModal: React.FC<SpotlightModalProps> = ({
  open,
  section,
  students,
  onWinnerPicked,
  onNotifyError,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState('Ready?');
  const [displayGroup, setDisplayGroup] = useState('Click Pick Random Student below');
  const [isSpinning, setIsSpinning] = useState(false);
  const spinIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      if (spinIntervalRef.current !== null) {
        window.clearInterval(spinIntervalRef.current);
        spinIntervalRef.current = null;
      }
      setDisplayName('Ready?');
      setDisplayGroup('Click Pick Random Student below');
      setIsSpinning(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (spinIntervalRef.current !== null) {
        window.clearInterval(spinIntervalRef.current);
        spinIntervalRef.current = null;
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const assigned: Array<{ studentName: string; groupName: string }> = [];
  (section?.groups || []).forEach((g) => {
    g.studentIds.forEach((sid) => {
      const st = studentMap.get(sid);
      if (st) {
        assigned.push({ studentName: st.name, groupName: g.name });
      }
    });
  });

  const handlePick = () => {
    if (assigned.length === 0) {
      onNotifyError('Generate groups first before picking a student!');
      return;
    }
    if (isSpinning) return;
    setIsSpinning(true);
    let count = 0;
    if (spinIntervalRef.current !== null) {
      window.clearInterval(spinIntervalRef.current);
    }
    spinIntervalRef.current = window.setInterval(() => {
      const rand = assigned[Math.floor(Math.random() * assigned.length)];
      setDisplayName(rand.studentName);
      setDisplayGroup(`Station: ${rand.groupName}`);
      count++;
      if (count >= 20) {
        if (spinIntervalRef.current !== null) {
          window.clearInterval(spinIntervalRef.current);
          spinIntervalRef.current = null;
        }
        const winner = assigned[Math.floor(Math.random() * assigned.length)];
        setDisplayName(winner.studentName);
        setDisplayGroup(`🏆 Winner from ${winner.groupName}!`);
        setIsSpinning(false);
        onWinnerPicked(winner);
      }
    }, 80);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tiger Student Spotlight"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-amber-500/50 rounded-3xl max-w-lg w-full p-6 space-y-6 text-center"
      >
        <div className="w-16 h-16 bg-amber-400 text-black rounded-2xl mx-auto flex items-center justify-center text-3xl font-black">
          🎯
        </div>
        <div>
          <h3 className="font-black text-2xl text-white">Tiger Student Spotlight</h3>
          <p className="text-xs text-slate-400 mt-1">
            Randomly selecting a student from active color groups.
          </p>
        </div>

        <div className="bg-slate-950 border-2 border-amber-400/80 rounded-2xl py-8 px-4">
          <span className="font-black text-3xl sm:text-4xl text-amber-300 block tracking-tight">
            {displayName}
          </span>
          <span className="text-sm font-bold text-slate-400 block mt-2">{displayGroup}</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handlePick}
            disabled={isSpinning}
            className="flex-1 py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black font-black text-base rounded-xl transition-all cursor-pointer"
          >
            🎲 Pick Random Student
          </button>
          <button
            onClick={onClose}
            className="px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm rounded-xl border border-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Projector Quick Group Rules Modal */
interface ProjectorRulesModalProps {
  open: boolean;
  section: ClassSectionDoc | undefined;
  autoRotateRoles?: boolean;
  onSelectQuickSize: (size: number) => void;
  onSelectQuickCount: (count: number) => void;
  onToggleForceCount: (forced: boolean) => void;
  onToggleAutoRotateRoles?: (enabled: boolean) => void;
  onReshuffleAndClose: () => void;
  onClose: () => void;
}

export const ProjectorRulesModal: React.FC<ProjectorRulesModalProps> = ({
  open,
  section,
  autoRotateRoles = false,
  onSelectQuickSize,
  onSelectQuickCount,
  onToggleForceCount,
  onToggleAutoRotateRoles,
  onReshuffleAndClose,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const qSize = section?.quickSize ?? 4;
  const qCount = section?.quickCount ?? 0;
  const forceExact = Boolean(section?.forceExactCount);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick Group Rules"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-6"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h3 className="font-black text-xl text-white flex items-center gap-2">
              <Shuffle className="w-5 h-5 text-amber-400" />
              Quick Group Rules (Presentation View)
            </h3>
            <p className="text-xs text-amber-400 font-extrabold mt-1">
              Active Rule: {formatRuleSummary(section)}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-extrabold text-amber-300 block">Quick Student Group Size</span>
            <div className="grid grid-cols-5 gap-2">
              {[
                { v: 2, l: 'Pairs (2)' },
                { v: 3, l: 'Trios (3)' },
                { v: 4, l: 'Group of 4' },
                { v: 5, l: 'Group of 5' },
                { v: 6, l: 'Group of 6' },
              ].map((item) => (
                <button
                  key={item.v}
                  onClick={() => onSelectQuickSize(item.v)}
                  className={`py-2 text-xs rounded-xl border transition-all cursor-pointer ${
                    qSize === item.v
                      ? 'bg-amber-400 text-black font-black border-amber-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-white font-bold border-slate-700'
                  }`}
                >
                  {item.l}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-extrabold text-amber-300 block">Quick Total Group Count</span>
            <div className="grid grid-cols-6 gap-2">
              {[2, 3, 4, 5, 6, 8].map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => onSelectQuickCount(cnt)}
                  className={`py-2 text-xs rounded-xl border transition-all cursor-pointer ${
                    qCount === cnt
                      ? 'bg-amber-400 text-black font-black border-amber-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-white font-bold border-slate-700'
                  }`}
                >
                  {cnt} Groups
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={forceExact}
              onChange={(e) => onToggleForceCount(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 focus:ring-amber-400 cursor-pointer"
            />
            <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              Force Exact Group Count (Strictly cap tables to selected group count)
            </span>
          </label>

          {onToggleAutoRotateRoles && (
            <label className="flex items-center gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRotateRoles}
                onChange={(e) => onToggleAutoRotateRoles(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 focus:ring-amber-400 cursor-pointer"
              />
              <span className="text-xs font-extrabold text-slate-200">
                Assign Classroom Roles on Shuffle (Facilitator, Recorder, Timekeeper…)
              </span>
            </label>
          )}
        </div>

        <button
          onClick={onReshuffleAndClose}
          className="w-full py-3 bg-amber-400 hover:bg-amber-300 text-black font-black text-sm rounded-xl transition-all cursor-pointer"
        >
          🎲 Reshuffle & Group Now!
        </button>
      </div>
    </div>
  );
};

/* 3. Add Section Modal */
interface AddSectionModalProps {
  open: boolean;
  onCreate: (name: string) => Promise<void>;
  onClose: () => void;
}

export const AddSectionModal: React.FC<AddSectionModalProps> = ({ open, onCreate, onClose }) => {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onCreate(trimmed);
      setName('');
      onClose();
    } catch {
      // toast surfaced by parent
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Create New Class Section"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4"
      >
        <h3 className="font-black text-lg text-white">Create New Class Section</h3>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.SECTION_NAME_MAX}
          placeholder="e.g. Period 4 - Algebra II"
          autoFocus
          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-extrabold text-xs rounded-xl cursor-pointer"
          >
            Create Section
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-800 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

/* 3b. Manage Class Periods Modal (Reorder, Rename & Delete) */
interface EditClassNamesModalProps {
  open: boolean;
  sections: ClassSectionDoc[];
  activeSectionId: string;
  onSaveSections: (
    updates: Array<{ sectionId: string; name: string; order: number }>
  ) => Promise<void>;
  onDeleteSection: (sectionId: string) => Promise<void>;
  onClose: () => void;
}

export const EditClassNamesModal: React.FC<EditClassNamesModalProps> = ({
  open,
  sections,
  activeSectionId,
  onSaveSections,
  onDeleteSection,
  onClose,
}) => {
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [inputHoverId, setInputHoverId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setConfirmDeleteId(null);
      setDraggedId(null);
      setDragOverId(null);
      setInputHoverId(null);
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setOrderedIds(sections.map((s) => s.id));
      const initial: Record<string, string> = {};
      sections.forEach((sec) => {
        initial[sec.id] = sec.name;
      });
      setDraftNames(initial);
    } else {
      // Keep unsaved order and edited names for surviving sections if a period is deleted/added while open
      const liveIds = new Set(sections.map((s) => s.id));
      setOrderedIds((prev) => {
        const kept = prev.filter((id) => liveIds.has(id));
        const added = sections.map((s) => s.id).filter((id) => !kept.includes(id));
        return [...kept, ...added];
      });
      setDraftNames((prev) => {
        const next: Record<string, string> = {};
        sections.forEach((sec) => {
          next[sec.id] = sec.id in prev ? prev[sec.id] : sec.name;
        });
        return next;
      });
    }
  }, [open, sections]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const orderedSections = orderedIds
    .map((id) => sectionMap.get(id))
    .filter((s): s is ClassSectionDoc => Boolean(s));

  const moveRow = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= orderedSections.length ||
      toIdx >= orderedSections.length
    ) {
      return;
    }
    setOrderedIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleRowDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const fromIdx = orderedIds.indexOf(draggedId);
    const toIdx = orderedIds.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      moveRow(fromIdx, toIdx);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleConfirmDelete = async (sectionId: string) => {
    if (deletingId || orderedSections.length <= 1) return;
    setDeletingId(sectionId);
    try {
      await onDeleteSection(sectionId);
      setConfirmDeleteId(null);
    } catch {
      // toast surfaced by parent
    } finally {
      setDeletingId(null);
    }
  };

  const updatesToSave = orderedSections
    .map((sec, idx) => ({
      sectionId: sec.id,
      name: (draftNames[sec.id] ?? sec.name).trim().slice(0, LIMITS.SECTION_NAME_MAX),
      order: idx,
      originalName: sec.name.trim(),
      originalIndex: sections.findIndex((s) => s.id === sec.id),
      originalOrder: sec.order,
    }))
    .filter(
      (item) =>
        item.name !== item.originalName ||
        item.order !== item.originalIndex ||
        item.order !== item.originalOrder
    );

  const hasOrderChanged = orderedSections.some((sec, idx) => sections[idx]?.id !== sec.id);
  const renamedCount = orderedSections.filter(
    (sec) => (draftNames[sec.id] ?? sec.name).trim().slice(0, LIMITS.SECTION_NAME_MAX) !== sec.name.trim()
  ).length;
  const hasAnyChanges = hasOrderChanged || renamedCount > 0;
  const hasBlankName = orderedSections.some(
    (sec) => !(draftNames[sec.id] ?? sec.name).trim()
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || hasBlankName) return;
    if (!hasAnyChanges || updatesToSave.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSaveSections(
        orderedSections.map((sec, idx) => ({
          sectionId: sec.id,
          name: (draftNames[sec.id] ?? sec.name).trim().slice(0, LIMITS.SECTION_NAME_MAX),
          order: idx,
        }))
      );
      onClose();
    } catch {
      // toast surfaced by parent
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage Class Periods"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="font-black text-lg text-white flex items-center gap-2">
              <Pencil className="w-4 h-4 text-amber-400" />
              Manage Class Periods
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Reorder periods with arrows or drag, edit names inline, or delete unused periods.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5 max-h-[58vh] overflow-y-auto pr-1">
          {orderedSections.map((sec, idx) => {
            const isCurrent = sec.id === activeSectionId;
            const currentValue = draftNames[sec.id] ?? sec.name;
            const isEmpty = !currentValue.trim();
            const isConfirmingDelete = confirmDeleteId === sec.id;
            const isDeletingThis = deletingId === sec.id;
            const isDragTarget = dragOverId === sec.id && draggedId !== sec.id;

            return (
              <div
                key={sec.id}
                draggable={!isConfirmingDelete && !saving && !deletingId && inputHoverId !== sec.id}
                onDragStart={() => setDraggedId(sec.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverId !== sec.id) setDragOverId(sec.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleRowDrop(sec.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`p-3 rounded-2xl border transition-colors ${
                  isDragTarget
                    ? 'bg-amber-400/10 border-amber-400'
                    : isCurrent
                    ? 'bg-slate-950 border-amber-400/50'
                    : 'bg-slate-950/70 border-slate-800'
                } ${draggedId === sec.id ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="text-slate-500 hover:text-amber-300 cursor-grab active:cursor-grabbing shrink-0"
                      title="Drag to reorder"
                      aria-hidden="true"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <span className="inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded-md bg-slate-800 text-[11px] font-black font-mono-tabular text-amber-300">
                      #{idx + 1}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">
                        Current Period
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveRow(idx, idx - 1)}
                      disabled={idx === 0 || saving || Boolean(deletingId)}
                      className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                      title="Move period up"
                      aria-label={`Move ${sec.name} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveRow(idx, idx + 1)}
                      disabled={idx >= orderedSections.length - 1 || saving || Boolean(deletingId)}
                      className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-200 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                      title="Move period down"
                      aria-label={`Move ${sec.name} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(sec.id)}
                        disabled={orderedSections.length <= 1 || saving || Boolean(deletingId)}
                        className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-rose-950 disabled:opacity-30 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors ml-1"
                        title={
                          orderedSections.length <= 1
                            ? 'At least one class period is required'
                            : `Delete ${sec.name}`
                        }
                        aria-label={`Delete ${sec.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1 ml-1">
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(sec.id)}
                          disabled={isDeletingThis}
                          className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-[11px] cursor-pointer"
                        >
                          {isDeletingThis ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isDeletingThis}
                          className="h-8 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] cursor-pointer"
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <input
                  id={`edit-class-name-${sec.id}`}
                  type="text"
                  value={currentValue}
                  onMouseEnter={() => setInputHoverId(sec.id)}
                  onMouseLeave={() => setInputHoverId((curr) => (curr === sec.id ? null : curr))}
                  onChange={(e) =>
                    setDraftNames((prev) => ({
                      ...prev,
                      [sec.id]: e.target.value,
                    }))
                  }
                  maxLength={LIMITS.SECTION_NAME_MAX}
                  autoFocus={isCurrent || (orderedSections.length === 1 && idx === 0)}
                  placeholder="Enter class name..."
                  className={`w-full bg-slate-900 border rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    isEmpty ? 'border-rose-500' : 'border-slate-700'
                  }`}
                />
              </div>
            );
          })}
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={saving || Boolean(deletingId) || hasBlankName || !hasAnyChanges}
            className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-extrabold text-xs rounded-xl cursor-pointer transition-colors"
          >
            {saving
              ? 'Saving...'
              : hasOrderChanged && renamedCount > 0
              ? 'Save Order & Names'
              : hasOrderChanged
              ? 'Save Period Order'
              : renamedCount > 0
              ? `Save ${renamedCount} Name${renamedCount === 1 ? '' : 's'}`
              : 'Save Changes'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
          >
            {hasAnyChanges ? 'Cancel' : 'Done'}
          </button>
        </div>
      </form>
    </div>
  );
};

/* 4. Quick Move Modal */
interface QuickMoveModalProps {
  target: { studentId: string; currentGroupId: string } | null;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  onExecuteMove: (toGroupId: string) => void;
  onClose: () => void;
}

export const QuickMoveModal: React.FC<QuickMoveModalProps> = ({
  target,
  section,
  students,
  onExecuteMove,
  onClose,
}) => {
  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, onClose]);

  if (!target || !section) return null;
  const student = students.find((s) => s.id === target.studentId);
  if (!student) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Move Student to Group"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4"
      >
        <h3 className="font-black text-lg text-white flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-amber-400" />
          Move Student to Group
        </h3>
        <p className="text-sm font-bold text-amber-300">Student: {student.name}</p>
        <div className="grid grid-cols-2 gap-2">
          {section.groups
            .filter((g) => g.id !== target.currentGroupId)
            .map((g, idx) => {
              const colorDef = COLOR_DEFINITIONS[g.colorIndex % COLOR_DEFINITIONS.length] || COLOR_DEFINITIONS[idx % COLOR_DEFINITIONS.length];
              return (
                <button
                  key={g.id}
                  onClick={() => onExecuteMove(g.id)}
                  className="p-3 bg-slate-950 border border-slate-800 hover:border-amber-400 rounded-xl text-xs font-extrabold text-white text-left flex items-center justify-between cursor-pointer"
                >
                  <span>{g.name}</span>
                  <span className={`w-2.5 h-2.5 rounded-full ${colorDef.color}`} />
                </button>
              );
            })}
        </div>
        <button
          onClick={onClose}
          className="w-full py-2 bg-slate-800 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

/* 5. Reset Quarter Passes Modal */
interface ResetPassesModalProps {
  open: boolean;
  sectionName: string;
  maxPasses?: number;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export const ResetPassesModal: React.FC<ResetPassesModalProps> = ({
  open,
  sectionName,
  maxPasses = 4,
  onConfirm,
  onClose,
}) => {
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleConfirm = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      // toast surfaced by parent
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Reset Passes for Quarter"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-rose-500/40 rounded-3xl max-w-md w-full p-6 space-y-4 text-center"
      >
        <div className="w-12 h-12 bg-rose-500/20 text-rose-400 rounded-2xl mx-auto flex items-center justify-center text-2xl font-black">
          🚨
        </div>
        <h3 className="font-black text-xl text-white">Reset Passes for Quarter?</h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          This will reset all bathroom pass balances back to{' '}
          <strong className="text-amber-300">{maxPasses} / {maxPasses}</strong> for{' '}
          <span className="font-extrabold text-white">{sectionName}</span>. This action cannot be undone.
        </p>
        <div className="flex gap-2 pt-2">
          <button
            onClick={handleConfirm}
            disabled={resetting}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl cursor-pointer"
          >
            Confirm Quarter Reset
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-800 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
