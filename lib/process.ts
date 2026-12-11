import { spawn } from "node:child_process";

export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  signal?: AbortSignal;
  onStderrLine?: (line: string) => void;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export class ProcessError extends Error {
  constructor(
    message: string,
    public readonly result?: RunResult,
  ) {
    super(message);
  }
}

/**
 * Runs a subprocess with an explicit argument array (never through a shell).
 * Resolves with the exit code; rejects only when the process cannot be started,
 * times out or is aborted.
 */
export function run(command: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout: Buffer[] = [];
    let stderr = "";
    let stderrBuffer = "";
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      fn();
    };

    const kill = () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    };

    const onAbort = () => {
      kill();
      finish(() => reject(new ProcessError(`${command} was cancelled`)));
    };

    const timer = options.timeoutMs
      ? setTimeout(() => {
          kill();
          finish(() => reject(new ProcessError(`${command} timed out after ${Math.round(options.timeoutMs! / 1000)}s`)));
        }, options.timeoutMs)
      : undefined;

    if (options.signal) {
      if (options.signal.aborted) {
        onAbort();
        return;
      }
      options.signal.addEventListener("abort", onAbort);
    }

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      if (options.onStderrLine) {
        stderrBuffer += text;
        const lines = stderrBuffer.split(/\r?\n/);
        stderrBuffer = lines.pop() ?? "";
        for (const line of lines) options.onStderrLine(line);
      }
    });

    child.on("error", (error: NodeJS.ErrnoException) => {
      finish(() =>
        reject(
          new ProcessError(
            error.code === "ENOENT" ? `Could not find '${command}'. Is it installed and on the PATH?` : error.message,
          ),
        ),
      );
    });

    child.on("close", (code) => {
      if (options.onStderrLine && stderrBuffer) options.onStderrLine(stderrBuffer);
      finish(() => resolve({ code: code ?? -1, stdout: Buffer.concat(stdout).toString("utf8"), stderr }));
    });
  });
}
