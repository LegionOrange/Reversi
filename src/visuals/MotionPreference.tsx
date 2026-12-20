import React, { createContext, useEffect, useState } from "react";

export const MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)";

/** The provider is placed inside Canvas so every R3F animation reads the same value. */
export const MotionPreferenceContext = createContext(false);

function initialPreference(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(MOTION_MEDIA_QUERY).matches;
}

export function usePrefersReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(initialPreference);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(MOTION_MEDIA_QUERY);
    const update = () => setReducedMotion(media.matches);
    update();

    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    }

    // Older Safari versions only expose the deprecated listener methods.
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  return reducedMotion;
}
