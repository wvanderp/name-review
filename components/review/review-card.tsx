"use client";

import { animate, motion, useIsPresent, useMotionValue, useTransform, type Variants } from "motion/react";
import { useId, useState, type Ref } from "react";
import { kindLabel, namePrefix, nameWithSuffix } from "@/lib/client/review";
import type { ReviewSymbol } from "@/lib/types";
import { Icon } from "../ui";
import { CardDetails } from "./card-details";

/** Horizontal distance (px, including flick velocity) that counts as a swipe decision. */
const SWIPE_THRESHOLD = 130;

const variants: Variants = {
  enter: { opacity: 0, scale: 0.94, y: 18 },
  center: { opacity: 1, scale: 1, y: 0, transition: { type: "spring", stiffness: 420, damping: 32 } },
  exit: (direction: number) => ({
    x: direction * 760,
    rotate: direction * 18,
    opacity: 0,
    transition: { duration: 0.32, ease: [0.32, 0, 0.67, 0] },
  }),
};

export function ReviewCard({
  ref,
  symbol,
  direction,
  onDecide,
}: {
  ref?: Ref<HTMLElement>;
  symbol: ReviewSymbol;
  direction: 1 | -1;
  onDecide: (approved: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const present = useIsPresent();
  const detailsId = useId();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-320, 0, 320], [-14, 0, 14]);
  const approveOpacity = useTransform(x, [24, 130], [0, 1]);
  const rejectOpacity = useTransform(x, [-130, -24], [1, 0]);

  return (
    <motion.article
      ref={ref}
      data-testid="review-card"
      data-exiting={present ? undefined : "true"}
      aria-hidden={present ? undefined : true}
      aria-label={`${kindLabel(symbol)} ${symbol.displayName}`}
      className={`relative z-10 flex min-h-0 w-full cursor-grab touch-pan-y flex-col active:cursor-grabbing ${present ? "" : "pointer-events-none"}`}
      style={{ x, rotate }}
      variants={variants}
      custom={direction}
      initial="enter"
      animate="center"
      exit="exit"
      drag={present ? "x" : false}
      dragDirectionLock
      dragMomentum={false}
      onDragEnd={(_, info) => {
        const travel = info.offset.x + info.velocity.x * 0.15;
        if (travel > SWIPE_THRESHOLD) onDecide(true);
        else if (travel < -SWIPE_THRESHOLD) onDecide(false);
        else animate(x, 0, { type: "spring", stiffness: 500, damping: 34 });
      }}
    >
      <div className="relative flex min-h-0 flex-col overflow-hidden rounded-3xl border border-zinc-700/70 bg-gradient-to-b from-zinc-900 to-zinc-950 shadow-2xl shadow-black/60">
        <motion.div
          aria-hidden
          style={{ opacity: approveOpacity }}
          className="pointer-events-none absolute top-6 left-6 z-10 -rotate-12 rounded-lg border-[3px] border-emerald-400 px-3 py-1 text-lg font-black tracking-widest text-emerald-400"
        >
          APPROVE
        </motion.div>
        <motion.div
          aria-hidden
          style={{ opacity: rejectOpacity }}
          className="pointer-events-none absolute top-6 right-6 z-10 rotate-12 rounded-lg border-[3px] border-red-400 px-3 py-1 text-lg font-black tracking-widest text-red-400"
        >
          REJECT
        </motion.div>

        <div className="shrink-0 px-6 pt-10 pb-4 text-center select-none sm:px-10 sm:pt-12">
          <div className="text-xs font-semibold tracking-[0.18em] text-sky-300/80 uppercase" data-testid="card-kind">
            {kindLabel(symbol)}
          </div>
          <h2 className="mt-4 font-mono break-words" data-testid="card-name">
            {namePrefix(symbol) && <span className="block text-lg text-zinc-500 sm:text-xl">{namePrefix(symbol)}</span>}
            <span className="block text-3xl leading-tight font-semibold text-zinc-50 sm:text-4xl">{nameWithSuffix(symbol)}</span>
          </h2>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            onPointerDown={(e) => e.stopPropagation()}
            aria-expanded={expanded}
            aria-controls={detailsId}
            aria-label={expanded ? "Hide context" : "Show context"}
            title={expanded ? "Hide context" : "Show context"}
            className="mx-auto mt-6 grid h-9 w-9 place-items-center rounded-full text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
          >
            <Icon name="chevron" className={`h-5 w-5 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
          </button>
        </div>

        {expanded && (
          <motion.div
            id={detailsId}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="scroll-panel min-h-0 flex-1 cursor-auto overflow-y-auto border-t border-zinc-800 px-5 py-5 sm:px-8"
            data-testid="card-details"
          >
            <CardDetails symbol={symbol} />
          </motion.div>
        )}
      </div>
    </motion.article>
  );
}
