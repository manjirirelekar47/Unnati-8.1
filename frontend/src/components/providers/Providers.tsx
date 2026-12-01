"use client";

import React from "react";
import { I18nProvider } from "@/lib/i18n";
import { RoleProvider } from "@/lib/role-context";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <RoleProvider>{children}</RoleProvider>
    </I18nProvider>
  );
}
