"use client";

import React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Coins,
  Globe,
  LogIn,
  ShieldCheck,
} from "lucide-react";
import { cn } from "cn";
import { UnnatiMark } from "@/components/brand/UnnatiMark";
import { type Locale, useI18n } from "@/lib/i18n";
import { useRole } from "@/lib/role-context";

interface FooterProps {
  hasMobileBottomNav?: boolean;
}

interface FooterCopy {
  brandName: string;
  tagline: string;
  mission: string;
  trustHeading: string;
  trustItems: {
    offlineVernacular: string;
    quorumApproval: string;
    transparentPayouts: string;
  };
  workspaceInfoHeading: string;
  demoNotice: string;
  switchRoleCta: string;
  copyright: string;
  demoWorkspaceTag: string;
}

const FOOTER_COPY: Record<Locale, FooterCopy> = {
  en: {
    brandName: "UNNATI",
    tagline: "A Workspace for Women’s Self-Help Groups",
    mission:
      "Fair costing, balanced work distribution, and transparent earnings in one calm workspace.",
    trustHeading: "How UNNATI Works",
    trustItems: {
      offlineVernacular: "Offline-ready & vernacular (EN · मराठी · हिंदी)",
      quorumApproval: "Human-in-the-loop approvals (YES / NO)",
      transparentPayouts: "Transparent pay per item payouts",
    },
    workspaceInfoHeading: "Workspace Info",
    demoNotice:
      "Sandboxed Demo Mode: Fictional SHG sample records and accounts are active — no password required.",
    switchRoleCta: "Switch Role / Login",
    copyright: "© 2026 UNNATI · Built for Women’s Self-Help Groups",
    demoWorkspaceTag: "Demo Workspace",
  },
  mr: {
    brandName: "उन्नती",
    tagline: "महिला बचत गटांसाठी एकत्रित कार्यक्षेत्र",
    mission:
      "योग्य खर्च हिशोब, समतोल काम वाटप आणि पारदर्शक मोबदला सर्व काही एकाच ठिकाणी.",
    trustHeading: "उन्नती कसे काम करते",
    trustItems: {
      offlineVernacular: "ऑफलाइन सक्षम आणि बहुभाषिक (EN · मराठी · हिंदी)",
      quorumApproval: "सदस्यांच्या संमतीने निर्णय (YES / NO)",
      transparentPayouts: "कामाच्या नगांनुसार पारदर्शक मोबदला",
    },
    workspaceInfoHeading: "कार्यक्षेत्र माहिती",
    demoNotice:
      "सँडबॉक्स डेमो मोड: काल्पनिक नमुना बचत गट नोंदी व खाती सक्रिय आहेत — पासवर्डची गरज नाही.",
    switchRoleCta: "भूमिका बदला / लॉगिन",
    copyright: "© 2026 उन्नती · महिला बचत गटांसाठी निर्मित",
    demoWorkspaceTag: "डेमो कार्यक्षेत्र",
  },
  hi: {
    brandName: "उन्नति",
    tagline: "महिला स्वयं सहायता समूहों के लिए साझा कार्यक्षेत्र",
    mission:
      "उचित लागत गणना, संतुलित कार्य वितरण और पारदर्शी भुगतान एक ही सरल स्थान पर।",
    trustHeading: "उन्नति कैसे काम करता है",
    trustItems: {
      offlineVernacular: "ऑफ़लाइन सक्षम और बहुभाषी (EN · मराठी · हिंदी)",
      quorumApproval: "सदस्यों की सहमति से निर्णय (YES / NO)",
      transparentPayouts: "इकाई के आधार पर पारदर्शी भुगतान",
    },
    workspaceInfoHeading: "कार्यक्षेत्र जानकारी",
    demoNotice:
      "सैंडबॉक्स डेमो मोड: काल्पनिक नमूना समूह डेटा और खाते सक्रिय हैं — पासवर्ड की आवश्यकता नहीं है।",
    switchRoleCta: "भूमिका बदलें / लॉगिन",
    copyright: "© 2026 उन्नति · महिला स्वयं सहायता समूहों के लिए निर्मित",
    demoWorkspaceTag: "डेमो कार्यक्षेत्र",
  },
  kn: {
    brandName: "ಉನ್ನತಿ",
    tagline: "ಮಹಿಳಾ ಸ್ವ-ಸಹಾಯ ಗುಂಪುಗಳಿಗಾಗಿ ಕಾರ್ಯಕ್ಷೇತ್ರ",
    mission:
      "ನ್ಯಾಯಯುತ ವೆಚ್ಚ ಗಣನೆ, ಸಮತೋಲಿತ ಕೆಲಸದ ಹಂಚಿಕೆ ಮತ್ತು ಪಾರದರ್ಶಕ ಗಳಿಕೆ ಎಲ್ಲವೂ ಒಂದೇ ಶಾಂತ ಕಾರ್ಯಕ್ಷೇತ್ರದಲ್ಲಿ.",
    trustHeading: "UNNATI ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ",
    trustItems: {
      offlineVernacular: "ಆಫ್‌ಲೈನ್ ಸಿದ್ಧ ಮತ್ತು ಬಹುಭಾಷಾ (EN · मराठी · हिंदी · ಕನ್ನಡ)",
      quorumApproval: "ಸದಸ್ಯರ ಒಪ್ಪಿಗೆಯೊಂದಿಗೆ ಅನುಮೋದನೆಗಳು (YES / NO)",
      transparentPayouts: "ಪ್ರತಿ ವಸ್ತುವಿನ ಆಧಾರದ ಮೇಲೆ ಪಾರದರ್ಶಕ ಪಾವತಿ",
    },
    workspaceInfoHeading: "ಕಾರ್ಯಕ್ಷೇತ್ರದ ಮಾಹಿತಿ",
    demoNotice:
      "ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಡೆಮೊ ಮೋಡ್: ಕಾಲ್ಪನಿಕ SHG ಮಾದರಿ ದಾಖಲೆಗಳು ಮತ್ತು ಖಾತೆಗಳು ಸಕ್ರಿಯವಾಗಿವೆ — ಪಾಸ್‌ವರ್ಡ್ ಅಗತ್ಯವಿಲ್ಲ.",
    switchRoleCta: "ಪಾತ್ರ ಬದಲಿಸಿ / ಲಾಗಿನ್",
    copyright: "© 2026 UNNATI · ಮಹಿಳಾ ಸ್ವ-ಸಹಾಯ ಗುಂಪುಗಳಿಗಾಗಿ ನಿರ್ಮಿಸಲಾಗಿದೆ",
    demoWorkspaceTag: "ಡೆಮೊ ಕಾರ್ಯಕ್ಷೇತ್ರ",
  },
};

