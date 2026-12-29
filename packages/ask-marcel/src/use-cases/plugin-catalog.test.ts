import { describe, expect, it } from 'bun:test';
import type { CatalogPlugin } from '../domain/catalog-text.ts';
import { hashOfText } from '../domain/plugin-draft.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LayFromCatalog, ListCatalog } from './plugin-catalog.ts';
import { createLayFromCatalog, createListCatalog } from './plugin-catalog.ts';
import { createApproveShown, createPluginDraft } from './plugin-draft.ts';

const HOME = 'C:/work/.marcel';
const RULES = '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Look at the week.\n- **Proof:** a line.\n';
const MAP = '\n## Map\n| Customer | Days |\n|:---|:---|\n';
const card = { title: 'Title', gets: 'Gets.', reads: 'Reads.', changes: 'The plan.' };
const WEEK: CatalogPlugin = { ...card, name: 'week', hasTable: false, text: RULES };
const FIRST: CatalogPlugin = { ...card, name: 'first', hasTable: true, text: `${RULES}${MAP}| <customer> | <number> |\n` };
const FILLED = `${RULES}${MAP}| Northwind | 1 |\n`;
const OLD = FILLED.replace('Look at the week.', 'An old rule.');

const at = (folder: string, name: string): string => `${HOME}/${folder}/${name}.md`;
const approvals = (name: string, text: string, path = `.marcel/plugins/${name}.md`): Readonly<Record<string, string>> => ({
  [`${HOME}/plugins-approved.json`]: JSON.stringify({ version: 1, plugins: [{ name, at: 'before', files: [{ path, hash: hashOfText(text) }] }] }),
});

type Commands = { readonly files: FilesFake; readonly list: ListCatalog; readonly lay: LayFromCatalog; readonly deps: Parameters<typeof createLayFromCatalog>[0] };
const open = (texts: Readonly<Record<string, string>> = {}, seed: FilesFakeSeed = {}): Commands => {
  const files = createFilesFake({ texts, ...seed });
  const deps = {
    files,
    hashes: createFileHashesFake({}),
    clock: createClockFake('2026-12-29T08:00:00.000Z', 0),
    logger: createLoggerFake(),
    workspace: 'C:/work',
    approvalsFile: `${HOME}/plugins-approved.json`,
    catalog: [WEEK, FIRST],
  };
  return { files, list: createListCatalog(deps), lay: createLayFromCatalog(deps), deps };
};
const refused = (cause: string, message: string): Awaited<ReturnType<LayFromCatalog>> => ({ ok: false, error: { step: 'pluginCatalog', cause, message } });

