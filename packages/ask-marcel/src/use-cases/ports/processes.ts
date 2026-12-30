import type { ProcessMark } from '../../domain/process-start.ts';
import type { Result } from '../../domain/result.ts';

// A program that ended, whatever its exit code: the caller decides which codes are a success.
export type ProcessRun = { readonly exitCode: number; readonly output: string };

// `output`: only after a stop at the time limit, the end of what the program printed until then.
export type ProcessError = { readonly kind: 'not-started' | 'timed-out'; readonly message: string; readonly output?: string };

export type ProcessOptions = {
  readonly cwd: string;
  readonly timeoutMs: number;
  // True: `output` is all of stdout, with nothing of stderr, for a program that prints one JSON document.
  // Else `output` is the end of the two, for the reason of a failure.
  readonly wholeStdout?: boolean;
};

// Starts a program with its arguments as a list, never through a shell, and stops it at the time limit.
export type Processes = {
  readonly run: (command: ReadonlyArray<string>, options: ProcessOptions) => Promise<Result<ProcessRun, ProcessError>>;
  // Starts a program that goes on after this one ends, with no window and no output kept, and gives its process id.
  // The program sets its own time limit.
  readonly start: (command: ReadonlyArray<string>, options: { readonly cwd: string }) => Result<number, ProcessError>;
  // Is there a process with this id? A process id can name another program after a restart: the caller also looks at the time.
  readonly isRunning: (pid: number) => boolean;
  // Where the process ids of this program count. Undefined: not known.
  readonly placeHere?: () => Promise<string | undefined>;
  // Which process has this id now, in the form of the lock of the store (`process-start.ts`). Undefined: not known.
  readonly startOf?: (pid: number) => Promise<ProcessMark | undefined>;
};
