import { describe, expect, it } from 'bun:test';
import { hashOfText } from '../domain/plugin-draft.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ApprovePlugins } from './approve-plugins.ts';
import { createApprovedPlugins, createApprovePlugins } from './approve-plugins.ts';
import type { FileHashes } from './ports/file-hashes.ts';
import type { ListPlugins, PluginList } from './list-plugins.ts';
import { createListPlugins } from './list-plugins.ts';
import type { CatalogRow } from './plugin-catalog.ts';
import { createListCatalog } from './plugin-catalog.ts';
import type { ApproveShown, PluginDraft, RefuseShown } from './plugin-draft.ts';
import { createApproveShown, createPluginDraft, createRefuseShown } from './plugin-draft.ts';

const [NOW, WORK] = ['2026-12-30T08:00:00.000Z', 'C:/work'];
const [FOLDER, DRAFTS] = [`${WORK}/.marcel/plugins`, `${WORK}/.marcel/plugins-draft`];
const [ANSWERS, SCRIPT, PROGRAM] = [`${WORK}/.marcel/plugins-approved.json`, `${WORK}/tools/orders.ts`, `${WORK}/tools/marcel.exe`];
const [ORDERS, RULES] = [`${FOLDER}/orders.md`, `${FOLDER}/rules.md`];
const orders = '---\nkind: script\nrun: bun tools/orders.ts\n---\n## Read\n- Read all.\n';
const rules = '---\nkind: rule\nsteps: plan\n---\n## Rules\n- One line.\n';
const START = { [ORDERS]: orders, [RULES]: rules, [SCRIPT]: 'v1' };

type Commands = {
  readonly draft: PluginDraft;
  readonly refuse: RefuseShown;
  readonly shown: ApproveShown;
  readonly approve: ApprovePlugins;
  readonly list: ListPlugins;
  readonly catalog: () => Promise<ReadonlyArray<CatalogRow>>;
  readonly logger: ReturnType<typeof createLoggerFake>;
};
type Disk = Record<string, string>;
const valueOf = <T, E>(result: Result<T, E>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
};

// The hash of a file is the hash of its text, as in the program: `plugins --draft` has the text, and the list has the file.
const hashesOn = (disk: Disk): FileHashes => ({
  hashOf: async (path) => {
    const text = Object.hasOwn(disk, path) ? (disk[path] ?? '') : undefined;
    return text === undefined ? err({ kind: 'not-found', path, message: path }) : ok(hashOfText(text));
  },
});

// The commands on a disk that keeps what they write, so that one command sees the work of the one before.
const commandsOn = (disk: Disk, seed: FilesFakeSeed = {}): Commands => {
  const files = createFilesFake({ ...seed, folders: { [FOLDER]: ['orders.md', 'rules.md'] }, texts: disk });
  const logger = createLoggerFake();
  const deps = { files, hashes: hashesOn(disk), clock: createClockFake(NOW, 0), logger, workspace: WORK, approvalsFile: ANSWERS, ownProgram: PROGRAM };
  const listAll = createListPlugins({ files, logger, pluginsFolder: FOLDER });
  const kept = async <T>(run: Promise<T>): Promise<T> => {
    const answer = await run;
    Object.assign(disk, files.written);
    return answer;
  };
  const card = { name: 'rules', title: 't', gets: 'g', reads: 'r', changes: 'c', hasTable: false, text: rules };
  return {
    draft: createPluginDraft(deps),
    refuse: async (name, print) => kept(createRefuseShown(deps)(name, print)),
    shown: async (name, print) => kept(createApproveShown(deps)(name, print)),
    approve: async (names) => kept(createApprovePlugins({ ...deps, listAll })(names)),
    list: createApprovedPlugins({ ...deps, listAll }),
    catalog: createListCatalog({ ...deps, catalog: [card] }),
    logger,
  };
};
const fingerprintOn = async (disk: Disk, name: string): Promise<string> => {
  const draft = valueOf(await commandsOn(disk).draft(name));
  return draft.fingerprint;
};
const sayNo = async (disk: Disk, name: string): Promise<unknown> => {
  const print = await fingerprintOn(disk, name);
  return valueOf(await commandsOn(disk).refuse(name, print));
};
const listOn = async (disk: Disk): Promise<PluginList> => valueOf(await commandsOn(disk).list());
const statesOn = async (disk: Disk): Promise<Readonly<Record<string, ReadonlyArray<string>>>> => {
  const list = await listOn(disk);
  const [on, waiting, refused] = [list.plugins, list.waiting ?? [], list.refused ?? []].map((one) => one.map(({ name }) => name));
  return { on: on ?? [], waiting: waiting ?? [], refused: refused ?? [] };
};

