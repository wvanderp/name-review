"use client";

import { useEffect, useState } from "react";
import { AnalysisFailure, runAnalysis } from "@/lib/client/api";
import type { AnalysisResult, ProjectInfo } from "@/lib/types";
import { Brand, ErrorMessage, Icon, Panel, SecondaryButton, Spinner, Warnings } from "../ui";

const STEPS = [
  { label: "Reading Git revisions", matches: ["Reading Git"] },
  { label: "Loading C# projects", matches: ["Restoring", "Loading C#"] },
  { label: "Analysing symbols", matches: ["Analysing"] },
  { label: "Preparing review", matches: ["Preparing"] },
];

function stepOf(message: string) {
  const index = STEPS.findIndex((s) => s.matches.some((m) => message.startsWith(m)));
  return index < 0 ? 0 : index;
}

export function AnalysisScreen({
  project,
  baseBranch,
  targetBranch,
  onBack,
  onDone,
}: {
  project: ProjectInfo;
  baseBranch: string;
  targetBranch: string;
  onBack: () => void;
  onDone: (result: AnalysisResult) => void;
}) {
  const [message, setMessage] = useState("Reading Git revisions");
  const [step, setStep] = useState(0);
  const [failure, setFailure] = useState<{ message: string; warnings: string[] } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    runAnalysis(
      { projectPath: project.projectPath, baseBranch, targetBranch },
      (m) => {
        setMessage(m);
        setStep((current) => Math.max(current, stepOf(m)));
      },
      controller.signal,
    )
      .then(onDone)
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setFailure({ message: e instanceof Error ? e.message : String(e), warnings: e instanceof AnalysisFailure ? e.warnings : [] });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-1 flex-col py-6 sm:py-10">
      <Brand />
      <div className="mx-auto mt-16 w-full max-w-md">
        <Panel className="p-6">
          <div className="mb-5 text-sm text-zinc-400">
            <span className="font-mono text-zinc-200">{targetBranch}</span> compared with{" "}
            <span className="font-mono text-zinc-200">{baseBranch}</span>
          </div>
          <ol className="space-y-3" aria-live="polite">
            {STEPS.map((s, i) => {
              const state = failure && i === step ? "failed" : i < step ? "done" : i === step ? "active" : "pending";
              return (
                <li key={s.label} className="flex items-center gap-3 text-sm">
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                      state === "done"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : state === "active"
                          ? "bg-sky-500/20 text-sky-300"
                          : state === "failed"
                            ? "bg-red-500/20 text-red-300"
                            : "bg-zinc-800 text-zinc-600"
                    }`}
                  >
                    {state === "done" ? (
                      <Icon name="check" className="h-3.5 w-3.5" />
                    ) : state === "active" ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : state === "failed" ? (
                      <Icon name="x" className="h-3.5 w-3.5" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    )}
                  </span>
                  <span className={state === "pending" ? "text-zinc-500" : "text-zinc-100"}>{s.label}</span>
                </li>
              );
            })}
          </ol>
          {!failure && <p className="mt-5 text-xs text-zinc-500">{message}…</p>}
        </Panel>

        {failure && (
          <div className="mt-6 space-y-4">
            <ErrorMessage>
              <div className="font-semibold">Analysis failed</div>
              <div className="mt-1">{failure.message}</div>
            </ErrorMessage>
            <Warnings warnings={failure.warnings} />
            <SecondaryButton onClick={onBack}>Back to branch selection</SecondaryButton>
          </div>
        )}
      </div>
    </div>
  );
}
