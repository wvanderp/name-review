"use client";

import { useRef, useState } from "react";
import { resultsText } from "@/lib/client/review";
import type { AnalysisResult } from "@/lib/types";
import type { Decision } from "../review/review-screen";
import { Brand, Icon, Panel, PrimaryButton, SecondaryButton, Warnings } from "../ui";

export function ResultsScreen({ result, decisions, onRestart }: { result: AnalysisResult; decisions: Decision[]; onRestart: () => void }) {
  const rejected = decisions.filter((d) => !d.approved).map((d) => d.symbol);
  const approvedCount = decisions.length - rejected.length;
  const text = resultsText(rejected);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for browsers without clipboard API permissions.
      textArea.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const nothingToReview = result.symbols.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col py-6 sm:py-10">
      <Brand />
      <div className="mx-auto mt-8 flex min-h-0 w-full max-w-2xl flex-1 flex-col">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
          {nothingToReview ? "Nothing to review" : "Review complete"}
        </h1>
        <p className="mt-2 text-zinc-400">
          {nothingToReview ? (
            <>
              No new or renamed classes, records, structs, interfaces, enums, enum members or methods between{" "}
              <span className="font-mono text-zinc-300">{result.baseBranch}</span> and{" "}
              <span className="font-mono text-zinc-300">{result.targetBranch}</span>.
            </>
          ) : rejected.length > 0 ? (
            "Copy the rejected names and hand them to your LLM of choice."
          ) : (
            "Every name was approved."
          )}
        </p>

        {result.warnings.length > 0 && (
          <div className="mt-4">
            <Warnings warnings={result.warnings} />
          </div>
        )}

        <div className="mt-8 grid grid-cols-3 gap-3" data-testid="stats">
          <Stat label="Reviewed" value={decisions.length} tone="text-zinc-100" />
          <Stat label="Approved" value={approvedCount} tone="text-emerald-400" />
          <Stat label="Rejected" value={rejected.length} tone="text-red-400" />
        </div>

        {rejected.length > 0 && (
          <Panel className="mt-6 flex min-h-0 flex-1 flex-col p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-zinc-300">Rejected names</h2>
              <PrimaryButton onClick={() => void copy()} className={copied ? "bg-emerald-400 hover:bg-emerald-400" : ""}>
                <Icon name={copied ? "check" : "copy"} className="h-4 w-4" />
                {copied ? "Copied" : "Copy results"}
              </PrimaryButton>
            </div>
            <label htmlFor="rejected-names" className="sr-only">
              Rejected names
            </label>
            <textarea
              id="rejected-names"
              ref={textArea}
              readOnly
              value={text}
              rows={Math.min(Math.max(rejected.length, 3), 16)}
              spellCheck={false}
              onFocus={(e) => e.currentTarget.select()}
              className="scroll-panel min-h-24 w-full flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-sm leading-relaxed text-zinc-200 focus:border-sky-400 focus:outline-none"
            />
          </Panel>
        )}

        <div className="mt-6 pb-4">
          <SecondaryButton onClick={onRestart}>Start another review</SecondaryButton>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <Panel className="px-4 py-3 text-center">
      <div className={`text-3xl font-semibold tabular-nums ${tone}`} data-testid={`stat-${label.toLowerCase()}`}>
        {value}
      </div>
      <div className="mt-0.5 text-xs tracking-wider text-zinc-500 uppercase">{label}</div>
    </Panel>
  );
}