// The names in the file of the answers.
const answersOn = (disk: Disk): Readonly<Record<string, ReadonlyArray<string>>> => {
  const { plugins, refused = [] } = JSON.parse(disk[ANSWERS] ?? '') as Readonly<Record<'plugins' | 'refused', ReadonlyArray<{ readonly name: string }>>>;
  return { plugins: plugins.map(({ name }) => name), refused: refused.map(({ name }) => name) };
};

describe('the no of the owner to a plugin', () => {
  it('nobody asks again: the plugin does not wait, no step reads or starts it, and the list still has it with the time of the no', async () => {
    const disk: Disk = { ...START };
    const answer = await sayNo(disk, 'orders');
    const list = await listOn(disk);

    expect(answer).toEqual({ name: 'orders', kind: 'script' });
    expect(list.refused).toEqual([{ name: 'orders', kind: 'script', at: NOW }]);
    expect(await statesOn(disk)).toEqual({ on: [], waiting: ['rules'], refused: ['orders'] });
    expect([...list.research, ...list.rules]).toEqual([]);
  });

  it('holds for exactly this text: a change of the file, or of the program that it starts, asks again', async () => {
    for (const path of [ORDERS, SCRIPT]) {
      const disk: Disk = { ...START };
      await sayNo(disk, 'orders');
      disk[path] = `${disk[path]}- More.\n`;

      expect(await statesOn(disk)).toEqual({ on: [], waiting: ['orders', 'rules'], refused: [] });
    }
  });

  it('a no after a yes switches the plugin off, and a yes after a no switches it on, with both forms of the yes', async () => {
    const disk: Disk = { ...START };
    await commandsOn(disk).approve(['orders', 'rules']);
    await sayNo(disk, 'orders');
    expect(await statesOn(disk)).toEqual({ on: ['rules'], waiting: [], refused: ['orders'] });

    await sayNo(disk, 'rules');
    await commandsOn(disk).shown('orders', await fingerprintOn(disk, 'orders'));
    expect(await statesOn(disk)).toEqual({ on: ['orders'], waiting: [], refused: ['rules'] });

    await commandsOn(disk).approve(['rules']);
    expect(await statesOn(disk)).toEqual({ on: ['orders', 'rules'], waiting: [], refused: [] });
    expect(JSON.parse(disk[ANSWERS] ?? '')).not.toHaveProperty('refused');
  });

  it('an answer to one plugin keeps the answers to the others, and each plugin has one answer', async () => {
    const disk: Disk = { ...START };
    await sayNo(disk, 'orders');
    await sayNo(disk, 'rules');
    expect(await statesOn(disk)).toEqual({ on: [], waiting: [], refused: ['orders', 'rules'] });

    await commandsOn(disk).approve(['orders', 'rules']);
    await commandsOn(disk).approve(['orders', 'rules']);
    expect(answersOn(disk)).toEqual({ plugins: ['orders', 'rules'], refused: [] });

    await sayNo(disk, 'orders');
    expect(answersOn(disk)).toEqual({ plugins: ['rules'], refused: ['orders'] });
  });

  it('the list has no part for a no when there is none, and the log has the counts', async () => {
    const disk: Disk = { ...START };
    const before = commandsOn(disk);
    const list = valueOf(await before.list());
    expect(list).not.toHaveProperty('refused');

    const saying = commandsOn(disk);
    await saying.refuse('rules', await fingerprintOn(disk, 'rules'));
    expect(saying.logger.calls).toContainEqual({ level: 'info', event: 'plugins.refuse', meta: { refused: 1 } });
    const after = commandsOn(disk);
    await after.list();
    expect(after.logger.calls).toContainEqual({ level: 'info', event: 'plugins.approved', meta: { on: 0, waiting: 1 } });
  });

  it('a second no takes the place of the first one', async () => {
    const disk: Disk = { ...START };
    await sayNo(disk, 'rules');
    disk[RULES] = `${rules}- Two.\n`;
    await sayNo(disk, 'rules');

    expect(JSON.parse(disk[ANSWERS] ?? '')).toMatchObject({ plugins: [], refused: [{ name: 'rules', at: NOW, files: [{ path: '.marcel/plugins/rules.md' }] }] });
    expect(JSON.parse(disk[ANSWERS] ?? '').refused).toHaveLength(1);
  });

  it('a no goes before a yes when a file has both for one text', async () => {
    const disk: Disk = { ...START };
    await commandsOn(disk).approve(['rules']);
    const { plugins } = JSON.parse(disk[ANSWERS] ?? '') as { readonly plugins: ReadonlyArray<unknown> };
    disk[ANSWERS] = JSON.stringify({ version: 1, plugins, refused: plugins });

    expect(await statesOn(disk)).toEqual({ on: [], waiting: ['orders'], refused: ['rules'] });
  });

  it('an update of Ask Marcel does not ask again for a plugin that starts it', async () => {
    const disk: Disk = { ...START, [ORDERS]: orders.replace('bun tools/orders.ts', 'tools/marcel.exe'), [PROGRAM]: 'old' };
    await sayNo(disk, 'orders');
    disk[PROGRAM] = 'new';

    expect(await statesOn(disk)).toMatchObject({ refused: ['orders'] });
  });

  it('a no that the program cannot read is no answer: the plugin waits', async () => {
    const disk: Disk = { ...START, [ANSWERS]: JSON.stringify({ version: 1, plugins: [], refused: [{ name: 'rules' }] }) };

    expect(await statesOn(disk)).toEqual({ on: [], waiting: ['orders', 'rules'], refused: [] });
  });

  it('is refused for a text that was not shown, for a draft and for a name that is not there, and nothing is written', async () => {
    const disk: Disk = { ...START, [`${DRAFTS}/rules.md`]: `${rules}- New.\n` };
    const commands = commandsOn(disk);
    const draft = await fingerprintOn(disk, 'rules');

    expect(await commands.refuse('orders', 'other')).toMatchObject({ ok: false, error: { step: 'pluginDraft', cause: 'changed' } });
    expect(JSON.stringify(await commands.refuse('rules', draft))).toContain('A no to a text in .marcel/plugins-draft/ needs no command: delete that draft.');
    expect(await commands.refuse('gone', draft)).toMatchObject({ error: { cause: 'not-found', message: 'no plugin "gone" in .marcel/plugins/' } });
    expect(disk[ANSWERS]).toBeUndefined();
  });

  it('says so when the disk does not keep it', async () => {
    const disk: Disk = { ...START };
    const { refuse } = commandsOn(disk, { failWriteAt: [ANSWERS] });

    expect(await refuse('rules', await fingerprintOn(disk, 'rules'))).toMatchObject({ ok: false, error: { step: 'pluginDraft' } });
    expect(await statesOn(disk)).toMatchObject({ refused: [] });
  });

  it('the list of the catalogue names it, until its text changes', async () => {
    const disk: Disk = { ...START };
    await sayNo(disk, 'rules');
    const refused = await commandsOn(disk).catalog();
    disk[RULES] = `${rules}- Two.\n`;
    const waits = await commandsOn(disk).catalog();

    expect([refused[0]?.here, waits[0]?.here]).toEqual(['refused', 'waits']);
  });
});
