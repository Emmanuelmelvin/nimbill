"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True when the person asked their device for less motion. False during server render. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

/** A ref and whether that element has scrolled into view (stays true once seen). */
export function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);
  return [ref, inView] as const;
}

/**
 * A ref and whether that element is on screen right now. Unlike useInView it goes back to false
 * when the element scrolls away, so looping animations can pause while nobody can see them.
 */
export function useOnScreen<T extends Element>(threshold = 0.15) {
  const ref = useRef<T>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);
  return [ref, onScreen] as const;
}

/**
 * Steps through a timeline, one step per entry of `stepMs` (how long that step stays), and starts
 * over after the last. Only moves while `running`. With reduced motion it holds on `still`
 * (the last step by default), so the finished picture shows without any movement.
 */
export function useLoop(stepMs: readonly number[], running: boolean, still = stepMs.length - 1): number {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduced || !running) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % stepMs.length), stepMs[step]);
    return () => clearTimeout(t);
  }, [step, running, reduced, stepMs]);
  return reduced ? still : step;
}
