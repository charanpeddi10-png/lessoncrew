import { useEffect, useRef, type ReactNode } from "react";

/**
 * Something the person must read. It always moves into view, because on a phone it can open behind the bar at the bottom.
 * `press` changes with every press of the button, so the same message is noticed again.
 */
export function InView({ press, className, children }: { press: unknown; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // The braces matter: newer browsers return a promise here, and React would take it for a clean-up function.
  useEffect(() => { box.current?.scrollIntoView({ block: "nearest" }); }, [press]);
  return <div ref={box} className={`in-view ${className ?? ""}`}>{children}</div>;
}