describe('plugins --catalog <name>', () => {
  it('lays the text ready for the yes, and switches nothing on', async () => {
    const { files, lay } = open();

    expect(await lay('week')).toMatchObject({
      ok: true,
      value: { name: 'week', file: '.marcel/plugins-draft/week.md', text: RULES, catalog: 'unchanged', isOn: false, toFill: false, warnings: [] },
    });
    expect(files.written).toEqual({ [at('plugins-draft', 'week')]: RULES });
  });

  it('its fingerprint is the one that the yes takes, and then this text is on', async () => {
    const { files, lay, deps } = open();
    const laid = await lay('week');
    const fingerprint = laid.ok ? laid.value.fingerprint : '';

    expect(await createApproveShown(deps)('week', fingerprint)).toMatchObject({ ok: true, value: { name: 'week' } });
    expect(files.written[at('plugins', 'week')]).toBe(RULES);
  });

  it('says that a table has open rows, and knows it with the rows of the owner', async () => {
    const { lay, deps } = open();

    expect(await lay('first')).toMatchObject({ ok: true, value: { toFill: true, catalog: 'unchanged' } });
    await deps.files.writeText(at('plugins-draft', 'first'), FILLED);
    expect(await createPluginDraft(deps)('first')).toMatchObject({ ok: true, value: { catalog: 'own-table', text: FILLED } });
    expect(await lay('first')).toMatchObject({ ok: true, value: { toFill: false, catalog: 'own-table', text: FILLED, isOn: false } });
  });

  it('a text of the agent with a name of the catalogue has a warning that says how to get the other one', async () => {
    const { deps } = open({ [at('plugins-draft', 'week')]: `${RULES}- One more rule.\n` });
    const warning =
      'the catalogue has another text for "week". Does the owner want that one? Then delete this draft, and run "plugins --catalog week". Else tell him that this text is not the one of the catalogue';

    expect(await createPluginDraft(deps)('week')).toMatchObject({ ok: true, value: { catalog: 'other-text', warnings: [warning] } });
    await deps.files.writeText(at('plugins-draft', 'first'), FILLED);
    expect(await createPluginDraft(deps)('first')).toMatchObject({ ok: true, value: { catalog: 'own-table', warnings: [] } });
  });

  it('that warning never asks to delete the plugin of the owner, and the way that it names leaves his file as it is', async () => {
    const own = `${RULES}- One more rule.\n`;
    const { files, lay, deps } = open({ [at('plugins', 'week')]: own, ...approvals('week', own) });
    const warning =
      'the catalogue has another text for "week". Does the owner want that one? Then run "plugins --catalog week", and delete nothing: the one in .marcel/plugins/ stays until his yes. Else tell him that this text is not the one of the catalogue';

    expect(await createPluginDraft(deps)('week')).toMatchObject({ ok: true, value: { file: '.marcel/plugins/week.md', warnings: [warning] } });
    expect(await lay('week')).toMatchObject({ ok: true, value: { file: '.marcel/plugins-draft/week.md', replaces: true, text: RULES } });
    expect(files.written).toEqual({ [at('plugins-draft', 'week')]: RULES });
  });

  it('says that a plugin is on already, and changes nothing', async () => {
    for (const [name, text] of [
      ['week', RULES],
      ['first', FILLED],
    ] as const) {
      const { files, lay } = open({ [at('plugins', name)]: text, ...approvals(name, text) });

      expect(await lay(name)).toMatchObject({ ok: true, value: { isOn: true, file: `.marcel/plugins/${name}.md` } });
      expect(files.written).toEqual({});
    }
  });

  it('a plugin that is there with an open row gets a copy to fill in, and stays as it is', async () => {
    const half = `${FIRST.text}| Northwind | 1 |\n`;
    for (const text of [FIRST.text, half])
      for (const [yes, isOn] of [
        [approvals('first', text), true],
        [{}, false],
      ] as const) {
        const { files, lay } = open({ [at('plugins', 'first')]: text, ...yes });

        expect(await lay('first')).toMatchObject({ ok: true, value: { isOn, toFill: true, file: '.marcel/plugins-draft/first.md', text } });
        expect(files.written).toEqual({ [at('plugins-draft', 'first')]: text });
      }
  });

  it('a plugin with no yes, or with the yes to another text, name or file, is not on', async () => {
    const yes = [{}, approvals('week', 'other'), approvals('first', RULES), approvals('week', RULES, 'week.md')];
    for (const one of yes) expect(await open({ [at('plugins', 'week')]: RULES, ...one }).lay('week')).toMatchObject({ ok: true, value: { isOn: false } });
  });

  it('puts the rows of the owner into a newer text, and leaves the plugin that is on', async () => {
    const { files, lay } = open({ [at('plugins', 'first')]: OLD, ...approvals('first', OLD) });

    expect(await lay('first')).toMatchObject({ ok: true, value: { text: FILLED, catalog: 'own-table', isOn: false, replaces: true } });
    expect(files.written).toEqual({ [at('plugins-draft', 'first')]: FILLED });
  });

  it('a draft of the catalogue that nobody filled in takes the rows of the plugin that is on', async () => {
    const { lay } = open({ [at('plugins', 'first')]: OLD, [at('plugins-draft', 'first')]: FIRST.text });

    expect(await lay('first')).toMatchObject({ ok: true, value: { text: FILLED } });
  });

  it('never writes over a table that does not fit, a draft of the owner or a plugin that is switched off', async () => {
    const other = FILLED.replace('| Customer | Days |', '| Topic | Person |');
    const cases = [
      ['plugins', other, 'own-table', '"first" in .marcel/plugins/ has a table that does not fit the one of the catalogue: it stays. Nothing was changed'],
      [
        'plugins',
        OLD.replace('| Customer | Days |\n|:---|:---|\n', ''),
        'own-table',
        '"first" in .marcel/plugins/ has a table that does not fit the one of the catalogue: it stays. Nothing was changed',
      ],
      ['plugins-draft', OLD, 'draft-waits', 'another text of "first" waits in .marcel/plugins-draft/: ask the owner if he still wants that one. Nothing was changed'],
      ['plugins-off', '', 'switched-off', 'a plugin "first" is switched off, in .marcel/plugins-off/: ask the owner if he wants that one again. Nothing was changed'],
    ] as const;
    for (const [folder, text, cause, message] of cases) {
      const { files, lay } = open({ [at(folder, 'first')]: text });

      expect(await lay('first')).toEqual(refused(cause, message));
      expect(files.written).toEqual({});
    }
  });

  it('knows only exact names, and needs a work folder', async () => {
    const [near, nowhere] = [open(), open({}, { missing: [`${HOME}/memory`] })];

    for (const name of ['wek', 'Week', '../week', 'week.md', ''])
      expect(await near.lay(name)).toEqual(refused('not-in-catalog', `the catalogue has no plugin "${name}". It has: week, first`));
    expect(await nowhere.lay('week')).toEqual(refused('no-workspace', 'there is no work folder of Ask Marcel here: a plugin works in the daily plan'));
    expect([near.files.written, nowhere.files.written]).toEqual([{}, {}]);
  });

  it('a file that cannot be read or written stops it', async () => {
    for (const folder of ['plugins', 'plugins-draft']) {
      const { files, lay } = open({}, { failReadAt: [at(folder, 'week')] });
      expect(await lay('week')).toEqual(refused('read-failed', `cannot read ${at(folder, 'week')}`));
      expect(files.written).toEqual({});
    }
    expect(await open({}, { failReadAt: [at('plugins-off', 'week')] }).lay('week')).toMatchObject({ error: { cause: 'switched-off' } });
    expect(await open({}, { failWriteAt: [at('plugins-draft', 'week')] }).lay('week')).toEqual(refused('write-failed', `cannot write ${at('plugins-draft', 'week')}`));
  });
});

describe('plugins --catalog', () => {
  it('lists each plugin with its card and with what the workspace has of it', async () => {
    const week = { ...card, name: 'week', hasTable: false };
    const first = { ...card, name: 'first', hasTable: true };

    expect(await open().list()).toEqual([
      { ...week, here: 'no' },
      { ...first, here: 'no' },
    ]);
    expect(await open({ [at('plugins', 'week')]: RULES, [at('plugins', 'first')]: OLD, ...approvals('week', RULES) }).list()).toEqual([
      { ...week, here: 'on', match: 'unchanged' },
      { ...first, here: 'waits', match: 'other-text' },
    ]);
    expect(await open({ [at('plugins-draft', 'week')]: RULES, [at('plugins-off', 'first')]: FILLED, ...approvals('week', RULES) }).list()).toEqual([
      { ...week, here: 'draft', match: 'unchanged' },
      { ...first, here: 'switched-off', match: 'own-table' },
    ]);
  });

  it('a file that cannot be read is there, and nobody says what it is', async () => {
    const [week] = await open({}, { failReadAt: [at('plugins', 'week')] }).list();

    expect(week).toMatchObject({ name: 'week', here: 'waits' });
    expect(week).not.toHaveProperty('match');
  });
});
