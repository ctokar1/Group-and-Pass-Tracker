import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardList,
  Copy,
  ListPlus,
  Maximize2,
  Monitor,
  PanelRight,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type { ChecklistItem, ClassSectionDoc } from '../types/classroom';

interface ChecklistTabProps {
  section: ClassSectionDoc | undefined;
  sectionsCount: number;
  showChecklistSidebar: boolean;
  onSaveChecklist: (
    sectionId: string,
    patch: { checklistTitle?: string; checklistItems?: ChecklistItem[] }
  ) => Promise<void>;
  onCopyChecklistToAll: (title: string, items: ChecklistItem[]) => Promise<void>;
  onPresentOnSmartboard: () => void;
  onOpenLocalPresentation: () => void;
  onToggleChecklistSidebar: () => void;
}

export const ChecklistTab: React.FC<ChecklistTabProps> = ({
  section,
  sectionsCount,
  showChecklistSidebar,
  onSaveChecklist,
  onCopyChecklistToAll,
  onPresentOnSmartboard,
  onOpenLocalPresentation,
  onToggleChecklistSidebar,
}) => {
  const [titleDraft, setTitleDraft] = useState(
    () => section?.checklistTitle?.trim() || "Today's Checklist"
  );
  const [itemsDraft, setItemsDraft] = useState<ChecklistItem[]>(
    () => section?.checklistItems || []
  );
  const [newItemText, setNewItemText] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);
  const activeSectionIdRef = useRef<string | undefined>(section?.id);
  activeSectionIdRef.current = section?.id;

  const savedTitle = section?.checklistTitle?.trim() || "Today's Checklist";
  const savedItems = section?.checklistItems || [];
  const savedItemsJson = JSON.stringify(savedItems);

  const lastSyncedSectionIdRef = useRef<string | undefined>(section?.id);
  const prevSavedTitleRef = useRef<string>(savedTitle);
  const prevSavedItemsJsonRef = useRef<string>(savedItemsJson);

  // Sync drafts on section switch or clean remote updates without clobbering active edits
  useEffect(() => {
    if (lastSyncedSectionIdRef.current !== section?.id) {
      lastSyncedSectionIdRef.current = section?.id;
      prevSavedTitleRef.current = savedTitle;
      prevSavedItemsJsonRef.current = savedItemsJson;
      setTitleDraft(savedTitle);
      setItemsDraft(savedItems);
      return;
    }

    if (savedTitle !== prevSavedTitleRef.current) {
      setTitleDraft((curr) =>
        curr.trim() === prevSavedTitleRef.current ? savedTitle : curr
      );
      prevSavedTitleRef.current = savedTitle;
    }

    if (savedItemsJson !== prevSavedItemsJsonRef.current) {
      if (!saving) {
        setItemsDraft((curr) =>
          JSON.stringify(curr) === prevSavedItemsJsonRef.current ? savedItems : curr
        );
      }
      prevSavedItemsJsonRef.current = savedItemsJson;
    }
  }, [section?.id, savedTitle, savedItems, savedItemsJson, saving]);

  const hasUnsavedChanges =
    titleDraft.trim() !== savedTitle ||
    JSON.stringify(itemsDraft) !== savedItemsJson;

  const persist = async (
    nextTitle: string,
    nextItems: ChecklistItem[],
    targetSectionId: string | undefined = section?.id,
    fields: 'both' | 'title' | 'items' = 'both'
  ): Promise<boolean> => {
    if (!targetSectionId || targetSectionId !== activeSectionIdRef.current) return false;
    const patch: { checklistTitle?: string; checklistItems?: ChecklistItem[] } = {};
    if (fields === 'both' || fields === 'title') {
      patch.checklistTitle = nextTitle.trim() || "Today's Checklist";
    }
    if (fields === 'both' || fields === 'items') {
      patch.checklistItems = nextItems;
    }
    setSaving(true);
    try {
      await onSaveChecklist(targetSectionId, patch);
      return true;
    } catch {
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddSingleItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!section || saving) return;
    const rawLines = newItemText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) return;

    const available = Math.max(0, 20 - itemsDraft.length);
    if (available === 0) return;

    const prevItems = itemsDraft;
    const additions: ChecklistItem[] = rawLines.slice(0, available).map((text, idx) => ({
      id: `chk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      text: text.slice(0, 200),
      done: false,
    }));
    const nextItems = [...prevItems, ...additions];
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, section.id, 'items');
    if (ok) {
      setNewItemText('');
    } else if (activeSectionIdRef.current === section.id) {
      setItemsDraft(prevItems);
    }
  };

  const handleBulkAdd = async () => {
    if (!section || saving) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const available = Math.max(0, 20 - itemsDraft.length);
    if (available === 0) return;
    const prevItems = itemsDraft;
    const additions: ChecklistItem[] = lines.slice(0, available).map((text, idx) => ({
      id: `chk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      text: text.slice(0, 200),
      done: false,
    }));
    const nextItems = [...prevItems, ...additions];
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, section.id, 'items');
    if (ok) {
      setBulkText('');
      setBulkOpen(false);
    } else if (activeSectionIdRef.current === section.id) {
      setItemsDraft(prevItems);
    }
  };

  const handleToggleItemDone = async (id: string) => {
    const prevItems = itemsDraft;
    const targetId = section?.id;
    const nextItems = prevItems.map((item) =>
      item.id === id ? { ...item, done: !item.done } : item
    );
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, targetId, 'items');
    if (!ok && activeSectionIdRef.current === targetId) {
      setItemsDraft(prevItems);
    }
  };

  const handleItemTextChange = (id: string, value: string) => {
    setItemsDraft((prev) =>
      prev.map((item) => (item.id === id ? { ...item, text: value.slice(0, 200) } : item))
    );
  };

  const handleItemBlur = async (blurredSectionId: string | undefined) => {
    if (!blurredSectionId || blurredSectionId !== activeSectionIdRef.current) return;
    const prevItems = itemsDraft;
    const cleaned = prevItems
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0);
    setItemsDraft(cleaned);
    if (JSON.stringify(cleaned) !== savedItemsJson) {
      const ok = await persist(titleDraft, cleaned, blurredSectionId, 'items');
      if (!ok && activeSectionIdRef.current === blurredSectionId) {
        setItemsDraft(prevItems);
      }
    }
  };

  const handleMoveItem = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= itemsDraft.length) return;
    const prevItems = itemsDraft;
    const targetId = section?.id;
    const nextItems = [...prevItems];
    const [moved] = nextItems.splice(idx, 1);
    nextItems.splice(target, 0, moved);
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, targetId, 'items');
    if (!ok && activeSectionIdRef.current === targetId) {
      setItemsDraft(prevItems);
    }
  };

  const handleDeleteItem = async (id: string) => {
    const prevItems = itemsDraft;
    const targetId = section?.id;
    const nextItems = prevItems.filter((item) => item.id !== id);
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, targetId, 'items');
    if (!ok && activeSectionIdRef.current === targetId) {
      setItemsDraft(prevItems);
    }
  };

  const handleUncheckAll = async () => {
    const prevItems = itemsDraft;
    const targetId = section?.id;
    const nextItems = prevItems.map((item) => ({ ...item, done: false }));
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, targetId, 'items');
    if (!ok && activeSectionIdRef.current === targetId) {
      setItemsDraft(prevItems);
    }
  };

  const handleClearCompleted = async () => {
    const prevItems = itemsDraft;
    const targetId = section?.id;
    const nextItems = prevItems.filter((item) => !item.done);
    setItemsDraft(nextItems);
    const ok = await persist(titleDraft, nextItems, targetId, 'items');
    if (!ok && activeSectionIdRef.current === targetId) {
      setItemsDraft(prevItems);
    }
  };

  const handleCopyToAll = async () => {
    if (saving || itemsDraft.length === 0) return;
    setSaving(true);
    try {
      await onCopyChecklistToAll(titleDraft.trim() || "Today's Checklist", itemsDraft);
    } catch {
      // toast surfaced by parent
    } finally {
      setSaving(false);
    }
  };

  const completedCount = itemsDraft.filter((item) => item.done).length;

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-amber-400 shrink-0" />
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
              Daily Checklist · {section?.name || 'Class Period'}
            </h2>
          </div>
          <p className="text-sm text-slate-300 mt-1">
            Type tasks for this period, save per class, and present big on the Smartboard or alongside Groups &amp; Bathroom Passes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onPresentOnSmartboard}
            className="min-h-[44px] px-5 py-2 bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Monitor className="w-4 h-4 shrink-0" />
            Present on Smartboard
          </button>

          <button
            type="button"
            onClick={onToggleChecklistSidebar}
            aria-pressed={showChecklistSidebar}
            className={`min-h-[44px] px-4 py-2 font-bold text-sm rounded-xl border flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              showChecklistSidebar
                ? 'bg-emerald-500 text-black border-emerald-400'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
            }`}
            title="Toggle side-by-side checklist panel on Groups & Bathroom Passes Smartboard views"
          >
            <PanelRight className="w-4 h-4 shrink-0" />
            {showChecklistSidebar ? 'Showing Beside Groups & Passes' : 'Show Beside Groups & Passes'}
          </button>

          <button
            type="button"
            onClick={onOpenLocalPresentation}
            className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-sm rounded-xl flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            title="Preview full-screen checklist on this screen"
          >
            <Maximize2 className="w-4 h-4 shrink-0" />
            Full Screen Here
          </button>
        </div>
      </section>

      {/* Main Editor Card */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Heading & Period Save Row */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex-1 min-w-[240px] max-w-md">
            <label
              htmlFor="checklistTitleInput"
              className="block text-xs font-bold text-slate-400 mb-1.5"
            >
              Board Title for {section?.name || 'This Period'}
            </label>
            <input
              id="checklistTitleInput"
              type="text"
              value={titleDraft}
              maxLength={100}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                const targetId = section?.id;
                if (titleDraft.trim() !== savedTitle) {
                  void persist(titleDraft, itemsDraft, targetId, 'title');
                }
              }}
              placeholder="Today's Checklist"
              className="w-full min-h-[44px] bg-slate-950 border border-slate-800 focus:border-amber-400 rounded-xl px-4 py-2 text-base font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || !section}
              onClick={() => void persist(titleDraft, itemsDraft)}
              className={`min-h-[42px] px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors ${
                hasUnsavedChanges
                  ? 'bg-amber-400 hover:bg-amber-300 text-black'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              {saving ? 'Saving...' : hasUnsavedChanges ? 'Save Checklist' : 'Saved for Period'}
            </button>

            {sectionsCount > 1 && (
              <button
                type="button"
                disabled={saving || itemsDraft.length === 0}
                onClick={() => void handleCopyToAll()}
                className="min-h-[42px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 border border-slate-700 rounded-xl font-bold text-sm flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                title="Copy this checklist to every class period"
              >
                <Copy className="w-4 h-4 shrink-0" />
                Copy to All Periods
              </button>
            )}
          </div>
        </div>

        {/* Add Task Form */}
        <form onSubmit={(e) => void handleAddSingleItem(e)} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={newItemText}
            maxLength={200}
            disabled={itemsDraft.length >= 20}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder={
              itemsDraft.length >= 20
                ? 'Maximum of 20 checklist items reached for this period'
                : 'Add a task for students (e.g., Warm-Up Problem #1–3, Desmos Activity)...'
            }
            aria-label="New checklist task"
            className="flex-1 min-w-[240px] min-h-[46px] bg-slate-950 border border-slate-800 focus:border-amber-400 rounded-xl px-4 py-2.5 text-base text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400/50 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={saving || !newItemText.trim() || itemsDraft.length >= 20}
            className="min-h-[46px] px-5 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-extrabold text-sm rounded-xl flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Task
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen((v) => !v)}
            className="min-h-[46px] px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-sm rounded-xl flex items-center gap-2 cursor-pointer shrink-0 transition-colors"
          >
            <ListPlus className="w-4 h-4 text-amber-300" />
            Paste List
          </button>
        </form>

        {bulkOpen && (
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
            <label htmlFor="bulkChecklistInput" className="block text-xs font-bold text-slate-300">
              Paste multiple tasks (one per line)
            </label>
            <textarea
              id="bulkChecklistInput"
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'1. Complete Warm-Up on whiteboard\n2. Finish Algebra Practice p. 142\n3. Check Exit Ticket before the bell'}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !bulkText.trim() || itemsDraft.length >= 20}
                onClick={() => void handleBulkAdd()}
                className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black text-xs font-extrabold cursor-pointer"
              >
                Add Lines to Checklist
              </button>
            </div>
          </div>
        )}

        {/* List Controls */}
        {itemsDraft.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-sm font-bold text-slate-300 font-mono-tabular">
              {completedCount} of {itemsDraft.length} checked · {20 - itemsDraft.length} slots left
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {completedCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleUncheckAll()}
                    className="min-h-[38px] px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                    Uncheck All
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearCompleted()}
                    className="min-h-[38px] px-3 bg-slate-800 hover:bg-rose-950 text-slate-200 hover:text-rose-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove Checked
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Task Items */}
        {itemsDraft.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 py-12 px-6 text-center">
            <ClipboardList className="w-10 h-10 text-slate-600 mx-auto mb-2.5" />
            <p className="text-base font-bold text-slate-300">
              No checklist tasks saved for {section?.name || 'this period'} yet
            </p>
            <p className="text-sm text-slate-400 mt-1">
              Type a task above to build today&apos;s student agenda for this period.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {itemsDraft.map((item, idx) => (
              <div
                key={item.id}
                className={`rounded-2xl border p-3 sm:p-3.5 flex items-center gap-3 transition-colors ${
                  item.done
                    ? 'bg-emerald-950/20 border-emerald-500/50'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleToggleItemDone(item.id)}
                  aria-pressed={item.done}
                  aria-label={`Mark "${item.text}" ${item.done ? 'incomplete' : 'complete'}`}
                  className={`w-10 h-10 rounded-xl border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    item.done
                      ? 'bg-emerald-500 border-emerald-400 text-black'
                      : 'bg-slate-900 border-slate-700 hover:border-amber-400 text-amber-300'
                  }`}
                >
                  {item.done ? (
                    <Check className="w-5 h-5 stroke-[3]" />
                  ) : (
                    <span className="font-mono-tabular font-extrabold text-sm">{idx + 1}</span>
                  )}
                </button>

                <input
                  type="text"
                  value={item.text}
                  maxLength={200}
                  onChange={(e) => handleItemTextChange(item.id, e.target.value)}
                  onBlur={() => void handleItemBlur(section?.id)}
                  aria-label={`Checklist item ${idx + 1}`}
                  className={`flex-1 min-w-0 bg-transparent border border-transparent focus:border-slate-700 focus:bg-slate-900 rounded-xl px-3 py-2 text-base font-bold focus:outline-none ${
                    item.done ? 'line-through text-slate-400' : 'text-white'
                  }`}
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0 || saving}
                    onClick={() => void handleMoveItem(idx, -1)}
                    aria-label="Move task up"
                    title="Move up"
                    className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-30 text-slate-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === itemsDraft.length - 1 || saving}
                    onClick={() => void handleMoveItem(idx, 1)}
                    aria-label="Move task down"
                    title="Move down"
                    className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-30 text-slate-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDeleteItem(item.id)}
                    aria-label={`Delete "${item.text}"`}
                    title="Remove task"
                    className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-rose-950 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
