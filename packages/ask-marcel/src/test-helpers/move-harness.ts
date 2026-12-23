import type { MoveWorkspace } from '../use-cases/move-workspace.ts';
import { createMoveWorkspace } from '../use-cases/move-workspace.ts';
import { createClockFake } from './clock-fake.ts';
import type { DiskFake, DiskFakeSeed } from './disk-fake.ts';
import { createDiskFake } from './disk-fake.ts';
import type { LoggerFake } from './logger-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';

export const WORK = 'C:/work';
export const OLD = `${WORK}/.auto-chef`;
export const NEW = `${WORK}/.marcel`;
export const LOCK = `${WORK}/.marcel-move.lock`;
export const PENDING = 'move-pending.json';
export const NOW = '2026-12-23T08:00:00.000Z';
export const OWN = 100;
export const OTHER = 200;

export const PLUGIN = '---\nkind: script\nrun: bun tools/tickets.ts\noutput: .auto-chef/data/tickets\n---\n';
export const RULE = '---\nkind: rule\nsteps: write\n---\n## Rules\n- Hand over.\n';
export const APPROVED = '{"plugins":[{"name":"rule","files":[{"path":".auto-chef/plugins/rule.md","hash":"aa"}]}]}';
export const WORKSPACE: Readonly<Record<string, string>> = {
  [`${OLD}/memory/folder-rules.md`]: '- The deck is in `.auto-chef/templates/deck.pptx`.',
  [`${OLD}/memory/profile.md`]: 'No path here.',
  [`${OLD}/plugins/tickets.md`]: PLUGIN,
  [`${OLD}/plugins/rule.md`]: RULE,
  [`${OLD}/plugins-off/old.md`]: PLUGIN,
  [`${OLD}/plugins-approved.json`]: APPROVED,
  [`${OLD}/context/abc.md`]: 'See .auto-chef/store/Mailbox/a.md',
  [`${OLD}/writes/2026-12-22T08-00-00Z.json`]: `{"run":"${OLD}/runs/1","apply":null}`,
  [`${OLD}/data/tickets/one.md`]: 'A ticket that names .auto-chef/data.',
  [`${OLD}/store/Mailbox/a.md`]: 'A mail that names .auto-chef/data.',
  [`${OLD}/writes.jsonl`]: '{"note":".auto-chef/x"}',
  [`${WORK}/auto-chef-plan-2026-12-21.md`]: 'The plan of .auto-chef/x',
};

export const moveOn = (
  disk: DiskFake,
  seed: { readonly running?: ReadonlyArray<number>; readonly pid?: number; readonly logger?: LoggerFake; readonly now?: string } = {}
): MoveWorkspace =>
  createMoveWorkspace({
    files: disk.files,
    folders: disk.folders,
    processes: createProcessesFake({}, { running: seed.running ?? [] }),
    clock: createClockFake(seed.now ?? NOW, 0),
    logger: seed.logger ?? createLoggerFake(),
    workspace: WORK,
    fullPath: WORK,
    pid: seed.pid ?? OWN,
  });

// Each path of the workspace before the move, at its new place.
export const pathsAfter = Object.keys(WORKSPACE).map((path) => path.replace(`${OLD}/`, () => `${NEW}/`));
export const BACKUP = `${NEW}/archive/rename-2026-12-23T08-00-00`;
export const PAGE = `${BACKUP}/GO-BACK.md`;
export const NEWS = `${NEW}/moved.json`;
// The answer of a start that left no folder at the old name.
export const DONE = { ok: true, value: { leftBehind: null } } as const;
export const diskWith = (seed: DiskFakeSeed = {}): DiskFake => createDiskFake({ ...seed, texts: { ...WORKSPACE, ...seed.texts } });
export const isUnchanged = (disk: DiskFake): boolean =>
  Object.entries(WORKSPACE).every(([path, text]) => disk.texts.get(path) === text) && disk.texts.keys().every((path) => !path.startsWith(`${NEW}/`));
