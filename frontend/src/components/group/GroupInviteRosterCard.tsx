"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { type Locale, useI18n } from "@/lib/i18n";
import { getInviteOnboardingCopy } from "@/lib/invite-onboarding-i18n";
import { useIsClientHydrated } from "@/lib/persisted-store";
import { useRole } from "@/lib/role-context";
import { copyTextToClipboard, getWhatsAppShareUrl } from "@/lib/share-slip";
import {
  buildInviteShareSmsText,
  buildInviteShareWhatsAppText,
  triggerSmsShare,
} from "@/lib/sms-share";
import { cn } from "@/lib/utils";
import type { GroupInvitesResponse, KeypadMember } from "@/types/api";

export function GroupInviteRosterCard() {
  const { locale } = useI18n();
  const { role, groupId } = useRole();
  const isClientHydrated = useIsClientHydrated();
  const copy = getInviteOnboardingCopy(locale);

  const [data, setData] = useState<GroupInvitesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [isRotating, setIsRotating] = useState(false);
  const [rotateFeedback, setRotateFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [showKeypadForm, setShowKeypadForm] = useState(false);
  const [keypadName, setKeypadName] = useState("");
  const [keypadPhone, setKeypadPhone] = useState("");
  const [keypadLang, setKeypadLang] = useState<Locale>(locale);
  const [submittingKeypad, setSubmittingKeypad] = useState(false);
  const [keypadFeedback, setKeypadFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (role !== "leader") return;
    let active = true;
    apiClient
      .getGroupInvites(groupId, { role, locale })
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : copy.leaderCard.rosterLoadError
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.leaderCard.rosterLoadError, groupId, locale, reloadNonce, role]);

  if (!isClientHydrated || role !== "leader") {
    return null;
  }

  const qcCode = data?.inviteCodes?.quality_checker || "UNNATI-QC-482";
  const memCode = data?.inviteCodes?.member || "UNNATI-MEM-482";
  const groupName = data?.groupName || "Savitribai Mahila Bachat Gat";
  const loginUrl =
    isClientHydrated && typeof window !== "undefined"
      ? `${window.location.origin}/login`
      : "";

  const handleCopyCode = async (key: string, code: string) => {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleShareSms = async (targetRole: "quality_checker" | "member", code: string) => {
    const body = buildInviteShareSmsText(
      { role: targetRole, inviteCode: code, groupName, loginUrl },
      locale
    );
    await triggerSmsShare({ body });
    setShareToast(copy.leaderCard.smsCopiedToast);
    window.setTimeout(() => setShareToast(null), 2600);
  };

  const handleRotateCodes = async () => {
    if (isRotating) return;
    setIsRotating(true);
    setRotateFeedback(null);
    try {
      const updated = await apiClient.rotateGroupInvites(groupId, {
        role,
        locale,
      });
      setData(updated);
      setRotateFeedback({
        kind: "success",
        text: copy.leaderCard.codesRotatedSuccess,
      });
    } catch (err) {
      setRotateFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : copy.leaderCard.rotateCodesError,
      });
    } finally {
      setIsRotating(false);
    }
  };

  const handleAddKeypad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingKeypad) return;
    setKeypadFeedback(null);

    if (!keypadName.trim() || !keypadPhone.trim()) {
      setKeypadFeedback({
        kind: "error",
        text: copy.leaderCard.keypadErrorFallback,
      });
      return;
    }

    setSubmittingKeypad(true);
    try {
      const created: KeypadMember = await apiClient.addKeypadMember(
        groupId,
        {
          member_name: keypadName.trim(),
          phone: keypadPhone.trim(),
          preferred_language: keypadLang,
        },
        { role, locale }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              keypadMembers: [
                created,
                ...prev.keypadMembers.filter((m) => m.id !== created.id),
              ],
            }
          : prev
      );
      setKeypadName("");
      setKeypadPhone("");
      setKeypadFeedback({
        kind: "success",
        text: copy.leaderCard.keypadAddedSuccess,
      });
    } catch (err) {
      setKeypadFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : copy.leaderCard.keypadErrorFallback,
      });
    } finally {
      setSubmittingKeypad(false);
    }
  };

  const renderInviteTile = (
    targetRole: "quality_checker" | "member",
    label: string,
    hint: string,
    code: string,
    Icon: typeof ShieldCheck
  ) => {
    const waText = buildInviteShareWhatsAppText(
      { role: targetRole, inviteCode: code, groupName, loginUrl },
      locale
    );
    const waHref = getWhatsAppShareUrl(waText);
    const isCopied = copiedKey === targetRole;

    return (
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-terracotta/12 text-accent-terracotta">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink-plum">{label}</p>
              <p className="text-xs text-ink-body">{hint}</p>
            </div>
          </div>

          <div
            data-testid={`invite-code-${targetRole}`}
            className="mt-2 inline-flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-accent-terracotta/45 bg-canvas-peach/65 px-3 py-2 font-mono text-sm font-bold tracking-wide text-ink-plum"
          >
            <span className="truncate">{code}</span>
            <KeyRound className="size-3.5 shrink-0 text-accent-terracotta" aria-hidden="true" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => void handleCopyCode(targetRole, code)}
            data-testid={`copy-invite-${targetRole}`}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-warm bg-white px-3 text-xs font-semibold text-ink-plum transition-colors hover:bg-canvas-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9"
          >
            {isCopied ? (
              <Check className="size-3.5 text-[#244D32]" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5 text-ink-body" aria-hidden="true" />
            )}
            <span>{isCopied ? copy.leaderCard.copiedBtn : copy.leaderCard.copyBtn}</span>
          </button>

          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`wa-invite-${targetRole}`}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#244D32] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1C3D27] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9"
          >
            <Share2 className="size-3.5" aria-hidden="true" />
            <span>{copy.leaderCard.whatsappBtn}</span>
          </a>

          <button
            type="button"
            onClick={() => void handleShareSms(targetRole, code)}
            data-testid={`sms-invite-${targetRole}`}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-accent-terracotta px-3 text-xs font-semibold text-white transition-colors hover:bg-[#B8615B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-9"
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            <span>{copy.leaderCard.smsBtn}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-labelledby="group-invite-roster-heading"
      className="bg-[#FFFDFB] py-10 sm:py-12"
      data-testid="leader-invite-roster-card"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#E6CFC3] bg-[#FAF3EE]/80 p-4 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 max-w-2xl space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-border-warm bg-surface-ivory px-3 py-1 text-xs font-semibold text-ink-plum">
                <Users className="size-3.5 text-accent-terracotta" aria-hidden="true" />
                <span>{groupName}</span>
              </div>
              <h2
                id="group-invite-roster-heading"
                className="font-sans text-2xl font-bold tracking-tight text-ink-plum sm:text-3xl"
              >
                {copy.leaderCard.title}
              </h2>
              <p className="text-sm leading-relaxed text-ink-body">
                {copy.leaderCard.subtitle}
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => void handleRotateCodes()}
                disabled={isRotating}
                data-testid="rotate-invite-codes-btn"
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-4 text-xs font-semibold text-ink-plum shadow-xs transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum disabled:cursor-wait disabled:opacity-65 sm:min-h-10 sm:w-auto sm:text-sm"
              >
                <RefreshCw
                  className={cn(
                    "size-3.5 text-accent-terracotta",
                    isRotating && "animate-spin motion-reduce:animate-none"
                  )}
                  aria-hidden="true"
                />
                <span>
                  {isRotating
                    ? copy.leaderCard.generatingCodesBtn
                    : copy.leaderCard.generateNewCodesBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowKeypadForm((prev) => !prev);
                  setKeypadFeedback(null);
                }}
                data-testid="toggle-keypad-member-btn"
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-warm bg-surface-ivory px-4 text-xs font-semibold text-ink-plum shadow-xs transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:min-h-10 sm:w-auto sm:text-sm"
              >
                <Plus className="size-4 text-accent-terracotta" aria-hidden="true" />
                <span>{copy.leaderCard.addKeypadToggle}</span>
              </button>
            </div>
          </div>

          {loadError && (
            <div
              role="alert"
              data-testid="roster-load-error"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5A9A6] bg-[#FDECEC] px-3.5 py-2 text-xs font-semibold text-[#8E1E1B]"
            >
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{loadError}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  setLoading(true);
                  setReloadNonce((n) => n + 1);
                }}
                className="min-h-11 cursor-pointer rounded-full border border-[#8E1E1B]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#8E1E1B] hover:bg-[#FFF5F5] sm:min-h-8"
              >
                {copy.leaderCard.retryBtn}
              </button>
            </div>
          )}

          {rotateFeedback && (
            <div
              role={rotateFeedback.kind === "error" ? "alert" : "status"}
              aria-live="polite"
              data-testid="rotate-codes-feedback"
              className={cn(
                "mt-4 inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold",
                rotateFeedback.kind === "success"
                  ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                  : "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
              )}
            >
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{rotateFeedback.text}</span>
            </div>
          )}

          {shareToast && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#BDD3B9] bg-[#E6EFE4] px-3.5 py-2 text-xs font-semibold text-[#244D32]"
            >
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{shareToast}</span>
            </div>
          )}

          {/* Role-Specific Invite Code Tiles */}
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {renderInviteTile(
              "quality_checker",
              copy.leaderCard.qcCodeLabel,
              copy.leaderCard.qcCodeHint,
              qcCode,
              ShieldCheck
            )}
            {renderInviteTile(
              "member",
              copy.leaderCard.memCodeLabel,
              copy.leaderCard.memCodeHint,
              memCode,
              Users
            )}
          </div>

          {/* Add Keypad Member Form */}
          {showKeypadForm && (
            <form
              onSubmit={handleAddKeypad}
              className="mt-5 rounded-2xl border border-border-warm bg-surface-ivory p-4 shadow-xs"
              data-testid="keypad-member-form"
            >
              <p className="text-sm font-bold text-ink-plum">
                {copy.leaderCard.addKeypadTitle}
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="keypad-member-name"
                    className="mb-1 block text-xs font-semibold text-ink-plum"
                  >
                    {copy.leaderCard.nameLabel}
                  </label>
                  <input
                    id="keypad-member-name"
                    type="text"
                    value={keypadName}
                    onChange={(e) => setKeypadName(e.target.value)}
                    placeholder={copy.leaderCard.namePlaceholder}
                    className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="keypad-member-phone"
                    className="mb-1 block text-xs font-semibold text-ink-plum"
                  >
                    {copy.leaderCard.phoneLabel}
                  </label>
                  <input
                    id="keypad-member-phone"
                    type="tel"
                    inputMode="tel"
                    value={keypadPhone}
                    onChange={(e) => setKeypadPhone(e.target.value)}
                    placeholder={copy.leaderCard.phonePlaceholder}
                    className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="keypad-member-lang"
                    className="mb-1 block text-xs font-semibold text-ink-plum"
                  >
                    {copy.leaderCard.langLabel}
                  </label>
                  <select
                    id="keypad-member-lang"
                    value={keypadLang}
                    onChange={(e) => setKeypadLang(e.target.value as Locale)}
                    className="h-11 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-ink-plum focus:border-accent-terracotta focus:outline-none sm:h-10"
                  >
                    <option value="mr">मराठी</option>
                    <option value="hi">हिंदी</option>
                    <option value="kn">ಕನ್ನಡ</option>
                    <option value="en">English</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={submittingKeypad}
                    data-testid="submit-keypad-member-btn"
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-ink-plum px-4 text-xs font-semibold text-white transition-colors hover:bg-ink-plum/90 disabled:opacity-60 sm:h-10"
                  >
                    {submittingKeypad
                      ? copy.leaderCard.addingKeypadSubmit
                      : copy.leaderCard.addKeypadSubmit}
                  </button>
                </div>
              </div>

              {keypadFeedback && (
                <p
                  role={keypadFeedback.kind === "error" ? "alert" : "status"}
                  className={cn(
                    "mt-3 rounded-xl border px-3 py-2 text-xs font-medium",
                    keypadFeedback.kind === "success"
                      ? "border-[#BDD3B9] bg-[#E6EFE4] text-[#244D32]"
                      : "border-[#E5A9A6] bg-[#FDECEC] text-[#8E1E1B]"
                  )}
                >
                  {keypadFeedback.text}
                </p>
              )}
            </form>
          )}

          {/* Roster Summary */}
          <div className="mt-5 rounded-2xl border border-border-warm/80 bg-surface-ivory/85 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-wide text-ink-plum uppercase">
                {copy.leaderCard.rosterTitle}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-body">
                <span className="rounded-full bg-canvas-peach px-2.5 py-0.5 text-ink-plum">
                  {copy.leaderCard.joinedMembersLabel}: {data?.members.length ?? 0}
                </span>
                <span className="rounded-full bg-canvas-peach px-2.5 py-0.5 text-ink-plum">
                  {copy.leaderCard.keypadMembersLabel}: {data?.keypadMembers.length ?? 0}
                </span>
              </div>
            </div>

            {loading && !data ? (
              <p className="mt-2 text-xs text-ink-body">{copy.leaderCard.loadingRoster}</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {data?.members.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-border-warm bg-white px-3 py-1 text-xs text-ink-plum"
                  >
                    <span className="min-w-0 font-semibold break-words">{m.name}</span>
                    <span className="text-muted-foreground">
                      · {copy.leaderCard.roleNames[m.role] ?? m.role}
                    </span>
                  </span>
                ))}
                {data?.keypadMembers.map((km) => (
                  <span
                    key={km.id}
                    className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-[#D4B38A] bg-[#FDF7ED] px-3 py-1 text-xs text-ink-plum"
                  >
                    <Phone className="size-3 shrink-0 text-accent-terracotta" aria-hidden="true" />
                    <span className="min-w-0 font-semibold break-words">{km.memberName}</span>
                    <span className="text-muted-foreground">· {km.phone}</span>
                  </span>
                ))}
                {data && data.keypadMembers.length === 0 && (
                  <span className="text-xs text-muted-foreground">
                    {copy.leaderCard.noKeypadMembers}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
