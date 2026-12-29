import { describe, expect, it } from 'bun:test';
import { hashOfText } from '../domain/plugin-draft.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { PluginDraft } from './plugin-draft.ts';
import { createApproveShown, createPluginDraft } from './plugin-draft.ts';

const NOW = '2026-12-29T08:00:00.000Z';
const HOME = 'C:/work/.marcel';
const [DRAFT, LIVE, APPROVALS] = [`${HOME}/plugins-draft/orders.md`, `${HOME}/plugins/orders.md`, `${HOME}/plugins-approved.json`];
const RULES = '## Rules\n- Name the late orders of Northwind.\n- **Proof:** a line in "Need to know".';
const textOf = (...head: ReadonlyArray<string>): string => ['---', ...head, '---', RULES].join('\n');
const TEXT = textOf('kind: rule', 'steps: research, plan');
const OLD = TEXT.replace('Northwind', 'Contoso');
const SCRIPT = textOf('kind: script', 'run: tools/orders.exe');

type Commands = { readonly files: FilesFake; readonly draft: (name?: string) => ReturnType<PluginDraft>; readonly approve: ReturnType<typeof createApproveShown> };
const open = (texts: Readonly<Record<string, string>>, seed: FilesFakeSeed = {}, programs: Readonly<Record<string, string>> = {}): Commands => {
  const names = Object.keys(texts).filter((path) => path.startsWith(`${HOME}/plugins/`));
  const files = createFilesFake({
    texts,
    folders: { [`${HOME}/plugins`]: names.map((path) => path.slice(`${HOME}/plugins/`.length)) },
    missing: names.length === 0 ? [LIVE] : [],
    ...seed,
  });
  const deps = { files, hashes: createFileHashesFake(programs), clock: createClockFake(NOW, 0), logger: createLoggerFake(), workspace: 'C:/work', approvalsFile: APPROVALS };
  const draft = createPluginDraft(deps);
  return { files, draft: async (name = 'orders') => draft(name), approve: createApproveShown(deps) };
};
const shown = async (commands: Commands): Promise<string> => {
  const answer = await commands.draft();
  if (!answer.ok) throw new Error(answer.error.message);
  return answer.value.fingerprint;
};
const warningsWithoutProof = async (text: string): Promise<ReadonlyArray<string>> => {
  const answer = await open({ [DRAFT]: text.replace('- **Proof:**', '- Proof') }, {}, { 'C:/work/tools/orders.exe': 'one' }).draft();
  return answer.ok ? answer.value.warnings : [answer.error.message];
};
const OFF = `${HOME}/plugins-off/orders.md`;
const approvalOf = (text: string): string =>
  JSON.stringify({ version: 1, plugins: [{ name: 'orders', at: 'before', files: [{ path: '.marcel/plugins/orders.md', hash: hashOfText(text) }] }] });

const warningsIn = async (texts: Readonly<Record<string, string>>): Promise<ReadonlyArray<string>> => {
  const answer = await open(texts).draft();
  return answer.ok ? answer.value.warnings : [answer.error.message];
};

const savedIn = (files: FilesFake): unknown => JSON.parse(files.written[APPROVALS] ?? '{}');

const refused = (cause: string, message: string): unknown => ({ ok: false, error: { step: 'pluginDraft', cause, message } });

const yes = (name: string): unknown => ({ name, at: 'before', files: [{ path: `.marcel/plugins/${name}.md`, hash: 'aa' }] });

