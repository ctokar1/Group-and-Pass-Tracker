import React from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Maximize2,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import type { ChecklistItem, ClassSectionDoc } from '../types/classroom';

interface ChecklistDisplayProps {
  mode: 'fullscreen' | 'sidebar';
  section: ClassSectionDoc | undefined;
  textScale?: number;
  embedded?: boolean;
  onChangeTextScale?: (next: number) => void;
  onToggleItem?: (itemId: string) => void;
  onResetChecks?: () => void;
  onExpandFullScreen?: () => void;
  onClose?: () => void;
  showInlineExit?: boolean;
}

export const ChecklistDisplay: React.FC<ChecklistDisplayProps> = ({
  mode,
  section,
  textScale = 2,
  embedded = false,
  onChangeTextScale,
  onToggleItem,
  onResetChecks,
  onExpandFullScreen,
  onClose,
  showInlineExit = false,
}) => {
  const title = section?.checklistTitle?.trim() || "Today's Checklist";
  const items: ChecklistItem[] = section?.checklistItems || [];
  const completedCount = items.filter((item) => item.done).length;
  const totalCount = items.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  if (mode === 'sidebar') {
    return (
      <aside
        aria-label="Daily Student Checklist"
        className="w-full lg:w-80 xl:w-96 shrink-0 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col min-h-0 max-h-[42vh] lg:max-h-none"
      >
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="font-extrabold text-base sm:text-lg text-white truncate">
                {title}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 mt-0.5">
              <span className="text-amber-300 truncate">{section?.name || 'Period'}</span>
              {totalCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-emerald-400">
                    {completedCount}/{totalCount} done
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onExpandFullScreen && (
              <button
                type="button"
                onClick={onExpandFullScreen}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center justify-center cursor-pointer transition-colors"
                title="Show full-screen Checklist"
                aria-label="Show full-screen Checklist"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                title="Hide Checklist Panel"
                aria-label="Hide Checklist Panel"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {totalCount > 0 && (
          <div className="px-4 pt-3 pb-1 shrink-0">
            <div className="h-2 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-3 py-8 text-slate-400">
              <ClipboardList className="w-8 h-8 text-slate-600 mb-2" />
              <p className="text-sm font-bold text-slate-300">No checklist items yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Add tasks in the Daily Checklist tab on your laptop.
              </p>
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleItem?.(item.id)}
                disabled={!onToggleItem}
                className={`w-full text-left rounded-2xl border p-3.5 flex items-start gap-3 transition-colors ${
                  onToggleItem ? 'cursor-pointer' : 'cursor-default'
                } ${
                  item.done
                    ? 'bg-emerald-950/30 border-emerald-500/60'
                    : 'bg-slate-950 border-slate-800 hover:border-amber-400/70'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 font-mono-tabular text-xs font-black transition-colors ${
                    item.done
                      ? 'bg-emerald-500 border-emerald-400 text-black'
                      : 'bg-slate-900 border-amber-400/70 text-amber-300'
                  }`}
                >
                  {item.done ? <Check className="w-4 h-4 stroke-[3]" /> : idx + 1}
                </span>
                <span
                  className={`text-base sm:text-lg xl:text-xl font-bold leading-snug break-words min-w-0 flex-1 ${
                    item.done ? 'line-through text-slate-400' : 'text-white'
                  }`}
                >
                  {item.text}
                </span>
              </button>
            ))
          )}
        </div>
      </aside>
    );
  }

  // Full-screen classroom presentation mode — giant high-contrast typography for back-of-room visibility
  const densityLevel = totalCount <= 4 ? 0 : totalCount <= 7 ? 1 : 2;
  const effectiveSizeTier = Math.max(0, Math.min(5, textScale - densityLevel));
  const itemTextSizeClass =
    effectiveSizeTier >= 4
      ? 'text-3xl sm:text-4xl lg:text-5xl leading-tight'
      : effectiveSizeTier === 3
      ? 'text-2xl sm:text-3xl lg:text-4xl leading-snug'
      : effectiveSizeTier === 2
      ? 'text-xl sm:text-2xl lg:text-3xl leading-snug'
      : 'text-lg sm:text-xl lg:text-2xl leading-snug';

  const rowPaddingClass =
    totalCount <= 4
      ? 'px-6 py-5 sm:px-8 sm:py-6'
      : totalCount <= 7
      ? 'px-5 py-4 sm:px-7 sm:py-5'
      : 'px-4 py-3 sm:px-6 sm:py-4';

  const scaleLabelMap: Record<number, string> = {
    1: 'Compact',
    2: 'Fit',
    3: 'Large',
    4: 'XL',
    5: 'Max',
  };

  return (
    <div className="w-full h-full flex-1 min-h-0 bg-slate-950 text-slate-100 flex flex-col overflow-hidden">
      {/* Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-5 sm:px-8 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <ClipboardList className="w-6 h-6 sm:w-7 sm:h-7 text-amber-400 shrink-0" />
            <h2 className="font-extrabold text-xl sm:text-3xl lg:text-4xl text-white tracking-tight truncate">
              {title}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm sm:text-base font-bold text-slate-300 mt-0.5">
            {!embedded && (
              <span className="text-amber-300 truncate">{section?.name || 'Class Period'}</span>
            )}
            {totalCount > 0 && (
              <>
                {!embedded && (
                  <span className="text-slate-600" aria-hidden="true">·</span>
                )}
                <span className="font-mono-tabular text-emerald-400">
                  {completedCount} of {totalCount} Completed
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onChangeTextScale && (
            <div
              className="flex items-center bg-slate-950 border border-slate-800 rounded-xl overflow-hidden"
              title="Adjust checklist text size for back-of-room visibility"
            >
              <button
                type="button"
                onClick={() => onChangeTextScale(Math.max(1, textScale - 1))}
                disabled={textScale <= 1}
                className="min-h-[40px] px-3 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 font-black text-xs cursor-pointer"
                aria-label="Decrease checklist text size"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => onChangeTextScale(2)}
                className="min-h-[40px] px-3 border-x border-slate-800 text-amber-300 hover:bg-slate-800 text-xs font-black font-mono-tabular flex items-center gap-1 cursor-pointer"
                title="Reset text size"
              >
                <Type className="w-3.5 h-3.5" />
                {scaleLabelMap[textScale] || 'Fit'}
              </button>
              <button
                type="button"
                onClick={() => onChangeTextScale(Math.min(5, textScale + 1))}
                disabled={textScale >= 5}
                className="min-h-[40px] px-3 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 font-black text-xs cursor-pointer"
                aria-label="Increase checklist text size"
              >
                A+
              </button>
            </div>
          )}

          {onResetChecks && completedCount > 0 && (
            <button
              type="button"
              onClick={onResetChecks}
              className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4 text-amber-300 shrink-0" />
              Uncheck All
            </button>
          )}

          {showInlineExit && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 bg-slate-800 hover:bg-rose-950 hover:text-rose-200 text-slate-100 font-bold text-sm rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
              Exit
            </button>
          )}
        </div>
      </header>

      {/* Progress Strip */}
      {totalCount > 0 && (
        <div className="px-5 sm:px-8 pt-4 shrink-0">
          <div className="max-w-5xl mx-auto h-3 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Checklist Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-5 sm:py-7">
        <div className="max-w-5xl mx-auto h-full flex flex-col">
          {items.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-6 bg-slate-900 border border-slate-800 rounded-3xl">
              <ClipboardList className="w-16 h-16 text-amber-400/70 mb-4" />
              <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                No Checklist Tasks for {section?.name || 'This Period'}
              </h3>
              <p className="text-base sm:text-lg text-slate-300 mt-2 max-w-xl">
                Open the Daily Checklist tab on your laptop to type today&apos;s goals and they will appear here right away.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5 sm:space-y-4 my-auto">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleItem?.(item.id)}
                  disabled={!onToggleItem}
                  className={`w-full text-left rounded-2xl border-2 ${rowPaddingClass} flex items-center gap-4 sm:gap-6 transition-all ${
                    onToggleItem ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    item.done
                      ? 'bg-emerald-950/30 border-emerald-500/70'
                      : 'bg-slate-900 border-amber-400/60 hover:border-amber-300'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 flex items-center justify-center shrink-0 font-mono-tabular font-black text-xl sm:text-2xl transition-colors ${
                      item.done
                        ? 'bg-emerald-500 border-emerald-300 text-black'
                        : 'bg-amber-400 border-yellow-200 text-black'
                    }`}
                  >
                    {item.done ? (
                      <CheckCircle2 className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.5]" />
                    ) : (
                      idx + 1
                    )}
                  </span>

                  <span
                    className={`font-extrabold tracking-tight break-words min-w-0 flex-1 ${itemTextSizeClass} ${
                      item.done ? 'line-through text-slate-400' : 'text-white'
                    }`}
                  >
                    {item.text}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
