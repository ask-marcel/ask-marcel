import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ApprovalDeps } from './approve-plugins.ts';
import { createApprovedPlugins, createApprovePlugins } from './approve-plugins.ts';
import type { PluginList } from './list-plugins.ts';
import { createListPlugins } from './list-plugins.ts';

// A plugin that starts Ask Marcel itself: an update of the skill puts another program at the same path.
const [FOLDER, APPROVALS] = ['/work/.marcel/plugins', '/work/.marcel/plugins-approved.json'];
const PROGRAM = '/skills/ask-marcel/bin/ask-marcel';
const PLUGIN = `---\nkind: script\nrun: ${PROGRAM} tool ask-marcel-office-read list-planner-plans\noutput: data\n---\n## Read\n- Read all.\n`;
const BEFORE: Readonly<Record<string, string>> = { [`${FOLDER}/boards.md`]: PLUGIN, [PROGRAM]: 'program 1' };

type Now = { readonly disk?: Readonly<Record<string, string>>; readonly ownProgram?: string };

const depsOn = (disk: Readonly<Record<string, string>>, approvals: string | undefined, ownProgram: string | undefined): ApprovalDeps & { readonly files: FilesFake } => {
  const files = createFilesFake({ folders: { [FOLDER]: ['boards.md'] }, texts: { ...disk, ...(approvals !== undefined && { [APPROVALS]: approvals }) } });
  const logger = createLoggerFake();
  const listAll = createListPlugins({ files, logger, pluginsFolder: FOLDER });
  const hashes = createFileHashesFake(disk);
  return {
    files,
    hashes,
    clock: createClockFake('2026-12-28T08:00:00.000Z', 0),
    logger,
    workspace: '/work',
    approvalsFile: APPROVALS,
    listAll,
    ...(ownProgram !== undefined && { ownProgram }),
  };
};

// The owner said yes with the first program. The list that a later command sees, when the disk is as `now` says.
const listAfterYes = async ({ disk = {}, ownProgram = PROGRAM }: Now): Promise<PluginList> => {
  const first = depsOn(BEFORE, undefined, PROGRAM);
  await createApprovePlugins(first)(['boards']);
  const list = await createApprovedPlugins(depsOn({ ...BEFORE, ...disk }, first.files.written[APPROVALS], ownProgram))();
  if (!list.ok) throw new Error(list.error.message);
  return list.value;
};
const waitingFiles = ({ waiting }: PluginList): unknown => (waiting ?? []).map(({ why, files }) => ({ why, files }));

// How many times the list of plugins reads the program that runs now.
const readsWith = async (disk: Readonly<Record<string, string>>, isApproved: boolean, own?: string): Promise<number> => {
  const first = depsOn(BEFORE, undefined, undefined);
  if (isApproved) await createApprovePlugins(first)(['boards']);
  const deps = depsOn({ ...BEFORE, ...disk, '/own': 'program 2' }, first.files.written[APPROVALS], own);
  // With no program named, a read of `undefined` counts too.
  const paths: Array<string | undefined> = [];
  const hashOf = async (path: string): ReturnType<typeof deps.hashes.hashOf> => {
    paths.push(path);
    return deps.hashes.hashOf(path);
  };
  await createApprovedPlugins({ ...deps, hashes: { hashOf } })();
  return paths.filter((path) => path === '/own' || path === undefined).length;
};

describe('a plugin that starts Ask Marcel, after an update of Ask Marcel', () => {
  it('stays on: the changed file is the program that runs now', async () => {
    const list = await listAfterYes({ disk: { [PROGRAM]: 'program 2' } });

    expect(list.plugins.map(({ name }): string => name)).toEqual(['boards']);
    expect(list.waiting).toEqual([]);
  });

  it('waits for a new yes when its own file changed too, and names only that file', async () => {
    const list = await listAfterYes({ disk: { [PROGRAM]: 'program 2', [`${FOLDER}/boards.md`]: `${PLUGIN}- Another rule.\n` } });

    expect(list.plugins).toEqual([]);
    expect(waitingFiles(list)).toEqual([{ why: 'changed', files: ['.marcel/plugins/boards.md'] }]);
  });

  it('waits when the changed program is not the one that runs now, or when nothing says which one runs', async () => {
    const other = { '/other/ask-marcel': 'program 3' };
    const strange = await listAfterYes({ disk: { [PROGRAM]: 'program 2', ...other }, ownProgram: '/other/ask-marcel' });
    const unknown = await listAfterYes({ disk: { [PROGRAM]: 'program 2' }, ownProgram: '/not/there' });

    expect(waitingFiles(strange)).toEqual([{ why: 'changed', files: [PROGRAM] }]);
    expect(waitingFiles(unknown)).toEqual([{ why: 'changed', files: [PROGRAM] }]);
  });

  it('waits for a program that the yes did not cover, also when it is a copy of the one that runs now', async () => {
    const list = await listAfterYes({ disk: { [`${PROGRAM}.sh`]: 'program 1' } });

    expect(waitingFiles(list)).toEqual([{ why: 'changed', files: [`${PROGRAM}.sh`] }]);
  });

  it('waits when the program went away', async () => {
    const first = depsOn(BEFORE, undefined, PROGRAM);
    await createApprovePlugins(first)(['boards']);
    const disk = { [`${FOLDER}/boards.md`]: PLUGIN, '/other/ask-marcel': 'program 2' };
    const list = await createApprovedPlugins(depsOn(disk, first.files.written[APPROVALS], '/other/ask-marcel'))();

    expect(list.ok && waitingFiles(list.value)).toEqual([{ why: 'changed', files: [PROGRAM] }]);
  });

  it('stays on also beside a new plugin, which waits', async () => {
    const first = depsOn(BEFORE, undefined, PROGRAM);
    await createApprovePlugins(first)(['boards']);
    const text = '---\nkind: agent\n---\n## Collect\n- List the notes.\n';
    const deps = depsOn({ ...BEFORE, [PROGRAM]: 'program 2', [`${FOLDER}/notes.md`]: text }, first.files.written[APPROVALS], PROGRAM);
    const files = { ...deps.files, listFileNames: async () => ok(['boards.md', 'notes.md']) };
    const listAll = createListPlugins({ files, logger: deps.logger, pluginsFolder: FOLDER });
    const list = await createApprovedPlugins({ ...deps, listAll })();

    expect(list.ok && [list.value.plugins.map(({ name }): string => name), waitingFiles(list.value)]).toEqual([['boards'], [{ why: 'new', files: ['.marcel/plugins/notes.md'] }]]);
  });

  it('reads the large program that runs now only when a plugin changed, and only when there is one', async () => {
    expect(await readsWith({}, true, '/own')).toBe(0);
    expect(await readsWith({}, false, '/own')).toBe(0);
    expect(await readsWith({ [PROGRAM]: 'program 2' }, true)).toBe(0);
    expect(await readsWith({ [PROGRAM]: 'program 2' }, true, '/own')).toBe(1);
  });
});
