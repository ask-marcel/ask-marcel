import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFileHashesFake } from '../test-helpers/file-hashes-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ApprovePlugins } from './approve-plugins.ts';
import { createApprovedPlugins, createApprovePlugins } from './approve-plugins.ts';
import type { ListPlugins, PluginList } from './list-plugins.ts';
import { createListPlugins } from './list-plugins.ts';

const NOW = '2026-12-22T08:00:00.000Z';
const FOLDER = 'C:/work/.auto-chef/plugins';
const APPROVALS = 'C:/work/.auto-chef/plugins-approved.json';

const text = (...lines: ReadonlyArray<string>): string => ['---', ...lines].join('\n');
const PLUGINS: Readonly<Record<string, string>> = {
  tickets: text('kind: script', 'run: bun --cwd=C:/collectors tools/tickets.ts --out data', '---', '## Read', '- Read all.', '## Research', '- Tools: `tickets show`.'),
  delegate: text('kind: rule', 'steps: write', '---', '## Rules', '- Hand over.'),
  notes: text('kind: agent', '---', '## Collect', '- List the notes.'),
  ledger: text('kind: tool', 'command: tools/ledger.exe', '---', '## Research', '- Tools: `ledger show`.'),
};
// The files of the disk: each plugin file, and the programs that two of them name.
const DISK: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(PLUGINS).map(([name, content]) => [`${FOLDER}/${name}.md`, content])),
  'C:/collectors/tools/tickets.ts': 'export tickets',
  'C:/work/tools/ledger.exe': 'ledger 1',
};

type Workspace = { readonly disk: Record<string, string>; readonly seed: FilesFakeSeed };

// A workspace with the four plugins and one file that is not a plugin. The disk can change between two commands.
const open = (approvals?: string, seed: FilesFakeSeed = {}): Workspace => ({
  disk: { ...DISK },
  seed: { ...seed, folders: { [FOLDER]: ['bad name.md', ...Object.keys(PLUGINS).map((name) => `${name}.md`)] }, texts: approvals === undefined ? {} : { [APPROVALS]: approvals } },
});

type Commands = {
  readonly files: ReturnType<typeof createFilesFake>;
  readonly logger: ReturnType<typeof createLoggerFake>;
  readonly approve: ApprovePlugins;
  readonly list: ListPlugins;
};
const commandsOf = ({ disk, seed }: Workspace): Commands => {
  const files = createFilesFake({ ...seed, texts: { ...seed.texts, ...disk } });
  const logger = createLoggerFake();
  const listAll = createListPlugins({ files, logger, pluginsFolder: FOLDER });
  const deps = { files, hashes: createFileHashesFake(disk), clock: createClockFake(NOW, 0), logger, workspace: 'C:/work', approvalsFile: APPROVALS, listAll };
  return { files, logger, approve: createApprovePlugins(deps), list: createApprovedPlugins(deps) };
};

const listed = async (workspace: Workspace): Promise<PluginList> => {
  const list = await commandsOf(workspace).list();
  if (!list.ok) throw new Error(list.error.message);
  return list.value;
};
const namesOf = (list: ReadonlyArray<{ readonly name: string }> | undefined): ReadonlyArray<string> => (list ?? []).map((one) => one.name);

// The text of the approvals file after a yes for these plugins.
const approvalsFor = async (...names: ReadonlyArray<string>): Promise<string> => {
  const { approve, files } = commandsOf(open());
  await approve(names);
  return files.written[APPROVALS] ?? '';
};
const ALL = ['tickets', 'delegate', 'notes', 'ledger'];

