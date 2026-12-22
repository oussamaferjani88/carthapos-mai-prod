import { useEffect, useState } from "react";

// A phone's width, or a device whose only pointer is a finger (phone held sideways, tablet).
// A Windows till may have only its touch screen, no mouse: there, just the width counts.
const NOT_A_PC = /Windows NT/.test(navigator.userAgent)
  ? "(max-width: 767px)"
  : "(max-width: 767px), ((hover: none) and (pointer: coarse))";

/**
 * Whether this is a PC, which the POS generator needs. Once true it stays true: making the
 * window narrow must not close the generator and lose the work in it.
 */
export function useOnPc(): boolean {
  const [onPc, setOnPc] = useState(() => !window.matchMedia(NOT_A_PC).matches);
  useEffect(() => {
    if (onPc) return;
    const query = window.matchMedia(NOT_A_PC);
    const check = () => {
      if (!query.matches) setOnPc(true);
    };
    query.addEventListener("change", check);
    return () => query.removeEventListener("change", check);
  }, [onPc]);
  return onPc;
}