export function Footer({ hasMobileBottomNav = false }: FooterProps) {
  const { locale } = useI18n();
  const { logout } = useRole();
  const copy = FOOTER_COPY[locale];

  return (
    <footer
      aria-label="UNNATI Footer"
      className={cn(
        "border-t border-border-warm/60 bg-surface-ivory text-ink-body print:hidden",
        hasMobileBottomNav && "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0"
      )}
    >
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid gap-7 md:grid-cols-[1.3fr_1.15fr_1fr] md:gap-9">
          {/* Column 1: Brand & Mission */}
          <div className="space-y-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 rounded-lg text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2"
            >
              <UnnatiMark size={28} />
              <span className="font-serif text-xl font-bold tracking-wide text-ink-plum">
                {copy.brandName}
              </span>
            </Link>
            <p className="text-sm font-semibold text-ink-plum">
              {copy.tagline}
            </p>
            <p className="max-w-md text-xs leading-relaxed text-ink-body/90 sm:text-[13px]">
              {copy.mission}
            </p>
          </div>

          {/* Column 2: How UNNATI Works / Trust */}
          <div>
            <h2 className="text-xs font-semibold tracking-wider text-ink-plum uppercase">
              {copy.trustHeading}
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-snug text-ink-body sm:text-[13px]">
              <li className="flex items-start gap-2">
                <Globe
                  className="mt-0.5 size-3.5 shrink-0 text-accent-terracotta"
                  aria-hidden="true"
                />
                <span>{copy.trustItems.offlineVernacular}</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 size-3.5 shrink-0 text-accent-terracotta"
                  aria-hidden="true"
                />
                <span>{copy.trustItems.quorumApproval}</span>
              </li>
              <li className="flex items-start gap-2">
                <Coins
                  className="mt-0.5 size-3.5 shrink-0 text-accent-terracotta"
                  aria-hidden="true"
                />
                <span>{copy.trustItems.transparentPayouts}</span>
              </li>
            </ul>
          </div>

          {/* Column 3: Workspace Info */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold tracking-wider text-ink-plum uppercase">
              {copy.workspaceInfoHeading}
            </h2>

            <div className="flex items-start gap-2 rounded-xl border border-border-warm/70 bg-canvas-peach/55 px-3 py-2 text-xs leading-relaxed text-ink-body">
              <ShieldCheck
                className="mt-0.5 size-3.5 shrink-0 text-accent-terracotta"
                aria-hidden="true"
              />
              <span>{copy.demoNotice}</span>
            </div>

            <div>
              <Link
                href="/login"
                onClick={() => logout()}
                className="inline-flex items-center gap-1.5 rounded-md text-xs font-semibold text-accent-terracotta underline decoration-border-warm underline-offset-4 transition-colors hover:text-ink-plum focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum"
              >
                <LogIn className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{copy.switchRoleCta}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Strip */}
        <div className="mt-6 flex flex-col gap-2 border-t border-border-warm/60 pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>{copy.copyright}</p>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border-warm/70 bg-canvas-peach/65 px-2.5 py-0.5 text-[11px] font-medium text-ink-plum">
            <span
              className="size-1.5 rounded-full bg-accent-terracotta"
              aria-hidden="true"
            />
            <span>{copy.demoWorkspaceTag}</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
