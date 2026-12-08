import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  LayoutGrid,
  Lock,
  Map as MapIcon,
  Minus,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Unlock,
  X,
} from 'lucide-react';
import {
  COLOR_DEFINITIONS,
  type ClassSectionDoc,
  type FloorPlanLayout,
  type GroupEntry,
  type StudentDoc,
} from '../types/classroom';
import { formatRuleSummary } from '../lib/grouping';
import { FloorPlanCanvas } from './FloorPlanCanvas';

interface ColorGroupsTabProps {
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  autoRotateRoles: boolean;
  onToggleAutoRotateRoles: (enabled: boolean) => void;
  onGenerateGroups: () => void;
  onRotateRoles: () => void;
  onClearRoles: () => void;
  onRemoveStudentRole: (groupId: string, studentId: string) => void;
  onToggleLockStudent: (groupId: string, studentId: string) => void;
  onAdjustGroupPoints: (groupId: string, delta: number) => void;
  onResetAllGroupPoints: () => void;
  onSaveFloorPlan: (layout: FloorPlanLayout) => Promise<void> | void;
  onApplyFloorPlanToAll: (layout: FloorPlanLayout) => Promise<void> | void;
  onMoveStudent: (studentId: string, fromGroupId: string, toGroupId: string) => void;
  onRemoveStudentFromGroup: (groupId: string, studentId: string) => void;
  onOpenQuickMove: (studentId: string, groupId: string) => void;
  onCopyText: () => void;
  onExportCSV: () => void;
  onPrint: () => void;
  onOpenGroupRules?: () => void;
}

