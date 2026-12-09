"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HiSparkles } from "react-icons/hi";
import { pickRandomIndex } from "@/lib/first-player/modes";
import { useFirstPlayer } from "./FirstPlayerProvider";

interface FingerTouch {
  id: number;
  x: number;
  y: number;
  color: string;
}

const FINGER_COLORS = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#06b6d4", "#84cc16"];
const REVEAL_DELAY_MS = 550;

export default function FingerPick({ autoStartSeconds, soundsEnabled }: {
  autoStartSeconds: number;
  soundsEnabled: boolean;
}) {
  const { playCountdownTone, playPickSound } = useFirstPlayer();
  const [touches, setTouches] = useState<FingerTouch[]>([]);
  const [pick, setPick] = useState<{ winnerId: number; phase: "picking" | "picked" } | null>(null);
  const touchesRef = useRef(touches);
  const activePointersRef = useRef(new Set<number>());
  touchesRef.current = touches;

  const isPicking = pick?.phase === "picking";
  const isPicked = pick?.phase === "picked";
  const touchKey = touches.map((touch) => touch.id).join(",");

  const startPick = useCallback(() => {
    const current = touchesRef.current;
    if (current.length < 2) return;
    setPick({ winnerId: current[pickRandomIndex(current.length)].id, phase: "picking" });
  }, []);

  useEffect(() => {
    if (pick?.phase !== "picking") return;
    const timer = setTimeout(() => {
      setPick({ ...pick, phase: "picked" });
      if (soundsEnabled) playPickSound();
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pick, soundsEnabled, playPickSound]);

  const getPosition = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.add(event.pointerId);
    if (pick) return;
    const { pointerId } = event;
    const { x, y } = getPosition(event);
    setTouches((previous) => {
      if (previous.some((touch) => touch.id === pointerId)) return previous;
      return [
        ...previous,
        { id: pointerId, x, y, color: FINGER_COLORS[previous.length % FINGER_COLORS.length] },
      ];
    });
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pick) return;
    const { pointerId } = event;
    const { x, y } = getPosition(event);
    setTouches((previous) => previous.map((touch) => (touch.id === pointerId ? { ...touch, x, y } : touch)));
  };

  const handlePointerRelease = (event: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(event.pointerId);
    if (pick) return;
    const { pointerId } = event;
    setTouches((previous) => previous.filter((touch) => touch.id !== pointerId));
  };

  const resetPick = () => {
    setTouches(touchesRef.current.filter((touch) => activePointersRef.current.has(touch.id)));
    setPick(null);
  };

  const touchCount = touches.length;
  const isCountingDown = !pick && touchCount >= 2 && autoStartSeconds > 0;
  const hint = isPicked
    ? "First player chosen"
    : isPicking
      ? ""
      : touchCount === 0
        ? "Everyone place a finger on the screen"
        : touchCount === 1
          ? "Waiting for more fingers"
          : "Ready when everyone is in";

  return (
    <div
      className="relative flex-1 touch-none select-none overflow-hidden [container-type:size]"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerRelease}
      onPointerCancel={handlePointerRelease}
    >
      {touches.map((touch) => {
        const isWinner = isPicked && touch.id === pick.winnerId;
        return (
          <div
            key={touch.id}
            className={`pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full motion-safe:transition-[width,height,opacity] motion-safe:duration-300 ${isWinner ? "z-10 h-40 w-40 ring-4 ring-amber-200" : "h-24 w-24"}`}
            style={{
              left: touch.x,
              top: touch.y,
              backgroundColor: touch.color,
              opacity: isPicked && !isWinner ? 0.15 : 1,
            }}
          >
            {isPicking && (
              <span aria-hidden="true" className="fp-pulse absolute inset-0 rounded-full border-2 border-white/80" />
            )}
            {isWinner && (
              <>
                <span aria-hidden="true" className="fp-pulse absolute inset-0 rounded-full border-2 border-amber-200" />
                <span className="fp-winner relative inline-flex items-center gap-1.5 rounded-full bg-slate-950/90 px-3 py-1.5 font-extrabold text-amber-200">
                  <HiSparkles aria-hidden="true" className="h-5 w-5" />
                  First!
                </span>
              </>
            )}
          </div>
        );
      })}

      <div className="pointer-events-none absolute inset-x-0 top-4 px-4 text-center sm:top-8">
        <p role="status" className={isCountingDown ? "sr-only" : `text-sm font-semibold sm:text-base ${pick ? "text-amber-200" : "text-slate-300"}`}>
          {isCountingDown ? "Countdown started" : hint}
        </p>
      </div>
      {isCountingDown && (
        <PickCountdown
          key={`${touchKey}:${autoStartSeconds}`}
          seconds={autoStartSeconds}
          onTick={soundsEnabled ? playCountdownTone : undefined}
          onFinish={startPick}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-8 z-20 flex justify-center" onPointerDown={(event) => event.stopPropagation()}>
        {isPicked ? (
          <button type="button" onClick={resetPick} className="pointer-events-auto rounded-full bg-indigo-500 px-8 py-3 text-base font-semibold text-white shadow-lg hover:bg-indigo-400">
            Pick again
          </button>
        ) : !pick && autoStartSeconds === 0 && touchCount >= 2 ? (
          <button type="button" onClick={startPick} className="pointer-events-auto rounded-full bg-amber-400 px-8 py-3 text-base font-semibold text-slate-900 shadow-lg hover:bg-amber-300">
            Pick first player
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PickCountdown({ seconds, onTick, onFinish }: { seconds: number; onTick?: () => void; onFinish: () => void }) {
  const [remaining, setRemaining] = useState(seconds);
  const lastTick = useRef<number>();

  useEffect(() => {
    if (!onTick || lastTick.current === remaining) return;
    lastTick.current = remaining;
    onTick();
  }, [onTick, remaining]);

  useEffect(() => {
    const deadline = performance.now() + seconds * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const tick = () => {
      const milliseconds = Math.max(0, deadline - performance.now());
      if (milliseconds === 0) {
        onFinish();
        return;
      }
      const nextRemaining = Math.ceil(milliseconds / 1000);
      setRemaining(nextRemaining);
      timer = setTimeout(tick, milliseconds - (nextRemaining - 1) * 1000);
    };

    timer = setTimeout(tick, 1000);
    return () => clearTimeout(timer);
  }, [onFinish, seconds]);

  return (
    <div className="pointer-events-none absolute inset-0 grid grid-cols-1 grid-rows-1 place-items-center">
      <p role="timer" aria-label="Time until picking" className="text-[min(135cqw,132cqh)] font-black tabular-nums leading-none text-amber-200 [text-shadow:0_3px_16px_#020617,0_0_6px_#020617]">
        {remaining}<span className="sr-only"> seconds</span>
      </p>
    </div>
  );
}
