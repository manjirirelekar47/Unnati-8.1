"use client";

import React from "react";
import { MotionConfig } from "framer-motion";
import { I18nProvider } from "@/lib/i18n";
import { RoleProvider } from "@/lib/role-context";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <RoleProvider>{children}</RoleProvider>
      </I18nProvider>
    </MotionConfig>
  );
}
