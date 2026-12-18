import type { Batch, LineUndo } from '../domain/batch-file.ts';
import { undoLogLinesOf } from '../domain/undo-line.ts';
import { logLinesOf } from '../domain/write-log.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';

// `.auto-chef/writes.jsonl`: the writes and the undos of the skill, so that `changes` does not read them as changes
// of the owner. A log that cannot be read is not written again: its lines would be lost. The batch file says which
// lines are not in the log, and the next start adds them.

const LOG = 'writes.jsonl';

export type LogDeps = { readonly files: Files; readonly clock: Clock; readonly home: string };

type LogLine = Readonly<Record<string, unknown>>;

// True when the log has the lines. With no line to add, the log is not read.
const append = async (deps: LogDeps, lines: ReadonlyArray<LogLine>): Promise<boolean> => {
  if (lines.length === 0) return true;
  const path = `${deps.home}/${LOG}`;
  const read = await deps.files.readText(path);
  if (!read.ok && read.error.kind !== 'not-found') return false;
  const before = read.ok ? read.value : '';
  const separator = before === '' || before.endsWith('\n') ? '' : '\n';
  const written = await deps.files.writeText(path, before + separator + lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  return written.ok;
};

// The written lines that are not in the log.
export const logWrites = async (deps: LogDeps, batch: Batch): Promise<Batch> => {
  const missing = batch.lines.filter((line) => !line.logged && line.changes.length > 0);
  const lines = missing.flatMap((line) => logLinesOf(line, batch.id, line.writtenAt ?? deps.clock.now().toISOString()));
  if (!(await append(deps, lines))) return batch;
  return { ...batch, lines: batch.lines.map((line) => (missing.includes(line) ? { ...line, logged: true } : line)) };
};

// The items that an undo put back and that are not in the log.
export const logUndos = async (deps: LogDeps, batch: Batch): Promise<Batch> => {
  const missing = batch.lines.filter((line) => line.undo?.logged === false);
  if (
    !(await append(
      deps,
      missing.flatMap((line) => undoLogLinesOf(line, batch.id))
    ))
  )
    return batch;
  const logged = new Map<number, LineUndo>(missing.map((line) => [line.n, { ...(line.undo as LineUndo), logged: true }]));
  return {
    ...batch,
    lines: batch.lines.map((line) => {
      const undo = logged.get(line.n);
      return undo === undefined ? line : { ...line, undo };
    }),
  };
};
