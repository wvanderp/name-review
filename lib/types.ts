// Shared data contract between the Roslyn analyzer, the Next.js backend and the frontend.

export type SymbolKind =
  | "class"
  | "record"
  | "recordStruct"
  | "struct"
  | "interface"
  | "enum"
  | "enumMember"
  | "method";

export interface ReviewSymbol {
  id: string;
  kind: SymbolKind;
  name: string;
  displayName: string;
  qualifiedName: string;

  namespace: string;
  containingType?: string;
  accessibility?: string;
  explicitInterface?: string;

  changeKind: "added" | "renamed";
  previousName?: string;
  previousQualifiedName?: string;

  filePath: string;
  previousFilePath?: string;
  lineNumber: number;
  startLine: number;
  endLine: number;
  otherFilePaths?: string[];

  signature?: string;
  sourceCode?: string;
  documentation?: string;
  gitDiff?: string;

  returnType?: string;
  parameters?: string[];
  genericParameters?: string[];
  attributes?: string[];
  modifiers?: string[];
  interfaces?: string[];
  baseType?: string;
  siblingMembers?: string[];
  members?: string[];
}

export interface AnalysisStats {
  baseFiles: number;
  targetFiles: number;
  changedFiles: number;
  baseDeclarations: number;
  targetDeclarations: number;
  semanticAnalysis: boolean;
  projects: string[];
}

export interface AnalysisResult {
  repositoryRoot: string;
  projectPath: string;

  baseBranch: string;
  targetBranch: string;

  baseCommit: string;
  mergeBaseCommit: string;
  targetCommit: string;

  symbols: ReviewSymbol[];
  warnings: string[];
  stats: AnalysisStats;
}

export interface BranchInfo {
  name: string;
  kind: "local" | "remote";
  commit: string;
}

export interface ProjectInfo {
  projectPath: string;
  relativeProjectPath: string;
  repositoryRoot: string;
  branches: BranchInfo[];
  currentBranch: string | null;
  defaultBase: string | null;
  defaultTarget: string | null;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  type: "directory" | "project";
}

export interface DirectoryListing {
  path: string;
  parent: string | null;
  entries: DirectoryEntry[];
  roots: string[];
}

/** Messages streamed (as NDJSON) by POST /api/analyze. */
export type AnalysisEvent =
  | { type: "status"; message: string }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; message: string; warnings?: string[] };
