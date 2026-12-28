import { describe, expect, it } from 'bun:test';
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

describe('a plugin that starts Ask Marcel, after an update of Ask Marcel', () => {
  it('stays on: the changed file is the program that runs now', async () => {
    const list = await listAfterYes({ disk: { [PROGRAM]: 'program 2' } });

    expect(list.plugins.map(({ name }) => String(name))).toEqual(['boards']);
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
});
