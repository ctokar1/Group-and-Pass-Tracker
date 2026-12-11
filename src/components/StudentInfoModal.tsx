import React, { useEffect, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  IdCard,
  Mail,
  Phone,
  Plus,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type { StudentProfileInput } from '../lib/classroomService';
import { LIMITS, type GuardianContact, type StudentDoc } from '../types/classroom';

interface StudentInfoModalProps {
  student: StudentDoc | null;
  sectionName?: string;
  onSaveProfile: (
    studentId: string,
    profile: StudentProfileInput & { name: string; badgeCode: string }
  ) => Promise<void>;
  onOpenReferralEmail?: (student: StudentDoc) => void;
  onCopied?: (msg: string) => void;
  onClose: () => void;
}

const GENDER_PRESETS = ['F', 'M', 'O', 'X'];
const PRONOUN_PRESETS = ['She/Her', 'He/Him', 'They/Them', 'She/They', 'He/They'];

export const StudentInfoModal: React.FC<StudentInfoModalProps> = ({
  student,
  sectionName,
  onSaveProfile,
  onOpenReferralEmail,
  onCopied,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [stateId, setStateId] = useState('');
  const [badgeCode, setBadgeCode] = useState('');
  const [gender, setGender] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [guardians, setGuardians] = useState<GuardianContact[]>([]);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!student) return;
    setName(student.name || '');
    setStateId(student.stateId || '');
    setBadgeCode(student.badgeCode || '');
    setGender(student.gender || '');
    setPronouns(student.pronouns || '');
    setGuardians(
      student.guardians && student.guardians.length > 0
        ? student.guardians.map((g) => ({
            name: g.name || '',
            email: g.email || '',
            phone: g.phone || '',
          }))
        : []
    );
    setCopiedId(null);
  }, [student]);

  useEffect(() => {
    if (!student) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [student, saving, onClose]);

  if (!student) return null;

  const handleCopyValue = async (key: string, value: string, label: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value.trim());
      setCopiedId(key);
      onCopied?.(`Copied ${label}`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleUpdateGuardian = (
    idx: number,
    field: keyof GuardianContact,
    value: string
  ) => {
    setGuardians((prev) =>
      prev.map((g, i) => (i === idx ? { ...g, [field]: value } : g))
    );
  };

  const handleAddGuardian = () => {
    if (guardians.length >= LIMITS.MAX_GUARDIANS) return;
    setGuardians((prev) => [...prev, { name: '', email: '', phone: '' }]);
  };

  const handleRemoveGuardian = (idx: number) => {
    setGuardians((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, LIMITS.STUDENT_NAME_MAX);
    if (!cleanName || saving) return;

    const cleanGuardians = guardians
      .map((g) => {
        const gName = g.name.trim().slice(0, LIMITS.GUARDIAN_NAME_MAX);
        if (!gName) return null;
        const entry: GuardianContact = { name: gName };
        if (g.email?.trim()) entry.email = g.email.trim().slice(0, LIMITS.EMAIL_MAX);
        if (g.phone?.trim()) entry.phone = g.phone.trim().slice(0, LIMITS.GUARDIAN_PHONE_MAX);
        return entry;
      })
      .filter((g): g is GuardianContact => g !== null)
      .slice(0, LIMITS.MAX_GUARDIANS);

    setSaving(true);
    try {
      await onSaveProfile(student.id, {
        name: cleanName,
        badgeCode: badgeCode.trim().slice(0, LIMITS.BADGE_CODE_MAX),
        stateId: stateId.trim().replace(/^#/, '').slice(0, LIMITS.STATE_ID_MAX),
        gender: gender.trim().slice(0, LIMITS.GENDER_MAX),
        pronouns: pronouns.trim().slice(0, LIMITS.PRONOUNS_MAX),
        guardians: cleanGuardians,
      });
      onClose();
    } catch {
      // toast surfaced by parent
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-lg text-white truncate">
                {student.name}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {sectionName || 'Active Class'} · Student Info &amp; Parent/Guardian Contacts
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 cursor-pointer"
            aria-label="Close student info modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Core Identity & IDs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="stu-info-name"
                className="text-xs font-bold text-slate-300 block"
              >
                Student Full Name
              </label>
              <input
                id="stu-info-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={LIMITS.STUDENT_NAME_MAX}
                required
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="stu-info-state-id"
                className="text-xs font-bold text-slate-300 flex items-center justify-between"
              >
                <span>State ID #</span>
                {stateId && (
                  <button
                    type="button"
                    onClick={() => void handleCopyValue('stateId', stateId, 'State ID')}
                    className="text-[11px] text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'stateId' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                )}
              </label>
              <input
                id="stu-info-state-id"
                type="text"
                value={stateId}
                onChange={(e) => setStateId(e.target.value)}
                maxLength={LIMITS.STATE_ID_MAX}
                placeholder="e.g. VP3177409"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono-tabular font-bold text-amber-300 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="stu-info-badge"
                className="text-xs font-bold text-slate-300 flex items-center gap-1"
              >
                <IdCard className="w-3.5 h-3.5 text-slate-400" />
                <span>Kiosk Badge ID</span>
              </label>
              <input
                id="stu-info-badge"
                type="text"
                value={badgeCode}
                onChange={(e) => setBadgeCode(e.target.value)}
                maxLength={LIMITS.BADGE_CODE_MAX}
                placeholder="Optional scan ID"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono-tabular text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="stu-info-gender"
                className="text-xs font-bold text-slate-300 block"
              >
                Gender
              </label>
              <input
                id="stu-info-gender"
                type="text"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                maxLength={LIMITS.GENDER_MAX}
                placeholder="M / F / O"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          {/* Quick Gender & Pronouns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-400 block">
                Quick Gender Code
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {GENDER_PRESETS.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setGender(gender === code ? '' : code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      gender.toUpperCase() === code
                        ? 'bg-amber-400 text-black border-amber-300'
                        : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="stu-info-pronouns"
                className="text-xs font-bold text-slate-300 block"
              >
                Pronouns
              </label>
              <input
                id="stu-info-pronouns"
                type="text"
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
                maxLength={LIMITS.PRONOUNS_MAX}
                placeholder="e.g. She/Her, He/Him, They/Them"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <div className="flex flex-wrap items-center gap-1">
                {PRONOUN_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPronouns(pronouns === preset ? '' : preset)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                      pronouns.toLowerCase() === preset.toLowerCase()
                        ? 'bg-amber-400 text-black border-amber-300'
                        : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Parent / Guardian Contacts */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-extrabold text-white">
                  Parent / Guardian Contacts
                </span>
                <span className="text-xs text-slate-400 font-mono-tabular">
                  ({guardians.length}/{LIMITS.MAX_GUARDIANS})
                </span>
              </div>
              {guardians.length < LIMITS.MAX_GUARDIANS && (
                <button
                  type="button"
                  onClick={handleAddGuardian}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs rounded-xl border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Guardian
                </button>
              )}
            </div>

            {guardians.length === 0 ? (
              <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-2xl p-4 text-center text-xs text-slate-400">
                No parent/guardian contacts saved yet. Upload a Section Rosters PDF report or click{' '}
                <strong className="text-slate-200">Add Guardian</strong> above.
              </div>
            ) : (
              <div className="space-y-3">
                {guardians.map((g, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-950/75 border border-slate-800 rounded-2xl p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Guardian {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGuardian(idx)}
                        className="text-slate-500 hover:text-rose-400 p-1 rounded cursor-pointer"
                        title="Remove guardian contact"
                        aria-label={`Remove guardian ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 block">
                          Guardian Name
                        </label>
                        <input
                          type="text"
                          value={g.name}
                          onChange={(e) => handleUpdateGuardian(idx, 'name', e.target.value)}
                          maxLength={LIMITS.GUARDIAN_NAME_MAX}
                          placeholder="Parent/Guardian full name..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-emerald-400" />
                            Email
                          </span>
                          {g.email && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyValue(`email_${idx}`, g.email || '', 'guardian email')
                              }
                              className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId === `email_${idx}` ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          )}
                        </label>
                        <input
                          type="email"
                          value={g.email || ''}
                          onChange={(e) => handleUpdateGuardian(idx, 'email', e.target.value)}
                          maxLength={LIMITS.EMAIL_MAX}
                          placeholder="guardian@example.com"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-emerald-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-amber-400" />
                            Phone Number(s)
                          </span>
                          {g.phone && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyValue(`phone_${idx}`, g.phone || '', 'guardian phone')
                              }
                              className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId === `phone_${idx}` ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                          )}
                        </label>
                        <input
                          type="text"
                          value={g.phone || ''}
                          onChange={(e) => handleUpdateGuardian(idx, 'phone', e.target.value)}
                          maxLength={LIMITS.GUARDIAN_PHONE_MAX}
                          placeholder="C: (216) 555-0199"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono-tabular text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer inside form for clean submit */}
          <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              {onOpenReferralEmail && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReferralEmail(student);
                  }}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs rounded-xl border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Open Referral &amp; Email
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-black text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Student Info'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