describe('plugins --draft', () => {
  it('gives the whole text of a plugin that is off, with what the owner must know, and changes nothing', async () => {
    const commands = open({ [DRAFT]: TEXT });

    expect(await commands.draft()).toEqual({
      ok: true,
      value: {
        name: 'orders',
        kind: 'rule',
        steps: ['research', 'plan'],
        always: false,
        file: '.marcel/plugins-draft/orders.md',
        replaces: false,
        command: null,
        files: ['.marcel/plugins/orders.md'],
        warnings: [],
        fingerprint: expect.stringMatching(/^[\da-f]{16}$/) as never,
        text: TEXT,
      },
    });
    expect([commands.files.written, commands.files.removed]).toEqual([{}, []]);
  });

  it('says when it replaces a plugin that is there, and names each fault that the owner must hear', async () => {
    const commands = open({
      [DRAFT]: `${TEXT.replace('- **Proof:**', '- Proof')}\npassword: Summer2026\n${'- x\n'.repeat(1300)}`,
      [LIVE]: OLD,
      [APPROVALS]: approvalOf(OLD),
      [`${HOME}/plugins/big.md`]: 'x'.repeat(46_000),
    });

    const answer = await commands.draft();

    expect(answer).toMatchObject({ ok: true, value: { replaces: true, always: false } });
    const warnings = answer.ok ? answer.value.warnings : [];
    expect(warnings.map((warning) => warning.split(' ', 4).join(' '))).toEqual([
      'this looks like a',
      'there is no line',
      expect.stringMatching(/^the text has 5\d{3}$/),
      'all plugins together have',
    ]);
  });

  it('a new version of a small plugin counts one time in the size of all', async () => {
    const commands = open({ [DRAFT]: TEXT, [LIVE]: 'x'.repeat(40_000), [APPROVALS]: approvalOf('x'.repeat(40_000)), [`${HOME}/plugins/big.md`]: 'x'.repeat(40_000) });

    expect(await commands.draft()).toMatchObject({ ok: true, value: { warnings: [] } });
  });

  it('reads the file in the plugins folder when no other one waits', async () => {
    expect(await open({ [LIVE]: textOf('kind: agent', 'always: true') }).draft()).toMatchObject({
      ok: true,
      value: { kind: 'agent', steps: [], always: true, file: '.marcel/plugins/orders.md', replaces: false },
    });
  });

  it('names the program files that the yes covers, or warns that there are none', async () => {
    const commands = open({ [DRAFT]: SCRIPT }, {}, { 'C:/work/tools/orders.exe': 'one' });

    expect(await commands.draft()).toMatchObject({
      ok: true,
      value: { command: 'tools/orders.exe', files: ['.marcel/plugins/orders.md', 'tools/orders.exe'], warnings: [], steps: [] },
    });
    expect(await open({ [DRAFT]: SCRIPT }).draft()).toMatchObject({ ok: true, value: { warnings: [expect.stringMatching(/^no program file/)] } });
  });

  it('asks an agent plugin for a Proof line too, and a plugin that starts a program for none', async () => {
    expect(await warningsWithoutProof(textOf('kind: agent'))).toEqual([expect.stringMatching(/^there is no line/)]);
    expect(await warningsWithoutProof(SCRIPT)).toEqual([]);
  });

  it('says that a plugin of this name is switched off, and that a change in the plugins folder has no yes', async () => {
    expect(await warningsIn({ [DRAFT]: TEXT, [OFF]: OLD })).toEqual([expect.stringMatching(/^a plugin of this name is switched off/)]);
    expect(await warningsIn({ [DRAFT]: TEXT, [LIVE]: OLD, [APPROVALS]: approvalOf(TEXT) })).toEqual([expect.stringMatching(/has a text with no yes/)]);
    expect(await warningsIn({ [DRAFT]: TEXT, [LIVE]: OLD, [APPROVALS]: approvalOf(OLD) })).toEqual([]);
    expect(await warningsIn({ [LIVE]: TEXT })).toEqual([]);
    expect(await open({ [DRAFT]: TEXT }, { failReadAt: [OFF] }).draft()).toMatchObject({ ok: true, value: { warnings: [expect.stringMatching(/is switched off/)] } });
  });

  it('never reads a plugin that is switched off as a draft', async () => {
    expect(await open({ [OFF]: TEXT }).draft()).toMatchObject({ ok: false, error: { cause: 'not-found' } });
  });

  it('refuses a file with a fault, a name that is no name, and a file that is not there', async () => {
    expect(await open({ [DRAFT]: 'no head' }).draft()).toEqual(refused('invalid', 'the file must start with a front matter block between two --- lines') as never);
    expect(await open({}).draft()).toEqual(refused('not-found', 'no plugin "orders" in .marcel/plugins-draft/ or .marcel/plugins/') as never);
    expect(await open({ [`${HOME}/plugins-draft/../../x.md`]: TEXT }).draft('../../x')).toMatchObject({ ok: false, error: { cause: 'invalid' } });
    expect(await open({}, { failReadAt: [DRAFT] }).draft()).toEqual(refused('read-failed', `cannot read ${DRAFT}`) as never);
  });
});