describe('a plugin file with no yes of the owner', () => {
  it('waits, whatever its kind: it is in no list that a step reads or starts, and the answer says what the yes will cover', async () => {
    const list = await listed(open());

    expect([list.plugins, list.research, list.rules, list.noProof]).toEqual([[], [], [], []]);
    expect(list.invalid.map((one) => one.file)).toEqual(['bad name.md']);
    expect(list.waiting).toEqual([
      {
        name: 'tickets',
        kind: 'script',
        why: 'new',
        command: 'bun --cwd=C:/collectors tools/tickets.ts --out data',
        files: ['.auto-chef/plugins/tickets.md', 'C:/collectors/tools/tickets.ts'],
      },
      { name: 'delegate', kind: 'rule', why: 'new', command: null, files: ['.auto-chef/plugins/delegate.md'] },
      { name: 'notes', kind: 'agent', why: 'new', command: null, files: ['.auto-chef/plugins/notes.md'] },
      { name: 'ledger', kind: 'tool', why: 'new', command: 'tools/ledger.exe', files: ['.auto-chef/plugins/ledger.md', 'tools/ledger.exe'] },
    ]);
  });

  it('waits also when the approvals file is not JSON, has another form, or cannot be read', async () => {
    const forms = [
      'not json',
      '{"plugins":3}',
      '{"plugins":[null,{"name":"delegate","at":"x","files":[]},{"name":"delegate","at":"x","files":[{"path":"p"}]},{"name":"delegate"}]}',
    ];
    for (const form of forms) expect(await listed(open(form))).toMatchObject({ plugins: [] });
    const locked = open(await approvalsFor(...ALL), { failReadAt: [APPROVALS] });

    const { waiting } = await listed(locked);
    expect(waiting).toHaveLength(4);
  });
});

describe('plugins approve', () => {
  it('writes the yes with the time and the hash of each file, turns only the named plugins on, and names the ones that still wait', async () => {
    const { approve, files, logger } = commandsOf(open(await approvalsFor('notes')));

    const answer = await approve(['tickets', 'delegate']);

    const tickets = { name: 'tickets', kind: 'script', command: 'bun --cwd=C:/collectors tools/tickets.ts --out data' };
    expect(answer).toMatchObject({
      ok: true,
      value: {
        approved: [
          { ...tickets, files: ['.auto-chef/plugins/tickets.md', 'C:/collectors/tools/tickets.ts'] },
          { name: 'delegate', kind: 'rule', command: null, files: ['.auto-chef/plugins/delegate.md'] },
        ],
        waiting: [{ name: 'ledger', why: 'new' }],
      },
    });
    const saved = JSON.parse(files.written[APPROVALS] ?? '') as { readonly version: number; readonly plugins: ReadonlyArray<Readonly<Record<string, unknown>>> };
    expect([saved.version, saved.plugins.map((one) => one['name'])]).toEqual([1, ['delegate', 'notes', 'tickets']]);
    expect(saved.plugins[0]).toEqual({ name: 'delegate', at: NOW, files: [{ path: '.auto-chef/plugins/delegate.md', hash: `hash of ${PLUGINS['delegate']}` }] });
    expect(logger.calls).toContainEqual({ level: 'info', event: 'plugins.approve', meta: { approved: 2 } });
    const after = await listed(open(files.written[APPROVALS]));
    expect([namesOf(after.plugins), namesOf(after.research), namesOf(after.rules), after.noProof]).toEqual([
      ['tickets', 'delegate', 'notes'],
      ['tickets'],
      ['delegate'],
      ['delegate', 'notes'],
    ]);
  });

  it('refuses the whole command for a name that is not a valid plugin, and writes nothing', async () => {
    const { approve, files } = commandsOf(open());

    expect(await approve(['delegate', 'absent', 'bad name'])).toEqual({
      ok: false,
      error: { step: 'approvePlugins', cause: 'unknown-plugin', message: 'no valid plugin in the plugins folder: absent, bad name' },
    });
    expect(files.written).toEqual({});
  });

  it('stops with the file error when the plugins cannot be listed or the approvals cannot be written', async () => {
    const noList = commandsOf(open(undefined, { failListWith: { kind: 'read-failed', path: FOLDER, message: 'cannot list' } }));
    const noWrite = commandsOf(open(undefined, { failWriteAt: [APPROVALS] }));

    const stopped = { ok: false, error: { step: 'listPlugins', cause: 'read-failed', message: 'cannot list' } };
    expect(await noList.approve(['delegate'])).toEqual(stopped as never);
    expect(await noList.list()).toEqual(stopped as never);
    expect(await noWrite.approve(['delegate'])).toEqual({ ok: false, error: { step: 'approvePlugins', cause: 'write-failed', message: `cannot write ${APPROVALS}` } });
  });
});