export const ColorGroupsTab: React.FC<ColorGroupsTabProps> = ({
  section,
  students,
  autoRotateRoles,
  onToggleAutoRotateRoles,
  onGenerateGroups,
  onRotateRoles,
  onClearRoles,
  onRemoveStudentRole,
  onToggleLockStudent,
  onAdjustGroupPoints,
  onResetAllGroupPoints,
  onSaveFloorPlan,
  onApplyFloorPlanToAll,
  onMoveStudent,
  onRemoveStudentFromGroup,
  onOpenQuickMove,
  onCopyText,
  onExportCSV,
  onPrint,
  onOpenGroupRules,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'floorplan'>('grid');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [moreOpen]);

  const presentCount = students.filter((s) => s.present).length;
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const groups: GroupEntry[] = section?.groups || [];
  const hasPoints = groups.some((g) => (g.points ?? 0) !== 0);
  const hasRoles = groups.some((g) => g.roles && Object.keys(g.roles).length > 0);

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    studentId: string,
    fromGroupId: string
  ) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ studentId, fromGroupId }));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, toGroupId: string) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { studentId?: string; fromGroupId?: string };
      if (parsed.studentId && parsed.fromGroupId && parsed.fromGroupId !== toGroupId) {
        onMoveStudent(parsed.studentId, parsed.fromGroupId, toGroupId);
      }
    } catch {
      // ignore invalid drag payload
    }
  };

  return (
    <section className="space-y-6">
      {/* Calm Workspace Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-slate-800/70">
        {/* Left: View Mode + Clean Unboxed Metadata */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>Groups Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('floorplan')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                viewMode === 'floorplan'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span>Floor Plan</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
            <span className="font-semibold text-slate-200 tabular-nums">
              {presentCount} present
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatRuleSummary(section)}</span>
            {onOpenGroupRules && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenGroupRules}
                  className="text-amber-300 hover:text-amber-200 font-semibold hover:underline cursor-pointer"
                >
                  Change rules
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right: Single Dominant CTA + Secondary Tools */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onGenerateGroups}
            className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-sm sm:text-base rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>Shuffle Groups</span>
          </button>

          <button
            type="button"
            onClick={onRotateRoles}
            disabled={groups.length === 0}
            className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 font-bold text-sm rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
            title="Assign or rotate classroom roles without changing seats"
          >
            <RefreshCw className="w-4 h-4 text-amber-300" />
            <span>{hasRoles ? 'Rotate Roles' : 'Assign Roles'}</span>
          </button>

          <div ref={moreRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              className="min-h-[44px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Options</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  moreOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {moreOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-700 rounded-2xl p-2 shadow-2xl z-30 space-y-1"
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={autoRotateRoles}
                  onClick={() => onToggleAutoRotateRoles(!autoRotateRoles)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Assign roles on shuffle</span>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center ${
                      autoRotateRoles
                        ? 'bg-amber-400 text-black'
                        : 'bg-slate-800 border border-slate-600 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                </button>

                {onOpenGroupRules && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenGroupRules();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                    <span>Group Rules &amp; Pairing</span>
                  </button>
                )}

                {hasRoles && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onClearRoles();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-rose-300 flex items-center gap-3 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>Remove All Roles</span>
                  </button>
                )}

                {hasPoints && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onResetAllGroupPoints();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-200 flex items-center gap-3 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-slate-400" />
                    <span>Reset Table Points</span>
                  </button>
                )}

                <div className="my-1 border-t border-slate-800" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onCopyText();
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>Copy Groups Text</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onExportCSV();
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-slate-400" />
                  <span>Export CSV</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onPrint();
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-400" />
                  <span>Print Layout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floor Plan Mode OR Grid View */}
      {viewMode === 'floorplan' ? (
        <FloorPlanCanvas
          section={section}
          students={students}
          onSaveFloorPlan={onSaveFloorPlan}
          onApplyFloorPlanToAll={onApplyFloorPlanToAll}
          onMoveStudent={onMoveStudent}
          onRemoveStudentFromGroup={onRemoveStudentFromGroup}
          onOpenQuickMove={onOpenQuickMove}
          onToggleLockStudent={onToggleLockStudent}
          onRemoveStudentRole={onRemoveStudentRole}
          onAdjustGroupPoints={onAdjustGroupPoints}
        />
      ) : (
        <div className="print-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {groups.length === 0 ? (
            <div className="col-span-full py-16 text-center bg-slate-900 rounded-2xl p-8 space-y-4">
              <h3 className="font-extrabold text-white text-xl">
                No Color Groups Generated Yet
              </h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                Click Shuffle Groups to assign present students into balanced color tables.
              </p>
              <button
                type="button"
                onClick={onGenerateGroups}
                className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-sm rounded-xl inline-flex items-center gap-2 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle Groups Now</span>
              </button>
            </div>
          ) : (
            groups.map((grp, idx) => {
              const colorDef =
                COLOR_DEFINITIONS[grp.colorIndex % COLOR_DEFINITIONS.length] ||
                COLOR_DEFINITIONS[idx % COLOR_DEFINITIONS.length];
              const lockedSet = new Set(grp.lockedStudentIds || []);
              const points = grp.points ?? 0;
              const memberStudents = grp.studentIds
                .map((sid) => studentMap.get(sid))
                .filter((st): st is StudentDoc => Boolean(st));

              return (
                <div
                  key={grp.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, grp.id)}
                  className={`print-card border-2 ${colorDef.border} ${colorDef.bg} rounded-2xl p-5 flex flex-col justify-between space-y-4`}
                >
                  {/* Table Header */}
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-3.5 h-3.5 rounded-full ${colorDef.color} shrink-0`} />
                      <h3 className="font-extrabold text-base sm:text-lg text-white truncate">
                        {grp.name || colorDef.name}
                      </h3>
                      <span
                        className={`text-xs font-bold tabular-nums ${colorDef.text} shrink-0`}
                      >
                        ({memberStudents.length})
                      </span>
                    </div>

                    {/* Points Stepper */}
                    <div className="no-print flex items-center bg-slate-950/80 rounded-xl p-0.5 gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAdjustGroupPoints(grp.id, -1)}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 flex items-center justify-center cursor-pointer transition-colors"
                        title="Subtract 1 point"
                        aria-label={`Subtract 1 point from ${grp.name}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`min-w-[26px] text-center text-sm font-extrabold font-mono-tabular ${
                          points > 0
                            ? 'text-emerald-400'
                            : points < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                        }`}
                        title="Table points"
                      >
                        {points > 0 ? `+${points}` : points}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustGroupPoints(grp.id, 1)}
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-slate-800/80 flex items-center justify-center cursor-pointer transition-colors"
                        title="Award 1 point"
                        aria-label={`Award 1 point to ${grp.name}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Student Chips (No heavy border walls) */}
                  <div className="space-y-2.5 min-h-[110px] flex-1 flex flex-col justify-start">
                    {memberStudents.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center border border-dashed border-slate-700 rounded-xl p-4 text-center">
                        <span className="text-sm font-medium text-slate-400">
                          Drag students here
                        </span>
                      </div>
                    ) : (
                      memberStudents.map((st) => {
                        const isLocked = lockedSet.has(st.id);
                        const role = grp.roles?.[st.id];
                        return (
                          <div
                            key={st.id}
                            draggable
                            onDragStart={(e) => handleDragStart(e, st.id, grp.id)}
                            className={`bg-slate-950/75 hover:bg-slate-950 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-colors group ${
                              isLocked ? 'ring-1 ring-amber-400/70' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                {isLocked && (
                                  <Lock
                                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                    aria-label="Locked to table"
                                  />
                                )}
                                <span className="font-bold text-sm sm:text-base text-white truncate">
                                  {st.name}
                                </span>
                              </div>
                              {role && (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 mt-0.5 max-w-full">
                                  <span className="truncate">{role}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveStudentRole(grp.id, st.id);
                                    }}
                                    className="no-print text-slate-500 hover:text-rose-400 cursor-pointer shrink-0 p-0.5"
                                    title={`Remove ${role} role`}
                                    aria-label={`Remove ${role} role from ${st.name}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              )}
                            </div>

                            <div className="no-print flex items-center gap-1 opacity-75 group-hover:opacity-100 shrink-0">
                              <button
                                type="button"
                                onClick={() => onToggleLockStudent(grp.id, st.id)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                                  isLocked
                                    ? 'bg-amber-400/20 text-amber-300'
                                    : 'hover:bg-slate-800 text-slate-400 hover:text-amber-300'
                                }`}
                                title={
                                  isLocked
                                    ? 'Unlock seat (will shuffle normally)'
                                    : 'Lock student to this table during reshuffles'
                                }
                                aria-label={
                                  isLocked
                                    ? `Unlock ${st.name} seat`
                                    : `Lock ${st.name} to ${grp.name}`
                                }
                              >
                                {isLocked ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenQuickMove(st.id, grp.id)}
                                className="w-8 h-8 hover:bg-slate-800 rounded-lg text-amber-300 flex items-center justify-center cursor-pointer transition-colors"
                                title="Move to another group"
                                aria-label={`Move ${st.name}`}
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveStudentFromGroup(grp.id, st.id)}
                                className="w-8 h-8 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
                                title="Remove student from group"
                                aria-label={`Remove ${st.name} from group`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
