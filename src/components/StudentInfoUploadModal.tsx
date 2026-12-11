import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileSpreadsheet,
  FileUp,
  Info,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { StudentProfileInput } from '../lib/classroomService';
import {
  matchParsedStudentsToRoster,
  parseRosterReportPdf,
  parseRosterReportText,
  type ParsedReportStudent,
  type StudentMatchResult,
} from '../lib/rosterReportParser';
import { LIMITS, type ClassSectionDoc, type StudentDoc } from '../types/classroom';

interface StudentInfoUploadModalProps {
  open: boolean;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  onApplyReport: (params: {
    updates: Array<{ studentId: string; profile: StudentProfileInput }>;
    newStudents: Array<{ name: string } & StudentProfileInput>;
  }) => Promise<void>;
  onClose: () => void;
}

export const StudentInfoUploadModal: React.FC<StudentInfoUploadModalProps> = ({
  open,
  section,
  students,
  onApplyReport,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');
  const [pastedText, setPastedText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parseError, setParseError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [matches, setMatches] = useState<StudentMatchResult[]>([]);
  const [addUnmatched, setAddUnmatched] = useState(false);

  const sortedRoster = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  useEffect(() => {
    if (!open) return;
    setParseError('');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  const resetAll = () => {
    setFileName('');
    setPastedText('');
    setParseError('');
    setMatches([]);
    setAddUnmatched(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const applyParsedStudents = (parsedList: ParsedReportStudent[]) => {
    if (parsedList.length === 0) {
      setParseError(
        'No student rows were detected. Make sure the file is an Infinite Campus Section Rosters PDF or try pasting the report text.'
      );
      setMatches([]);
      return;
    }
    const matched = matchParsedStudentsToRoster(parsedList, students);
    setMatches(matched);
    setParseError('');
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setParseError('Please upload a PDF file (.pdf) exported from Infinite Campus Section Rosters.');
      return;
    }
    setParsing(true);
    setParseError('');
    setFileName(file.name);
    try {
      const parsedList = await parseRosterReportPdf(file);
      applyParsedStudents(parsedList);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Could not read PDF: ${err.message}`
          : 'Could not read PDF file. Try pasting the report text instead.'
      );
      setMatches([]);
    } finally {
      setParsing(false);
    }
  };

  const handleParsePastedText = () => {
    if (!pastedText.trim()) return;
    setParsing(true);
    setParseError('');
    try {
      const parsedList = parseRosterReportText(pastedText);
      applyParsedStudents(parsedList);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Failed to parse pasted report text.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleToggleInclude = (sourceIndex: number) => {
    setMatches((prev) =>
      prev.map((m) =>
        m.parsed.sourceIndex === sourceIndex ? { ...m, include: !m.include } : m
      )
    );
  };

  const handleChangeMatchedTarget = (sourceIndex: number, nextStudentId: string) => {
    setMatches((prev) =>
      prev.map((m) => {
        if (m.parsed.sourceIndex !== sourceIndex) return m;
        if (!nextStudentId) {
          return {
            ...m,
            matchedStudentId: null,
            confidence: 'unmatched',
            include: addUnmatched,
          };
        }
        return {
          ...m,
          matchedStudentId: nextStudentId,
          confidence: 'exact',
          include: true,
        };
      })
    );
  };

  const stats = useMemo(() => {
    let matchedCount = 0;
    let unmatchedCount = 0;
    let selectedMatched = 0;
    let selectedNew = 0;
    for (const m of matches) {
      if (m.matchedStudentId) {
        matchedCount += 1;
        if (m.include) selectedMatched += 1;
      } else {
        unmatchedCount += 1;
        if (m.include && addUnmatched) selectedNew += 1;
      }
    }
    return {
      total: matches.length,
      matchedCount,
      unmatchedCount,
      selectedMatched,
      selectedNew,
    };
  }, [matches, addUnmatched]);

  const handleToggleAddUnmatched = (checked: boolean) => {
    setAddUnmatched(checked);
    setMatches((prev) =>
      prev.map((m) =>
        !m.matchedStudentId ? { ...m, include: checked } : m
      )
    );
  };

  const handleSave = async () => {
    if (saving) return;
    const updatesByStudentId = new Map<
      string,
      { studentId: string; profile: StudentProfileInput }
    >();
    const newStudents: Array<{ name: string } & StudentProfileInput> = [];

    for (const m of matches) {
      if (!m.include) continue;
      const profile: StudentProfileInput = {
        stateId: m.parsed.stateId.slice(0, LIMITS.STATE_ID_MAX),
        gender: m.parsed.gender.slice(0, LIMITS.GENDER_MAX),
        pronouns: m.parsed.pronouns.slice(0, LIMITS.PRONOUNS_MAX),
        guardians: m.parsed.guardians,
      };
      if (m.matchedStudentId) {
        updatesByStudentId.set(m.matchedStudentId, {
          studentId: m.matchedStudentId,
          profile,
        });
      } else if (addUnmatched) {
        newStudents.push({
          name: m.parsed.displayName,
          ...profile,
        });
      }
    }

    const updates = Array.from(updatesByStudentId.values());
    if (updates.length === 0 && newStudents.length === 0) return;

    setSaving(true);
    try {
      await onApplyReport({ updates, newStudents });
      resetAll();
      onClose();
    } catch {
      // toast surfaced by parent
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-lg sm:text-xl text-white truncate">
                Import Student Info &amp; Guardian Contacts
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                Sync State IDs, gender, pronouns, and parent/guardian contacts into{' '}
                <span className="text-slate-200 font-semibold">
                  {section?.name || 'Active Class'}
                </span>{' '}
                by matching first &amp; last names.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-white rounded-xl border border-slate-700 cursor-pointer"
            aria-label="Close student report import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Input Mode Switcher + Upload/Paste Box */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setInputMode('pdf')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    inputMode === 'pdf'
                      ? 'bg-amber-400 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Section Rosters PDF
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('text')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    inputMode === 'text'
                      ? 'bg-amber-400 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Paste Report Text
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-emerald-300 font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Parsed locally in browser · only synced to your shared workspace</span>
              </div>
            </div>

            {inputMode === 'pdf' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
                  isDragging
                    ? 'border-amber-400 bg-amber-400/10'
                    : 'border-slate-700 hover:border-slate-600 bg-slate-900/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                  className="hidden"
                />
                {parsing ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                    <div className="text-sm font-bold text-white">
                      Reading roster report &amp; matching students...
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-col items-center gap-1">
                      <Upload className="w-7 h-7 text-amber-400 mb-1" />
                      <div className="text-sm font-extrabold text-white">
                        {fileName
                          ? `Loaded: ${fileName}`
                          : 'Drop your Infinite Campus "Section Rosters" PDF here'}
                      </div>
                      <p className="text-xs text-slate-400 max-w-xl">
                        Extracts State ID (#), Gender, Pronouns, and all Parent/Guardian names, emails, and phone numbers, then matches students by first &amp; last name.
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        {fileName ? 'Choose Another PDF' : 'Choose PDF Report'}
                      </button>
                      {matches.length > 0 && (
                        <button
                          type="button"
                          onClick={resetAll}
                          className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  rows={5}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder={
                    '09 Edwards, Jakieh K (He/Him) M 11/02/2026\n#IV4420154\nJannice M Edwards\njanicewd.je@gmail.com\nC:(216)280-9295'
                  }
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <div className="flex items-center justify-end gap-2">
                  {matches.length > 0 && (
                    <button
                      type="button"
                      onClick={resetAll}
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!pastedText.trim() || parsing}
                    onClick={handleParsePastedText}
                    className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-black text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Parse &amp; Match Report Text
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div className="bg-rose-950/50 border border-rose-500/50 rounded-xl p-3 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}
          </div>

          {/* Parsed Match Review Table */}
          {matches.length > 0 && (
            <div className="space-y-3">
              {/* Summary & Options Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/70 border border-slate-800 rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-white tabular-nums">
                    <Users className="w-4 h-4 text-amber-400" />
                    <span>{stats.total} students in report</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-emerald-400 tabular-nums">
                    <UserCheck className="w-4 h-4" />
                    <span>{stats.matchedCount} matched to roster</span>
                  </div>
                  {stats.unmatchedCount > 0 && (
                    <div className="flex items-center gap-1.5 font-bold text-amber-300 tabular-nums">
                      <Info className="w-4 h-4" />
                      <span>{stats.unmatchedCount} not on current roster</span>
                    </div>
                  )}
                </div>

                {stats.unmatchedCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-slate-300 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addUnmatched}
                      onChange={(e) => handleToggleAddUnmatched(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 cursor-pointer"
                    />
                    <span>Also add {stats.unmatchedCount} unmatched students to roster</span>
                  </label>
                )}
              </div>

              {/* Structured Table */}
              <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-950/40">
                <div className="overflow-x-auto max-h-[46vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-900 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center">Use</th>
                        <th className="py-2.5 px-3">Report Student &amp; State ID</th>
                        <th className="py-2.5 px-3">Matched Roster Student</th>
                        <th className="py-2.5 px-3">Gender / Pronouns</th>
                        <th className="py-2.5 px-3">Guardian(s) Contact Info</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {matches.map((item) => {
                        const { parsed, matchedStudentId, confidence, include } = item;
                        return (
                          <tr
                            key={`${parsed.sourceIndex}_${parsed.rawStudentHeader}`}
                            className={`align-top transition-colors ${
                              include ? 'bg-slate-900/40' : 'bg-slate-950/60 opacity-60'
                            }`}
                          >
                            <td className="py-3 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={include}
                                disabled={!matchedStudentId && !addUnmatched}
                                onChange={() => handleToggleInclude(parsed.sourceIndex)}
                                aria-label={`Include ${parsed.displayName}`}
                                className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 cursor-pointer disabled:opacity-40"
                              />
                            </td>

                            <td className="py-3 px-3 min-w-[180px]">
                              <div className="font-extrabold text-white text-sm">
                                {parsed.displayName}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {parsed.gradeLevel ? `Grade ${parsed.gradeLevel} · ` : ''}
                                <span className="font-mono-tabular text-amber-300">
                                  {parsed.stateId ? `#${parsed.stateId}` : 'No State ID'}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-3 min-w-[210px]">
                              <select
                                value={matchedStudentId || ''}
                                onChange={(e) =>
                                  handleChangeMatchedTarget(parsed.sourceIndex, e.target.value)
                                }
                                className={`w-full bg-slate-950 border rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer ${
                                  matchedStudentId
                                    ? 'border-emerald-500/50 text-emerald-200'
                                    : 'border-slate-700 text-slate-400'
                                }`}
                              >
                                <option value="">
                                  {addUnmatched
                                    ? `+ Add "${parsed.displayName}" as New Student`
                                    : '-- Not on roster (Skip) --'}
                                </option>
                                {sortedRoster.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                              <div className="mt-1 text-[11px] font-semibold">
                                {confidence === 'exact' && (
                                  <span className="text-emerald-400">Exact name match</span>
                                )}
                                {confidence === 'normalized' && (
                                  <span className="text-emerald-400">First &amp; last name matched</span>
                                )}
                                {confidence === 'fuzzy' && (
                                  <span className="text-amber-300">Fuzzy match — verify name</span>
                                )}
                                {confidence === 'unmatched' && (
                                  <span className="text-slate-400">
                                    {addUnmatched ? 'Will be added to roster' : 'Pick a student to link'}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 min-w-[125px]">
                              <div className="font-bold text-slate-200">
                                {parsed.gender || <span className="text-slate-500">—</span>}
                              </div>
                              <div className="text-[11px] text-amber-300 font-semibold mt-0.5">
                                {parsed.pronouns || <span className="text-slate-500">No pronouns listed</span>}
                              </div>
                            </td>

                            <td className="py-3 px-3 min-w-[260px]">
                              {parsed.guardians.length === 0 ? (
                                <span className="text-slate-500">No guardian info listed</span>
                              ) : (
                                <div className="space-y-2">
                                  {parsed.guardians.map((g, gIdx) => (
                                    <div
                                      key={`${g.name}_${gIdx}`}
                                      className={
                                        gIdx > 0 ? 'pt-1.5 border-t border-slate-800/80' : ''
                                      }
                                    >
                                      <div className="font-bold text-slate-100">{g.name}</div>
                                      {g.email && (
                                        <div className="text-[11px] text-emerald-300 break-all">
                                          {g.email}
                                        </div>
                                      )}
                                      {g.phone && (
                                        <div className="text-[11px] font-mono-tabular text-slate-300">
                                          {g.phone}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {matches.length > 0 ? (
              <span>
                Ready to update{' '}
                <strong className="text-white tabular-nums">{stats.selectedMatched}</strong>{' '}
                student{stats.selectedMatched === 1 ? '' : 's'}
                {stats.selectedNew > 0
                  ? ` and add ${stats.selectedNew} new student${stats.selectedNew === 1 ? '' : 's'}`
                  : ''}
                .
              </span>
            ) : (
              <span>Upload a PDF or paste report text to preview matches before saving.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || stats.selectedMatched + stats.selectedNew === 0}
              onClick={() => void handleSave()}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-black text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving Info...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Save Student Info (
                  {stats.selectedMatched + stats.selectedNew})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
