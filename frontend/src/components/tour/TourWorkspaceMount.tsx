"use client";

import React from "react";
import { SpotlightTourOverlay } from "@/components/tour/SpotlightTourOverlay";
import { TourCompanionPill } from "@/components/tour/TourCompanionPill";
import { WelcomeTourModal } from "@/components/tour/WelcomeTourModal";

export function TourWorkspaceMount() {
  return (
    <>
      <WelcomeTourModal />
      <SpotlightTourOverlay />
      <TourCompanionPill />
    </>
  );
}
