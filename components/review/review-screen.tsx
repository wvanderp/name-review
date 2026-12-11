"use client";

import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalysisResult, ReviewSymbol } from "@/lib/types";
import { Brand, Icon, Warnings } from "../ui";
import { ReviewCard } from "./review-card";

export interface Decision {
  symbol: ReviewSymbol;
  approved: boolean;
}

/** How long a card is locked after a decision, so a double press cannot decide twice. */
const TRANSITION_LOCK_MS = 260;

export function ReviewScreen({
  result,
  queue,
  onFinished,
}: {
  result: AnalysisResult;
  queue: ReviewSymbol[];
  onFinished: (decisions: Decision[]) => void;
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const decisions = useRef<Decision[]>([]);
  const locked = useRef(false);
  const [ready, setReady] = useState(false);

  const current = queue[index];
  const done = index >= queue.length;

  const decide = useCallback(
    (approved: boolean) => {
      const symbol = queue[index];
      if (locked.current || !symbol) return;
      locked.current = true;
      setReady(false);
      decisions.current = [...decisions.current, { symbol, approved }];
      setDirection(approved ? 1 : -1);
      setIndex(index + 1);
    },
    [index, queue],
  );

  useEffect(() => {
    if (done) {
      const timer = setTimeout(() => onFinished(decisions.current), 320);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      locked.current = false;
      setReady(true);
    }, TRANSITION_LOCK_MS);
    return () => clearTimeout(timer);
  }, [index, done, onFinished]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        decide(false);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        decide(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [decide]);

  const position = Math.min(index + 1, queue.length);

  return (
    <div className="flex min-h-0 flex-1 flex-col py-4 sm:py-6">
      <header className="flex items-center justify-between gap-4">
        <Brand />
        <div className="text-right">
          <div className="font-mono text-sm text-zinc-300 tabular-nums" aria-label="Review progress" data-testid="progress">
            {position} / {queue.length}
          </div>
        </div>
      </header>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-zinc-800">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-400 transition-all duration-300" style={{ width: `${(index / queue.length) * 100}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-500">
        <span className="truncate">
          <span className="font-mono">{result.targetBranch}</span> vs <span className="font-mono">{result.baseBranch}</span> · {result.projectPath}
        </span>
      </div>
      {result.warnings.length > 0 && (
        <div className="mt-3">
          <Warnings warnings={result.warnings} />
        </div>
      )}

      {/* Card stack and controls, vertically centred; an expanded card grows until the controls would be pushed off screen. */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center pt-6">
        <div className="relative flex min-h-0 w-full max-w-2xl flex-col" data-testid="card-stack" data-ready={ready}>
          {queue.length - index > 1 && <div aria-hidden className="absolute inset-x-5 top-3 -bottom-3 rounded-3xl border border-zinc-800 bg-zinc-900/50" />}
          {queue.length - index > 2 && <div aria-hidden className="absolute inset-x-10 top-6 -bottom-6 rounded-3xl border border-zinc-800/60 bg-zinc-900/25" />}
          <AnimatePresence mode="popLayout" custom={direction} initial={false}>
            {current && <ReviewCard key={current.id} symbol={current} direction={direction} onDecide={decide} />}
          </AnimatePresence>
          {done && <div className="py-16 text-center text-sm text-zinc-500">All done</div>}
        </div>

        {/* Decision controls stay reachable regardless of card size */}
        <div className="flex shrink-0 items-center justify-center gap-10 pt-10 pb-2">
          <DecisionButton kind="reject" disabled={done} onClick={() => decide(false)} />
          <DecisionButton kind="approve" disabled={done} onClick={() => decide(true)} />
        </div>
      </div>
      <p className="pb-1 text-center text-xs text-zinc-600">
        Swipe or use <kbd className="rounded border border-zinc-700 px-1 font-mono">←</kbd> reject ·{" "}
        <kbd className="rounded border border-zinc-700 px-1 font-mono">→</kbd> approve
      </p>
    </div>
  );
}

function DecisionButton({ kind, disabled, onClick }: { kind: "approve" | "reject"; disabled: boolean; onClick: () => void }) {
  const approve = kind === "approve";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={approve ? "Approve name" : "Reject name"}
      title={approve ? "Approve (→)" : "Reject (←)"}
      className={`group grid h-16 w-16 place-items-center rounded-full border-2 transition active:scale-90 disabled:opacity-30 ${
        approve
          ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-zinc-950"
          : "border-red-500/60 bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-zinc-950"
      }`}
    >
      <Icon name={approve ? "check" : "x"} className="h-7 w-7" />
    </button>
  );
}
