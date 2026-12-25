import { useEffect, useState } from "react";

export const STAGE_W = 1920;
export const STAGE_H = 1080;

/** The host screen is drawn at 1920×1080 and scaled to whatever the window is. */
export function useStageScale(): number {
  const measure = () => Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  const [scale, setScale] = useState(measure);
  useEffect(() => {
    const update = () => setScale(measure());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return scale;
}
