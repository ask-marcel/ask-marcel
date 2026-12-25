import type { ProcessMark } from '../domain/process-start.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { createApplyAlone, createUndoAlone } from '../use-cases/one-write.ts';
import type { Files } from '../use-cases/ports/files.ts';
import type { ProcessError, Processes, ProcessRun } from '../use-cases/ports/processes.ts';
import type { WriteApply } from '../use-cases/write-apply.ts';
import { createWriteApply } from '../use-cases/write-apply.ts';
import type { WriteUndo } from '../use-cases/write-undo.ts';
import { createWriteUndo } from '../use-cases/write-undo.ts';
import { createClockFake } from './clock-fake.ts';
import type { DiskFake, DiskFakeSeed } from './disk-fake.ts';
import { createDiskFake } from './disk-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';

export const NOW = '2026-12-17T09:30:00.000Z';
const WORK = 'C:/work';
export const HOME = `${WORK}/.marcel`;
export const ID = '2026-12-17T09-15-00Z';
export const OTHER_ID = '2026-12-17T09-16-00Z';
export const LOCK = `${HOME}/writes.lock`;
export const OWN = 100;
export const OTHER = 200;
export const batchAt = (id: string): string => `${HOME}/writes/${id}.json`;

export type Line = Readonly<Record<string, unknown>>;

const BASE: Line = { op: null, thread: null, from: null, last: null, messages: [], why: 'A reason.', state: 'planned', before: [null], reason: null };
export const draftOf = (n: number): Line => ({ ...BASE, n, kind: 'calendar', command: 'create-calendar-draft', options: { subject: `Prep-${n}` }, title: `Prep ${n}` });
export const LINES = [draftOf(1), draftOf(2)];
export const DONE_LINES = LINES.map((line, at) => ({ ...line, state: 'done', runId: `run-${at + 1}`, writtenAt: NOW, changes: [], logged: true }));
export const batchText = (id: string, lines: ReadonlyArray<Line>, apply: unknown = null): string => {
  const head = { version: 1, id, run: `${HOME}/runs/2026-12-17T08-00-00Z`, collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z' };
  return JSON.stringify({ ...head, apply, lines });
};

const answerOf = (command: ReadonlyArray<string>): unknown => {
  if (command[1] === 'config') return { ok: true, data: { commands: [{ name: 'create-calendar-draft', state: 'on' }] } };
  if (command[1] === 'undo') return { ok: true, data: { changes: [{ after: {}, status: command.includes('--apply') ? 'undone' : 'will-undo' }] } };
  if (command.includes('--dry-run')) return { ok: true, data: { dryRun: true, changes: [{ action: 'x', target: '/x' }] } };
  return { ok: true, data: { done: 1, runId: `run-${command[2].at(-1)}`, changes: [{ action: 'x', target: '/x', before: {}, after: { eventId: 'E' } }] } };
};

export type Office = { readonly disk: DiskFake; readonly files: Files; readonly processes: Processes; readonly writes: ReadonlyArray<string> };
export type Seed = DiskFakeSeed & { readonly running?: ReadonlyArray<number>; readonly here?: string; readonly starts?: Readonly<Record<number, ProcessMark>> };

// One disk and one Microsoft 365 for all starts. `writes`: each write and each undo that changed something there.
export const officeWith = ({ running = [OWN, OTHER], here, starts, ...seed }: Seed = {}): Office => {
  const disk = createDiskFake({ ...seed, texts: { [batchAt(ID)]: batchText(ID, LINES), ...seed.texts } });
  const writes: string[] = [];
  const run = async (command: ReadonlyArray<string>): Promise<Result<ProcessRun, ProcessError>> => {
    await Bun.sleep(0);
    const isWrite = command[1] === 'undo' ? command.includes('--apply') : command[1] !== 'config' && !command.includes('--dry-run');
    if (isWrite) writes.push(command.slice(1, 3).join(' '));
    return ok({ exitCode: 0, output: JSON.stringify(answerOf(command)) });
  };
  const places = here === undefined ? {} : { placeHere: async () => here };
  const known = starts === undefined ? {} : { startOf: async (pid: number) => starts[pid] };
  const listEntries: Files['listEntries'] = async () =>
    ok(
      disk.texts
        .keys()
        .filter((path) => path.startsWith(`${HOME}/writes/`))
        .map((path) => ({ name: path.slice(HOME.length + 8), isFolder: false, modifiedAt: NOW }))
        .toArray()
    );
  return { disk, files: { ...disk.files, listEntries }, processes: { ...createProcessesFake({}, { running }), run, ...places, ...known }, writes };
};

export const depsOf = ({ disk, files, processes }: Office, pid: number): Parameters<typeof createWriteApply>[0] & Parameters<typeof createApplyAlone>[0] => {
  const clock = createClockFake(NOW, 0);
  return { files, folders: disk.folders, processes, clock, logger: createLoggerFake(), workspace: WORK, home: HOME, store: `${HOME}/store`, pid };
};
export const applyOn = (office: Office, pid = OWN): WriteApply => createApplyAlone(depsOf(office, pid), createWriteApply(depsOf(office, pid)));
export const undoOn = (office: Office, pid = OWN): WriteUndo => createUndoAlone(depsOf(office, pid), createWriteUndo(depsOf(office, pid)));

export const DRAFTS = ['create-calendar-draft --subject=Prep-1', 'create-calendar-draft --subject=Prep-2'];
export const busyWith = (step: string, id: string, pid: number): unknown => ({
  ok: false,
  error: { step, cause: 'busy', message: `a write apply or a write undo of the batch ${id} runs now (process ${pid}). Wait for its end, then start the same command again` },
});
export const lockOf = (fields: Line = {}): string => JSON.stringify({ pid: OTHER, at: NOW, batch: ID, ...fields });
export const locksOf = ({ disk }: Office): ReadonlyArray<string> =>
  disk.texts
    .keys()
    .filter((path) => path.startsWith(LOCK))
    .toArray();
