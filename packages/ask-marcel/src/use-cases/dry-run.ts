import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { AskedLine, DryRun } from '../domain/write-batch.ts';
import { argumentsOf, inputOf, readDryRun } from '../domain/write-batch.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';

export const TOOL = 'ask-marcel-office-write';
export const DRY_RUN_LIMIT_MS = 120_000;

type DryRunDeps = { readonly files: Files; readonly processes: Processes; readonly workspace: string };

// Why a dry run did not start or did not end: the caller says which line.
export type DryRunError = { readonly cause: string; readonly message: string };

// Writes the input file of a line in `folder`, then starts its command with `--dry-run`: it changes nothing.
export const dryRunOf = async (deps: DryRunDeps, line: AskedLine, folder: string): Promise<Result<DryRun, DryRunError>> => {
  const input = inputOf(line, folder);
  const saved = input === undefined ? ok(true) : await deps.files.writeText(input.path, input.text);
  if (!saved.ok) return err({ cause: saved.error.kind, message: saved.error.message });
  const command = [TOOL, ...argumentsOf(line, folder), '--dry-run', '--output=json'];
  const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: DRY_RUN_LIMIT_MS, wholeStdout: true });
  return run.ok ? ok(readDryRun(run.value.output)) : err({ cause: run.error.kind, message: run.error.message });
};
