"use client";

import React from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { cn } from "cn";
import { useI18n } from "@/lib/i18n";
import {
  READ_ALOUD_HEADER_COPY,
  useReadAloud,
} from "@/lib/read-aloud-context";

export function HeaderReadAloudButton() {
  const { locale } = useI18n();
  const { isLoading, isSpeaking, speakActivePage } = useReadAloud();
  const copy = READ_ALOUD_HEADER_COPY[locale];

  const isActive = isLoading || isSpeaking;

  return (
    <button
      type="button"
      data-testid="header-read-aloud-btn"
      onClick={() => void speakActivePage()}
      aria-pressed={isActive}
      aria-label={isActive ? copy.ariaStop : copy.ariaIdle}
      className={cn(
        "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum sm:h-10 sm:min-h-0 sm:gap-1.5 sm:px-3.5 sm:text-xs",
        isSpeaking
          ? "animate-pulse border-[#C25233] bg-[#C25233] text-white ring-2 ring-[#C25233]/25 hover:bg-[#a94326]"
          : isLoading
          ? "border-[#C25233]/60 bg-canvas-peach text-[#8A341B]"
          : "border-border-warm bg-surface-ivory text-ink-plum hover:border-[#C25233]/50 hover:bg-canvas-peach"
      )}
    >
      {isLoading ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
      ) : isSpeaking ? (
        <Square className="size-3 shrink-0 fill-current" aria-hidden="true" />
      ) : (
        <Volume2 className="size-3.5 shrink-0 text-[#C25233]" aria-hidden="true" />
      )}
      <span className="whitespace-nowrap">
        {isLoading
          ? copy.loadingLabel
          : isSpeaking
          ? copy.playingLabel
          : copy.idleLabel}
      </span>
    </button>
  );
}
