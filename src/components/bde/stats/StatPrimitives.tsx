import { useEffect, useRef, useState } from "react";

/** Number that counts up once when it enters the viewport. Respects reduced motion. */
export function CountUp({
  value,
  suffix = "",
  decimals = 0,
}: {
  value: number;
  suffix?: string | undefined;
  decimals?: number | undefined;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - start) / 700);
          setShown(value * (1 - Math.pow(1 - p, 3)));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        setShown(0);
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);
  return (
    <span ref={ref} className="tabular-nums">
      {shown.toLocaleString("fr-FR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

/** A big figure with its label underneath. */
export function Figure({
  label,
  value,
  suffix,
  decimals,
  note,
}: {
  label: string;
  value: number | null;
  suffix?: string | undefined;
  decimals?: number | undefined;
  note?: string | undefined;
}) {
  return (
    <div>
      <div className="font-heading text-4xl font-semibold leading-none tracking-[-0.03em] text-foreground sm:text-6xl">
        {value === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <CountUp value={value} suffix={suffix} decimals={decimals} />
        )}
      </div>
      <div className="mt-3 text-base text-foreground">{label}</div>
      {note ? <div className="mt-1 text-sm text-muted-foreground">{note}</div> : null}
    </div>
  );
}

/** Horizontal bars, labels on the left, value on the right. */
export function Bars({
  rows,
  format = (n) => String(n),
  max,
  highlightFirst = false,
}: {
  rows: { label: string; value: number }[];
  format?: (n: number) => string;
  max?: number;
  highlightFirst?: boolean;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li
          key={r.label}
          className="grid grid-cols-[minmax(6rem,13rem)_1fr_auto] items-center gap-4"
        >
          <span className="truncate text-sm text-foreground">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-muted">
            <span
              className={`stat-bar block h-full rounded-full ${highlightFirst && i === 0 ? "bg-primary" : "bg-foreground/70"}`}
              style={{
                width: `${Math.max(2, (r.value / top) * 100)}%`,
                animationDelay: `${i * 60}ms`,
              }}
            />
          </span>
          <span className="w-14 text-right text-sm font-medium tabular-nums text-foreground">
            {format(r.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function NoData({ children = "Pas encore de données." }: { children?: string }) {
  return <p className="rounded-lg bg-muted/60 px-5 py-6 text-muted-foreground">{children}</p>;
}
