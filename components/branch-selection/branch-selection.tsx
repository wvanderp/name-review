"use client";

import { useState } from "react";
import type { BranchInfo, ProjectInfo } from "@/lib/types";
import { Brand, Panel, PrimaryButton, SecondaryButton } from "../ui";

export function BranchSelection({
  project,
  initial,
  onBack,
  onStart,
}: {
  project: ProjectInfo;
  initial: { base: string; target: string } | null;
  onBack: () => void;
  onStart: (baseBranch: string, targetBranch: string) => void;
}) {
  const [base, setBase] = useState(initial?.base ?? project.defaultBase ?? "");
  const [target, setTarget] = useState(initial?.target ?? project.defaultTarget ?? "");
  const same = base !== "" && base === target;

  return (
    <div className="flex flex-1 flex-col py-6 sm:py-10">
      <Brand />
      <div className="mx-auto mt-8 w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">Choose what to compare</h1>
        <p className="mt-2 text-zinc-400">
          Names introduced on the target branch since it diverged from the base branch are reviewed — like a pull request.
        </p>

        <Panel className="mt-8 p-5 sm:p-6">
          <div className="mb-5 text-sm">
            <div className="font-medium text-zinc-100">{project.relativeProjectPath}</div>
            <div className="mt-0.5 truncate font-mono text-xs text-zinc-500" title={project.repositoryRoot}>
              {project.repositoryRoot}
            </div>
          </div>

          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (base && target && !same) onStart(base, target);
            }}
          >
            <BranchSelect id="base-branch" label="Base" hint="Reviewed against" value={base} onChange={setBase} branches={project.branches} />
            <BranchSelect id="target-branch" label="Target" hint="Contains the changes" value={target} onChange={setTarget} branches={project.branches} />

            {same && <p className="text-sm text-amber-300">Base and target are the same branch; pick two different branches.</p>}

            <div className="mt-2 flex items-center justify-between gap-3">
              <SecondaryButton type="button" onClick={onBack}>
                Back
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={!base || !target || same}>
                Start review
              </PrimaryButton>
            </div>
          </form>
        </Panel>

        <p className="mt-4 text-xs text-zinc-500">
          Your working directory is never touched: both revisions are read straight from Git into a temporary folder.
          {project.currentBranch ? ` Currently checked out: ${project.currentBranch}.` : ""}
        </p>
      </div>
    </div>
  );
}

function BranchSelect({
  id,
  label,
  hint,
  value,
  onChange,
  branches,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  branches: BranchInfo[];
}) {
  const local = branches.filter((b) => b.kind === "local");
  const remote = branches.filter((b) => b.kind === "remote");
  return (
    <div className="grid gap-1.5 sm:grid-cols-[8rem_1fr] sm:items-center">
      <label htmlFor={id} className="text-sm">
        <span className="font-medium text-zinc-200">{label}</span>
        <span className="block text-xs text-zinc-500">{hint}</span>
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 font-mono text-sm text-zinc-100 focus:border-sky-400 focus:outline-none"
      >
        {value === "" && <option value="">Select a branch…</option>}
        <optgroup label="Local branches">
          {local.map((b) => (
            <option key={b.name} value={b.name}>
              {b.name}
            </option>
          ))}
        </optgroup>
        {remote.length > 0 && (
          <optgroup label="Remote-tracking branches">
            {remote.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}
