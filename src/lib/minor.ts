/** A guest is a minor when their known age is under 18; unknown age is never flagged. */
export function isMinor(age: number | null | undefined): boolean {
  return typeof age === "number" && Number.isFinite(age) && age < 18;
}

/** Short mechanical click + vibration used on every scan, both at the door and on the student's phone. */
export function playClick() {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(1800, t);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.05);
    setTimeout(() => void ctx.close().catch(() => {}), 200);
  } catch {
    /* autoplay restrictions */
  }
}