const warned = (list: ReadonlyArray<{ readonly name: string; readonly warning?: string }>): ReadonlyArray<string> =>
  list.flatMap(({ name, warning }) => (warning?.startsWith('no program file') === true ? name : []));

describe('a command with no program file that the yes can cover', () => {
  it('has a warning, before the yes and in the answer of the yes, and the other plugins have none', async () => {
    const workspace = open();
    delete workspace.disk['C:/work/tools/ledger.exe'];
    const { waiting } = await listed(workspace);
    const answer = await commandsOf(workspace).approve(['ledger', 'tickets']);

    expect(warned(waiting ?? [])).toEqual(['ledger']);
    expect(warned(answer.ok ? answer.value.approved : [])).toEqual(['ledger']);
    const others = (waiting ?? []).filter((one) => one.name !== 'ledger');
    for (const one of others) expect(one).not.toHaveProperty('warning');
  });

  it('a program found with its extension waits again when it changes', async () => {
    const workspace = open();
    const plugin = text('kind: tool', 'command: tools/ledger', '---', '## Research', '- Tools: `ledger show`.');
    workspace.disk[`${FOLDER}/ledger.md`] = plugin;
    const first = commandsOf(workspace);
    await first.approve(['ledger']);
    const after = { ...workspace, seed: { ...workspace.seed, texts: { [APPROVALS]: first.files.written[APPROVALS] ?? '' } } };
    const { plugins } = await listed(after);
    expect(namesOf(plugins)).toEqual(['ledger']);
    after.disk['C:/work/tools/ledger.exe'] = 'ledger 2';

    const { waiting } = await listed(after);
    expect(waiting).toContainEqual(expect.objectContaining({ name: 'ledger', why: 'changed', files: ['tools/ledger.exe'] }) as never);
  });
});

describe('a plugin that changed after the yes', () => {
  it('waits again, and only this one: for a change of its file, of its program, a program that went away or one that came', async () => {
    const approvals = await approvalsFor(...ALL);
    const [plugin, script, program] = [`${FOLDER}/delegate.md`, 'C:/collectors/tools/tickets.ts', 'C:/work/tools/ledger.exe'];
    const changes: ReadonlyArray<readonly [string, string | undefined, string, string]> = [
      [plugin, `${PLUGINS['delegate']}\n- Another rule.`, 'delegate', '.auto-chef/plugins/delegate.md'],
      [script, 'export other', 'tickets', script],
      [program, undefined, 'ledger', 'tools/ledger.exe'],
      ['C:/work/tools/tickets.ts', 'a second script, in front of the first', 'tickets', 'tools/tickets.ts'],
    ];

    expect(await listed(open(approvals))).toMatchObject({ waiting: [] });
    for (const [path, content, name, file] of changes) {
      const workspace = open(approvals);
      if (content === undefined) delete workspace.disk[path];
      else workspace.disk[path] = content;
      const list = await listed(workspace);

      expect(list.waiting).toMatchObject([{ name, why: 'changed', files: [file] }]);
      expect(namesOf(list.plugins)).toEqual(ALL.filter((one) => one !== name));
    }
  });

  it('a second yes takes the place of the first', async () => {
    const workspace = open(await approvalsFor(...ALL));
    workspace.disk['C:/work/tools/ledger.exe'] = 'ledger 2';
    const { approve, files } = commandsOf(workspace);

    expect(await approve(['ledger'])).toMatchObject(ok({ waiting: [] }));
    const again = { ...workspace, seed: { ...workspace.seed, texts: { [APPROVALS]: files.written[APPROVALS] ?? '' } } };
    const { plugins } = await listed(again);
    expect(namesOf(plugins)).toEqual(ALL);
  });
});
