import { useSyncExternalStore } from "react";

/**
 * Where the phone layout takes over. Below this the desktop's side-by-side
 * rails can't fit, so the page is rebuilt for one thumb (see MobileApp). The
 * same width is used in mobile.css.
 */
export const PHONE_QUERY = "(max-width: 900px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useIsPhone() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches);
}
