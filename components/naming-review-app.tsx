"use client";

import { useCallback, useState } from "react";
import type { AnalysisResult, ProjectInfo, ReviewSymbol } from "@/lib/types";
import { AnalysisScreen } from "./analysis/analysis-screen";
import { BranchSelection } from "./branch-selection/branch-selection";
import { ProjectSelection } from "./project-selection/project-selection";
import { ResultsScreen } from "./results/results-screen";
import { ReviewScreen, type Decision } from "./review/review-screen";
import { shuffle } from "@/lib/client/review";

type Screen =
  | { name: "project" }
  | { name: "branches"; project: ProjectInfo }
  | { name: "analysis"; project: ProjectInfo; baseBranch: string; targetBranch: string }
  | { name: "review"; project: ProjectInfo; result: AnalysisResult; queue: ReviewSymbol[] }
  | { name: "results"; project: ProjectInfo; result: AnalysisResult; decisions: Decision[] };

/**
 * Top-level screen flow. All state is transient: refreshing the page discards the session.
 */
export function NamingReviewApp() {
  const [screen, setScreen] = useState<Screen>({ name: "project" });
  const [lastProjectPath, setLastProjectPath] = useState("");
  const [branchChoice, setBranchChoice] = useState<{ base: string; target: string } | null>(null);

  const onAnalysed = useCallback((project: ProjectInfo, result: AnalysisResult) => {
    if (result.symbols.length === 0) {
      setScreen({ name: "results", project, result, decisions: [] });
    } else {
      // Shuffle once per review session.
      setScreen({ name: "review", project, result, queue: shuffle(result.symbols) });
    }
  }, []);

  return (
    <main className="mx-auto flex h-dvh max-w-6xl flex-col px-4 sm:px-6">
      {screen.name === "project" && (
        <ProjectSelection
          initialPath={lastProjectPath}
          onSelected={(project) => {
            setLastProjectPath(project.projectPath);
            setBranchChoice(null);
            setScreen({ name: "branches", project });
          }}
        />
      )}

      {screen.name === "branches" && (
        <BranchSelection
          project={screen.project}
          initial={branchChoice}
          onBack={() => setScreen({ name: "project" })}
          onStart={(baseBranch, targetBranch) => {
            setBranchChoice({ base: baseBranch, target: targetBranch });
            setScreen({ name: "analysis", project: screen.project, baseBranch, targetBranch });
          }}
        />
      )}

      {screen.name === "analysis" && (
        <AnalysisScreen
          project={screen.project}
          baseBranch={screen.baseBranch}
          targetBranch={screen.targetBranch}
          onBack={() => setScreen({ name: "branches", project: screen.project })}
          onDone={(result) => onAnalysed(screen.project, result)}
        />
      )}

      {screen.name === "review" && (
        <ReviewScreen
          result={screen.result}
          queue={screen.queue}
          onFinished={(decisions) => setScreen({ name: "results", project: screen.project, result: screen.result, decisions })}
        />
      )}

      {screen.name === "results" && (
        <ResultsScreen
          result={screen.result}
          decisions={screen.decisions}
          onRestart={() => setScreen({ name: "branches", project: screen.project })}
        />
      )}
    </main>
  );
}
