"use client";

import { useEffect, useRef } from "react";

// Long requests may finish after navigation; they must not redirect the newly opened page.
export function usePageActivity() {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  return active;
}
