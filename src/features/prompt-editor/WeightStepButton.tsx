import { useEffect, useRef } from "react";
import { Icon } from "../../components/icons";

export function WeightStepButton({ direction, title, onStep }: {
  direction: "increase" | "decrease";
  title: string;
  onStep: () => void;
}) {
  const latest = useRef(onStep);
  latest.current = onStep;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => {
    const hidden = () => { if (document.hidden) stop(); };
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      stop();
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  return <button type="button" className={`weight-btn weight-btn-${direction}`}
    title={title} aria-label={title} style={{ touchAction: "none" }}
    onPointerDown={event => {
      if (event.button !== 0) return;
      stop();
      event.currentTarget.setPointerCapture(event.pointerId);
      latest.current();
      const repeat = () => {
        latest.current();
        timer.current = setTimeout(repeat, 80);
      };
      timer.current = setTimeout(repeat, 350);
    }}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onPointerLeave={stop}
    onClick={event => { if (event.detail === 0) latest.current(); }}
    onContextMenu={event => event.preventDefault()}
  ><Icon name={direction === "increase" ? "plus" : "minus"} /></button>;
}