describe('plugins approve --shown', () => {
  it('switches on exactly the text that was shown: it goes into the plugins folder, and the draft goes', async () => {
    const commands = open({ [DRAFT]: TEXT, [LIVE]: OLD });
    const fingerprint = await shown(commands);

    expect(await commands.approve('orders', fingerprint)).toEqual({ ok: true, value: { name: 'orders', kind: 'rule', command: null, files: ['.marcel/plugins/orders.md'] } });

    expect(commands.files.written[LIVE]).toBe(TEXT);
    expect(commands.files.removed).toEqual([DRAFT]);
    expect(savedIn(commands.files)).toEqual({ version: 1, plugins: [{ name: 'orders', at: NOW, files: [{ path: '.marcel/plugins/orders.md', hash: hashOfText(TEXT) }] }] });
  });

  it('leaves a plugin of the same name that the owner switched off as it is', async () => {
    const commands = open({ [DRAFT]: TEXT, [OFF]: OLD });

    expect(await commands.approve('orders', await shown(commands))).toMatchObject({ ok: true });
    expect([Object.hasOwn(commands.files.written, OFF), commands.files.removed]).toEqual([false, [DRAFT]]);
  });

  it('refuses a text that changed after it was shown, and changes nothing', async () => {
    const fingerprint = await shown(open({ [DRAFT]: TEXT }));
    const [text, program] = [open({ [DRAFT]: `${TEXT}\n- One more rule.` }), open({ [DRAFT]: SCRIPT }, {}, { 'C:/work/tools/orders.exe': 'two' })];
    const before = await shown(open({ [DRAFT]: SCRIPT }, {}, { 'C:/work/tools/orders.exe': 'one' }));

    for (const answer of [await text.approve('orders', fingerprint), await program.approve('orders', before)])
      expect(answer).toMatchObject({ ok: false, error: { step: 'pluginDraft', cause: 'changed', message: expect.stringContaining('run "plugins --draft orders" again') } });
    for (const { files } of [text, program]) expect([files.written, files.removed]).toEqual([{}, []]);
  });

  it('keeps the yes to the other plugins, and takes the place of an old yes to this one', async () => {
    const commands = open({ [LIVE]: TEXT, [APPROVALS]: JSON.stringify({ version: 1, plugins: [yes('orders'), yes('delegate')] }) });

    await commands.approve('orders', await shown(commands));

    expect(savedIn(commands.files)).toMatchObject({ plugins: [yes('delegate'), { name: 'orders', at: NOW }] });
    expect(commands.files.removed).toEqual([]);
  });

  it('gives no yes when a file cannot be written, and still gives it when only the draft stays', async () => {
    for (const path of [LIVE, APPROVALS]) {
      const commands = open({ [DRAFT]: TEXT }, { failWriteAt: [path] });
      expect(await commands.approve('orders', await shown(commands))).toEqual({
        ok: false,
        error: { step: 'pluginDraft', cause: 'write-failed', message: `cannot write ${path}` },
      });
      expect([Object.hasOwn(commands.files.written, APPROVALS), commands.files.removed]).toEqual([false, []]);
    }
    const stays = open({ [DRAFT]: TEXT }, { failRemoveAt: [DRAFT] });
    expect(await stays.approve('orders', await shown(stays))).toMatchObject({ ok: true, value: { draftStays: '.marcel/plugins-draft/orders.md' } });
  });

  it('repeats the warning of a command with no program file, and has no such field when all is well', async () => {
    const [bare, fine] = [open({ [DRAFT]: SCRIPT }), open({ [DRAFT]: TEXT })];
    const [warned, clean] = [await bare.approve('orders', await shown(bare)), await fine.approve('orders', await shown(fine))];

    expect(warned).toMatchObject({ ok: true, value: { warning: expect.stringMatching(/^no program file/) } });
    expect(clean.ok ? Object.keys(clean.value) : []).toEqual(['name', 'kind', 'command', 'files']);
  });

  it('passes the fault of a file on', async () => {
    expect(await open({}).approve('orders', 'aa')).toMatchObject({ ok: false, error: { cause: 'not-found' } });
  });
});
