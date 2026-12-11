"use client";

import { useEffect, useState } from "react";
import { inspectProject, listDirectory } from "@/lib/client/api";
import type { DirectoryListing, ProjectInfo } from "@/lib/types";
import { Brand, ErrorMessage, Icon, Panel, PrimaryButton, Spinner } from "../ui";

const PROJECT_FILE = /\.(sln|slnx|csproj)$/i;

export function ProjectSelection({ initialPath, onSelected }: { initialPath: string; onSelected: (project: ProjectInfo) => void }) {
  const [path, setPath] = useState(initialPath);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const browser = useDirectoryBrowser(initialPath ? parentOf(initialPath) : undefined);

  const select = async (selected: string) => {
    setPath(selected);
    setError(null);
    setBusy(true);
    try {
      // A directory typed into the field opens it in the browser below.
      if (selected.trim() && !PROJECT_FILE.test(selected.trim())) {
        const listing = await listDirectory(selected).catch(() => null);
        if (listing && samePath(listing.path, selected)) {
          browser.show(listing);
          setBusy(false);
          return;
        }
      }
      onSelected(await inspectProject(selected));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col py-6 sm:py-10">
      <Brand />
      <div className="mx-auto mt-8 flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">Pick a C# solution or project</h1>
          <p className="mt-2 text-zinc-400">
            New and renamed type, method and enum member names in it will be up for review.
          </p>
        </div>

        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void select(path);
          }}
        >
          <label className="sr-only" htmlFor="project-path">
            Absolute path to a .sln, .slnx or .csproj file
          </label>
          <input
            id="project-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="/path/to/MySolution.sln"
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
          />
          <PrimaryButton type="submit" disabled={busy || !path.trim()}>
            {busy ? <Spinner /> : null}
            Continue
          </PrimaryButton>
        </form>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        <FileBrowser browser={browser} onPick={(p) => void select(p)} disabled={busy} />
      </div>
    </div>
  );
}

function parentOf(p: string) {
  const index = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return index > 0 ? p.slice(0, index) : undefined;
}

function samePath(a: string, b: string) {
  const normalize = (p: string) => p.trim().replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
  return normalize(a) === normalize(b);
}

function useDirectoryBrowser(initialDirectory?: string) {
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = (dir?: string) =>
    listDirectory(dir).then(
      (result) => {
        setListing(result);
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );

  useEffect(() => {
    void load(initialDirectory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    listing,
    error,
    loading,
    open(dir?: string) {
      setLoading(true);
      void load(dir);
    },
    show(result: DirectoryListing) {
      setListing(result);
      setError(null);
    },
  };
}

function FileBrowser({
  browser,
  onPick,
  disabled,
}: {
  browser: ReturnType<typeof useDirectoryBrowser>;
  onPick: (path: string) => void;
  disabled: boolean;
}) {
  const { listing, error, loading, open } = browser;

  return (
    <Panel className="flex min-h-[260px] flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2">
        <button
          type="button"
          title="Parent directory"
          aria-label="Parent directory"
          disabled={!listing?.parent || loading}
          onClick={() => listing?.parent && open(listing.parent)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
        >
          <Icon name="up" className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-400" title={listing?.path}>
          {listing?.path ?? "…"}
        </div>
        {loading && <Spinner className="h-3.5 w-3.5 text-zinc-500" />}
        {listing?.roots.map((root) => (
          <button
            key={root}
            type="button"
            onClick={() => open(root)}
            className="rounded-md px-2 py-1 font-mono text-xs text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            title={root}
          >
            {root === "/" ? "/" : root.length <= 4 ? root : <Icon name="home" className="h-3.5 w-3.5" />}
          </button>
        ))}
      </div>
      {error && <div className="px-4 py-3 text-sm text-red-300">{error}</div>}
      <ul className="scroll-panel min-h-0 flex-1 overflow-y-auto p-1.5" aria-label="Directory contents">
        {listing?.entries.length === 0 && <li className="px-3 py-6 text-center text-sm text-zinc-500">No folders or C# solution/project files here.</li>}
        {listing?.entries.map((entry) => (
          <li key={entry.path}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => (entry.type === "directory" ? open(entry.path) : onPick(entry.path))}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm transition hover:bg-zinc-800 ${
                entry.type === "project" ? "font-medium text-sky-300" : "text-zinc-300"
              }`}
            >
              <Icon name={entry.type === "directory" ? "folder" : "file"} className={`h-4 w-4 shrink-0 ${entry.type === "directory" ? "text-zinc-500" : "text-sky-400"}`} />
              <span className="truncate">{entry.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
