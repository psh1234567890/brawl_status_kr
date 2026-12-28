"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import styles from "./CommunityFormActions.module.css";

const editable = 'textarea, input:not([type]), input:is([type="text"], [type="search"], [type="email"], [type="password"], [type="tel"], [type="url"], [type="number"])';
const keyboardThreshold = 120;

export default function CommunityFormActions({ children, className }: {
  children: ReactNode;
  className?: string;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ bottom: number; height: number } | null>(null);

  useEffect(() => {
    const form = slot.current?.closest("form");
    const actions = bar.current;
    const viewport = window.visualViewport;
    if (!form || !actions || !viewport) return;
    const mobile = window.matchMedia("(max-width: 760px)");
    let restingViewport = { width: window.innerWidth, height: window.innerHeight };
    let frame = 0;

    const sync = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const active = document.activeElement;
      const isEditor = active instanceof HTMLElement && !active.matches(":disabled, [readonly]") && active.matches(editable);
      const focused = isEditor && form.contains(active);
      const keepingFocus = actions.contains(active);
      const closeToNaturalScale = Math.abs(viewport.scale - 1) < 0.05;

      if ((!isEditor && !keepingFocus) || width !== restingViewport.width) {
        restingViewport = { width, height };
      }
      const visible = viewport.height;
      const obscured = Math.round(restingViewport.height - visible);
      const shouldPin = mobile.matches && closeToNaturalScale && obscured >= keyboardThreshold
        && (focused || keepingFocus);
      if (!shouldPin) {
        setPlacement(null);
        return;
      }
      const bottom = Math.max(0, Math.round(height - visible - viewport.offsetTop));
      const barHeight = Math.ceil(actions.getBoundingClientRect().height);
      setPlacement(previous =>
        previous?.bottom === bottom && previous.height === barHeight ? previous : { bottom, height: barHeight });
    };

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }

    // A visual-viewport resize covers browsers that shrink only the visible area.
    // Window resize covers browsers that also shrink the layout viewport.
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    form.addEventListener("focusin", schedule);
    form.addEventListener("focusout", schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(actions);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      form.removeEventListener("focusin", schedule);
      form.removeEventListener("focusout", schedule);
    };
  }, []);

  const position = placement
    ? { "--form-action-bottom": placement.bottom + "px", "--form-action-height": placement.height + "px" } as CSSProperties
    : undefined;

  return (
    <div ref={slot} className={styles.slot} style={position} data-keyboard={placement ? "open" : undefined}>
      <div ref={bar} className={className ? styles.bar + " " + className : styles.bar}>{children}</div>
    </div>
  );
}
