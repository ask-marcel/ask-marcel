import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ApprovalDeps } from './approve-plugins.ts';
import { createApprovedPlugins, createApprovePlugins } from './approve-plugins.ts';
import { createListPlugins } from './list-plugins.ts';

const [PROGRAM, START, FOLDER, APPROVALS] = ['/skills/bin/ask-marcel', '/skills/bin/ask-marcel.js', '/work/.marcel/plugins', '/work/.marcel/plugins-approved.json'];
const PLUGIN = `---\nkind: script\nrun: ${PROGRAM} tool ask-marcel-office-read list-planner-plans\noutput: data\n---\n## Read\n- Read all.\n`;
type Disk = Readonly<Record<string, string>>;
const NORMAL: Disk = { [PROGRAM]: 'program' };
const FOR_BUN: Disk = { [PROGRAM]: 'launcher', [START]: 'start' };

// The files that wait after the owner said yes with the `before` files on the disk, and the program is now `own`.
const waitingAfter = async (before: Disk, after: Disk, own: ReadonlyArray<string>): Promise<unknown> => {
  const depsOn = (disk: Disk, approvals: Disk, ownProgram: ReadonlyArray<string>): ApprovalDeps & { readonly files: ReturnType<typeof createFilesFake> } => {
    const texts = { ...disk, [`${FOLDER}/boards.md`]: PLUGIN };
    const [files, logger] = [createFilesFake({ folders: { [FOLDER]: ['boards.md'] }, texts: { ...texts, ...approvals } }), createLoggerFake()];
    const [listAll, hashes] = [createListPlugins({ files, logger, pluginsFolder: FOLDER }), createFileHashesFake(texts)];
    return { files, logger, listAll, hashes, clock: createClockFake('2026-12-29T08:00:00.000Z', 0), workspace: '/work', approvalsFile: APPROVALS, ownProgram };
  };
  const first = depsOn(before, {}, []);
  await createApprovePlugins(first)(['boards']);
  const list = await createApprovedPlugins(depsOn(after, { [APPROVALS]: first.files.written[APPROVALS] ?? '' }, own))();
  return list.ok && (list.value.waiting ?? []).flatMap(({ files }) => files);
};

describe('a plugin that starts Ask Marcel, after a change between the normal zip and the zip for Bun', () => {
  it('stays on in both directions', async () => {
    expect(await waitingAfter(NORMAL, FOR_BUN, [START, PROGRAM])).toEqual([]);
    expect(await waitingAfter(FOR_BUN, NORMAL, [PROGRAM])).toEqual([]);
  });

  it('waits when the new file beside our program is not ours', async () => {
    expect(await waitingAfter(NORMAL, { ...FOR_BUN, [START]: 'another' }, ['/other/ask-marcel.js', PROGRAM])).toEqual([START]);
  });

  it('waits when the program itself is not ours, whatever its name is', async () => {
    expect(await waitingAfter(NORMAL, { [PROGRAM]: 'another', [START]: 'start' }, [START])).toEqual([PROGRAM, START]);
    expect(await waitingAfter(FOR_BUN, { [PROGRAM]: 'another' }, ['/other/ask-marcel'])).toEqual([PROGRAM, START]);
  });

  it('waits when a file that is not the start file of our program is new or gone', async () => {
    const other = { '/work/package.json': '{}' };

    expect(await waitingAfter(NORMAL, { ...FOR_BUN, ...other }, [START, PROGRAM])).toEqual(['package.json']);
    expect(await waitingAfter({ ...FOR_BUN, ...other }, NORMAL, [PROGRAM])).toEqual(['package.json']);
  });

  it('waits when another file beside our program is gone, also one with an end of three letters', async () => {
    // The command names the program with no end, so the yes covers `ask-marcel.py` too.
    expect(await waitingAfter({ ...NORMAL, '/skills/bin/ask-marcel.py': 'x' }, NORMAL, [PROGRAM])).toEqual(['/skills/bin/ask-marcel.py']);
  });

  it('waits when the yes did not cover our program: on Windows the command itself changes', async () => {
    const windows = { '/skills/bin/ask-marcel.exe': 'program' };

    expect(await waitingAfter(windows, FOR_BUN, [START, PROGRAM])).toEqual([PROGRAM, START, '/skills/bin/ask-marcel.exe']);
    expect(await waitingAfter({}, FOR_BUN, [START, PROGRAM])).toEqual([PROGRAM, START]);
  });
});
