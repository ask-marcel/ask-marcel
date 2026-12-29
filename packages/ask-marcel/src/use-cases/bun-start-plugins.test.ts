import { expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ApprovePlugins } from './approve-plugins.ts';
import { createApprovedPlugins, createApprovePlugins } from './approve-plugins.ts';
import type { ListPlugins } from './list-plugins.ts';
import { createListPlugins } from './list-plugins.ts';

// The package for Bun has a start file for a person beside the file that Bun runs. A plugin can name either.
const [LAUNCHER, START, FOLDER, APPROVALS] = ['/skills/bin/ask-marcel', '/skills/bin/ask-marcel.js', '/work/.marcel/plugins', '/work/.marcel/plugins-approved.json'];
const OTHER = '/work/tools/x';
const pluginOf = (program: string): string => `---\nkind: script\nrun: ${program} tool ask-marcel-office-read list-planner-plans\noutput: data\n---\n## Read\n- Read all.\n`;

// The names of the plugins that are on after an update of Ask Marcel, for a yes from before it.
const onAfterUpdate = async (program: string, after: Readonly<Record<string, string>>): Promise<ReadonlyArray<string>> => {
  const before = { [`${FOLDER}/boards.md`]: pluginOf(program), [LAUNCHER]: 'launcher 1', [START]: 'start 1', [OTHER]: 'other 1' };
  type Commands = { readonly files: FilesFake; readonly approve: ApprovePlugins; readonly list: ListPlugins };
  const commandsOn = (disk: Readonly<Record<string, string>>, approvals: Readonly<Record<string, string>>): Commands => {
    const files = createFilesFake({ folders: { [FOLDER]: ['boards.md'] }, texts: { ...disk, ...approvals } });
    const logger = createLoggerFake();
    const listAll = createListPlugins({ files, logger, pluginsFolder: FOLDER });
    const own = { ownProgram: START, startFiles: [LAUNCHER, '/skills/bin/not-there'] };
    const deps = {
      files,
      logger,
      listAll,
      hashes: createFileHashesFake(disk),
      clock: createClockFake('2026-12-29T08:00:00.000Z', 0),
      workspace: '/work',
      approvalsFile: APPROVALS,
      ...own,
    };
    return { files, approve: createApprovePlugins(deps), list: createApprovedPlugins(deps) };
  };
  const first = commandsOn(before, {});
  await first.approve(['boards']);
  const list = await commandsOn({ ...before, ...after }, { [APPROVALS]: first.files.written[APPROVALS] ?? '' }).list();
  if (!list.ok) throw new Error(list.error.message);
  return list.value.plugins.map(({ name }): string => name);
};

it('a plugin that starts Ask Marcel with Bun stays on after an update, whichever of our start files it names', async () => {
  for (const program of [LAUNCHER, START]) expect(await onAfterUpdate(program, { [LAUNCHER]: 'launcher 2', [START]: 'start 2' })).toEqual(['boards']);
});

it('and waits when its program is another one, and that one changed', async () => {
  expect(await onAfterUpdate(OTHER, { [OTHER]: 'other 2' })).toEqual([]);
});
