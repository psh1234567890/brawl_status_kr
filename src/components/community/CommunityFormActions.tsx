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
    let revealFrame = 0;
    let revealPending = true;

    const revealEditor = (editor: HTMLElement) => {
      if (document.activeElement !== editor || slot.current?.dataset.keyboard !== "open") return;
      const padding = 8;
      const actionTop = actions.getBoundingClientRect().top - padding;
      const available = actionTop - viewport.offsetTop - padding;
      if (available <= 0) return;
      const field = editor.getBoundingClientRect();
      const covered = field.top + Math.min(field.height, available) - actionTop;
      if (covered > 1) window.scrollBy({ top: Math.ceil(covered), behavior: "instant" });
    };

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
      const shouldReveal = focused && revealPending;
      revealPending = false;
      if (!shouldPin) {
        cancelAnimationFrame(revealFrame);
        setPlacement(null);
        return;
      }
      const bottom = Math.max(0, Math.round(height - visible - viewport.offsetTop));
      const barHeight = Math.ceil(actions.getBoundingClientRect().height);
      setPlacement(previous =>
        previous?.bottom === bottom && previous.height === barHeight ? previous : { bottom, height: barHeight });
      // The browser accounts for the keyboard, but cannot reserve space for our fixed action bar.
      if (shouldReveal) {
        cancelAnimationFrame(revealFrame);
        revealFrame = requestAnimationFrame(() => revealEditor(active));
      }
    };

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }

    function scheduleReveal() {
      revealPending = true;
      schedule();
    }

    // A visual-viewport resize covers browsers that shrink only the visible area.
    // Window resize covers browsers that also shrink the layout viewport.
    viewport.addEventListener("resize", scheduleReveal);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", scheduleReveal);
    form.addEventListener("focusin", scheduleReveal);
    form.addEventListener("focusout", schedule);
    const resize = new ResizeObserver(scheduleReveal);
    resize.observe(actions);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(revealFrame);
      resize.disconnect();
      viewport.removeEventListener("resize", scheduleReveal);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", scheduleReveal);
      form.removeEventListener("focusin", scheduleReveal);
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
