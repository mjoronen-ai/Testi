import qrcode from "qrcode-generator";
import { useMemo, type ButtonHTMLAttributes } from "react";

export function Button({ className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={`button ${className}`} {...props} />;
}

/** Drawn as one SVG path, so it stays sharp at any size and works offline. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    }
    return { path: d, size: n };
  }, [text]);
  const quiet = 2;
  return (
    <svg className="qr" role="img" aria-label={label} viewBox={`${-quiet} ${-quiet} ${size + 2 * quiet} ${size + 2 * quiet}`} shapeRendering="crispEdges">
      <rect x={-quiet} y={-quiet} width={size + 2 * quiet} height={size + 2 * quiet} fill="#fff" />
      <path d={path} fill="#16202a" />
    </svg>
  );
}

export function TimeBar({ remainingMs, totalMs }: { remainingMs: number; totalMs: number }) {
  const urgent = remainingMs > 0 && remainingMs <= 10_000;
  const share = Math.max(0, Math.min(1, remainingMs / totalMs));
  return (
    <div className={urgent ? "timebar urgent" : "timebar"} role="timer" aria-label={`${Math.ceil(remainingMs / 1000)} s`}>
      <div className="timebar-fill" style={{ transform: `scaleX(${share})` }} />
      <span className="timebar-number" aria-hidden="true">{Math.ceil(remainingMs / 1000)}</span>
    </div>
  );
}
