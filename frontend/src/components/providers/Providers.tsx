"use client";

import React from "react";
import { MotionConfig } from "framer-motion";
import { I18nProvider } from "@/lib/i18n";
import { ReadAloudProvider } from "@/lib/read-aloud-context";
import { RoleProvider } from "@/lib/role-context";
import { TourProvider } from "@/lib/tour-context";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <RoleProvider>
          <ReadAloudProvider>
            <TourProvider>{children}</TourProvider>
          </ReadAloudProvider>
        </RoleProvider>
      </I18nProvider>
    </MotionConfig>
  );
}
