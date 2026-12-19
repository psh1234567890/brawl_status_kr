"use client";

import { useEffect, useEffectEvent, useRef } from "react";

/**
 * A field can be typed into, or a choice made, before the page's scripts have loaded. That value
 * stays in the control but never reached state, so the page ignored it and the next render wiped it.
 * This hands the value over once, as soon as the page becomes interactive.
 */
export function useEarlyInput<Control extends HTMLInputElement | HTMLSelectElement = HTMLInputElement>(
  value: string,
  adopt: (entered: string) => void,
) {
  const control = useRef<Control>(null);
  const adoptEntered = useEffectEvent(() => {
    const entered = control.current?.value;
    if (entered !== undefined && entered !== value) adopt(entered);
  });
  useEffect(() => { adoptEntered(); }, []);
  return control;
}
