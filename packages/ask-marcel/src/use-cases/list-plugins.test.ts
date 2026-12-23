import { describe, expect, it } from 'bun:test';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { hashOf } from '../domain/plugin-receipt.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { accountedOf, createListPlugins } from './list-plugins.ts';

const FOLDER = '.auto-chef/plugins';

// The fields that `plugins` adds to a plugin with no always line and no Proof line: the hash of its file text.
const listed = (text: string): { readonly always: false; readonly hash: string; readonly proof: null } => ({ always: false, hash: hashOf(text), proof: null });
const NO_FRONT_MATTER = 'the file must start with a front matter block between two --- lines';

// The rules hold a line that looks like a field: only the front matter block gives the fields.
const transcripts = [
  '---',
  'name: transcripts',
  'kind: agent   # the agent obeys the rules',
  'enabled: true',
  '---',
  '## Collect',
  '- Always download each new transcript.',
  'kind: internal and external meetings',
  '',
].join('\n');
const transcriptsRules = '## Collect\n- Always download each new transcript.\nkind: internal and external meetings';
const tickets = ['---', 'name: tickets', 'kind: script', 'run: bun tools/tickets.ts', 'enabled: false', '---', '## Read', '- Read the open tickets.'].join('\n');

const fileNameReason = (file: string): string =>
  `the file name must be lower-case letters, digits and hyphens, with a letter first, not "${file}": rename the file, or move a file that is not a plugin out of plugins/`;

const invalidTexts = {
  'metrics.md': '---\nname: metrics\nkind: robot\n---\nrules',
  'no-kind.md': '---\nname: alerts\n---\nrules',
  'notes.md': 'no front matter here',
  'open.md': '---\nname: open\nkind: agent',
  'late.md': 'name: late\n---\nkind: agent\n---\nrules',
};

// Research tools: a tool plugin is used for research only, a source with a Research section is also a research tool.
const cloudLogs = [
  '---',
  'name: cloud-logs',
  'kind: tool   # research only',
  'command: cloudcli',
  '---',
  '## Rules',
  '- Use it for the cause of an error.',
  '## Research',
  '',
  '- Tools: `cloudcli logs query --store app-prod`.',
  '- Limits: read-only, 24 hours in one query.',
].join('\n');
const codeCommits = [
  '---',
  'name: code-commits',
  'kind: script',
  'run: bun --cwd C:/collectors sync-all.ts',
  '---',
  '## Collect',
  '- Update the clones.',
  '## Research',
  '- Tools: `git log -S "statusRule" --oneline`.',
  '### Example',
  '- When did the status rule change?',
  '',
  '## Rules',
  '- Never fetch.',
].join('\n');
const crm = '---\nname: crm\nkind: tool\n---\n## Research\n- Tools: the MCP tool `crm_search`.';
const oldDatabase = '---\nname: old-database\nkind: tool\nenabled: false\n---\n## Research\n- Tools: `bun db-read.ts`.';
const ledger = '---\nname: ledger\nkind: tool\ncommand: bun\n---\nThe ledger of the finance team.\n## Rules\n- Read only.';
const emptyResearch = '---\nname: empty\nkind: tool\n---\n## Research\n\n## Rules\n- Read only.';
const NO_RESEARCH = 'a tool plugin needs a ## Research section with its commands';
const logsResearch = '- Tools: `cloudcli logs query --store app-prod`.\n- Limits: read-only, 24 hours in one query.';
const commitsResearch = '- Tools: `git log -S "statusRule" --oneline`.\n### Example\n- When did the status rule change?';

const scriptWithTimeout = (name: string, minutes: string): string => `---\nname: ${name}\nkind: script\nrun: bun ${name}.ts\ntimeout_minutes: ${minutes}   # minutes\n---\n## Read`;
const timeoutReason = (value: string): string => `timeout_minutes must be a whole number from 1 to 120, not "${value}"`;

const rule = (name: string, ...lines: ReadonlyArray<string>): string => ['---', `name: ${name}`, 'kind: rule', ...lines].join('\n');
const pathsOf = (texts: Readonly<Record<string, string>>): Record<string, string> => Object.fromEntries(Object.entries(texts).map(([file, text]) => [`${FOLDER}/${file}`, text]));

describe('listing the plugin files of the workspace', () => {
  it('a plugin file in the plugins folder is on: it is listed with its name, its kind and its rules', async () => {
    const files = createFilesFake({ folders: { [FOLDER]: ['transcripts.md'] }, texts: { [`${FOLDER}/transcripts.md`]: transcripts } });
    const logger = createLoggerFake();

    const list = await createListPlugins({ files, logger, pluginsFolder: FOLDER })();

    expect(list).toEqual({
      ok: true,
      value: {
        plugins: [{ ...listed(transcripts), name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: transcriptsRules }],
        invalid: [],
        research: [],
        rules: [],
        noProof: ['transcripts'],
      },
    });
    expect(logger.calls).toEqual([{ level: 'info', event: 'plugins.listed', meta: { plugins: 1, invalid: 0 } }]);
  });

  it('an old enabled line is an unknown key: a plugin file with enabled false in the plugins folder is on', async () => {
    const files = createFilesFake({ folders: { [FOLDER]: ['tickets.md'] }, texts: { [`${FOLDER}/tickets.md`]: tickets } });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    const ticketsPlugin = {
      ...listed(tickets),
      name: pluginNameUnsafe('tickets'),
      kind: 'script' as const,
      rules: '## Read\n- Read the open tickets.',
      run: 'bun tools/tickets.ts',
    };
    expect(list).toEqual({ ok: true, value: { plugins: [ticketsPlugin], invalid: [], research: [], rules: [], noProof: [] } });
  });

  it('the file name is the plugin name: an old name line is ignored, and keep_days goes with the file name', async () => {
    const files = createFilesFake({
      folders: { [FOLDER]: ['tickets.md'] },
      texts: { [`${FOLDER}/tickets.md`]: '---\nname: other-name\nkind: script\nrun: bun tickets.ts\nkeep_days: 7\n---\n## Read' },
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.plugins).toEqual([
      {
        ...listed('---\nname: other-name\nkind: script\nrun: bun tickets.ts\nkeep_days: 7\n---\n## Read'),
        name: pluginNameUnsafe('tickets'),
        kind: 'script',
        run: 'bun tickets.ts',
        keepDays: 7,
        rules: '## Read',
      },
    ]);
  });

  it('each .md file of the plugins folder is a plugin, README.md and a name that starts with _ too, and the other files are not read', async () => {
    const names = ['tickets.md', 'README.md', 'readme.md', '_draft.md', 'notes.txt', 'tickets.md.bak'];
    const files = createFilesFake({
      folders: { [FOLDER]: names },
      texts: Object.fromEntries(names.map((name) => [`${FOLDER}/${name}`, name === 'tickets.md' ? tickets : 'no front matter here'])),
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.plugins.map((plugin) => plugin.name)).toEqual([pluginNameUnsafe('tickets')]);
    expect(list.ok && list.value.invalid).toEqual([
      { file: 'README.md', reason: fileNameReason('README.md') },
      { file: 'readme.md', reason: NO_FRONT_MATTER },
      { file: '_draft.md', reason: fileNameReason('_draft.md') },
    ]);
  });

  it('a file name that is not lower-case letters, digits and hyphens with a letter first is invalid, and the reason tells the owner to rename or move the file', async () => {
    const names = ['Tickets.md', 'my plugin.md', '2024-notes.md', '-x.md', 'tickets_old.md', '.md', 'crm.md'];
    const files = createFilesFake({ folders: { [FOLDER]: names }, texts: Object.fromEntries(names.map((name) => [`${FOLDER}/${name}`, crm])) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.plugins.map((plugin) => plugin.name)).toEqual([pluginNameUnsafe('crm')]);
    expect(list.ok && list.value.invalid).toEqual(names.slice(0, -1).map((file) => ({ file, reason: fileNameReason(file) })));
    expect(fileNameReason('Tickets.md')).toBe(
      'the file name must be lower-case letters, digits and hyphens, with a letter first, not "Tickets.md": rename the file, or move a file that is not a plugin out of plugins/'
    );
  });

  it('a plugin file with no front matter or an unknown kind is reported as invalid with its file name, and the other plugins still load', async () => {
    const files = createFilesFake({
      folders: { [FOLDER]: [...Object.keys(invalidTexts), 'gone.md', 'transcripts.md'] },
      texts: { ...pathsOf(invalidTexts), [`${FOLDER}/transcripts.md`]: transcripts },
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list).toEqual({
      ok: true,
      value: {
        plugins: [{ ...listed(transcripts), name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: transcriptsRules }],
        invalid: [
          { file: 'metrics.md', reason: 'kind must be script, agent, tool or rule, not "robot"' },
          { file: 'no-kind.md', reason: 'kind must be script, agent, tool or rule, not ""' },
          { file: 'notes.md', reason: NO_FRONT_MATTER },
          { file: 'open.md', reason: NO_FRONT_MATTER },
          { file: 'late.md', reason: NO_FRONT_MATTER },
          { file: 'gone.md', reason: `no such path: ${FOLDER}/gone.md` },
        ],
        research: [],
        rules: [],
        noProof: ['transcripts'],
      },
    });
  });

  it('when the plugins folder cannot be read, the command stops with the folder error', async () => {
    const files = createFilesFake({ failListWith: { kind: 'read-failed', path: FOLDER, message: 'access denied' } });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list).toEqual({ ok: false, error: { step: 'listPlugins', cause: 'read-failed', message: 'access denied' } });
  });

  it('a script plugin with no run command is reported as invalid', async () => {
    const files = createFilesFake({
      folders: { [FOLDER]: ['commits.md', 'alerts.md'] },
      texts: {
        [`${FOLDER}/commits.md`]: '---\nname: commits\nkind: script\nrun: bun C:/tools/commits.ts --since 2d   # each run\n---\n## Read\n- Read the summary.',
        [`${FOLDER}/alerts.md`]: '---\nname: alerts\nkind: script\n---\n## Read\n- Read the alerts.',
      },
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list).toEqual({
      ok: true,
      value: {
        plugins: [
          {
            ...listed('---\nname: commits\nkind: script\nrun: bun C:/tools/commits.ts --since 2d   # each run\n---\n## Read\n- Read the summary.'),
            name: pluginNameUnsafe('commits'),
            kind: 'script',
            rules: '## Read\n- Read the summary.',
            run: 'bun C:/tools/commits.ts --since 2d',
          },
        ],
        invalid: [{ file: 'alerts.md', reason: 'a script plugin needs a run line with its command' }],
        research: [],
        rules: [],
        noProof: [],
      },
    });
  });

  it('a script plugin whose run has a quote that is not closed is reported as invalid, and a quoted path with spaces is valid', async () => {
    const files = createFilesFake({
      folders: { [FOLDER]: ['sync.md', 'broken.md'] },
      texts: {
        [`${FOLDER}/sync.md`]: ['---', 'name: sync', 'kind: script', 'run: "C:/My Tools/sync.exe"  --since 2d', '---', '## Read'].join('\n'),
        [`${FOLDER}/broken.md`]: ['---', 'name: broken', 'kind: script', 'run: "C:/My Tools/sync.exe --since 2d', '---', '## Read'].join('\n'),
      },
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.plugins.map((plugin) => plugin.name)).toEqual([pluginNameUnsafe('sync')]);
    expect(list.ok && list.value.invalid).toEqual([{ file: 'broken.md', reason: 'run has a quote that is not closed' }]);
  });

  it('a tool plugin loads as a tool with its program, and the research list gives each tool and each source with a Research section, an old enabled false line too', async () => {
    const files = createFilesFake({
      folders: { [FOLDER]: ['cloud-logs.md', 'code-commits.md', 'transcripts.md', 'crm.md', 'old-database.md'] },
      texts: pathsOf({ 'cloud-logs.md': cloudLogs, 'code-commits.md': codeCommits, 'transcripts.md': transcripts, 'crm.md': crm, 'old-database.md': oldDatabase }),
    });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    const logsRules = `## Rules\n- Use it for the cause of an error.\n## Research\n\n${logsResearch}`;
    const commitsRules = `## Collect\n- Update the clones.\n## Research\n${commitsResearch}\n\n## Rules\n- Never fetch.`;
    expect(list).toEqual({
      ok: true,
      value: {
        plugins: [
          { ...listed(cloudLogs), name: pluginNameUnsafe('cloud-logs'), kind: 'tool', command: 'cloudcli', rules: logsRules },
          { ...listed(codeCommits), name: pluginNameUnsafe('code-commits'), kind: 'script', run: 'bun --cwd C:/collectors sync-all.ts', rules: commitsRules },
          { ...listed(transcripts), name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: transcriptsRules },
          { ...listed(crm), name: pluginNameUnsafe('crm'), kind: 'tool', rules: '## Research\n- Tools: the MCP tool `crm_search`.' },
          { ...listed(oldDatabase), name: pluginNameUnsafe('old-database'), kind: 'tool', rules: '## Research\n- Tools: `bun db-read.ts`.' },
        ],
        invalid: [],
        research: [
          { name: 'cloud-logs', kind: 'tool', research: logsResearch },
          { name: 'code-commits', kind: 'script', research: commitsResearch },
          { name: 'crm', kind: 'tool', research: '- Tools: the MCP tool `crm_search`.' },
          { name: 'old-database', kind: 'tool', research: '- Tools: `bun db-read.ts`.' },
        ],
        rules: [],
        noProof: ['transcripts'],
      },
    });
  });

  it('a tool plugin with no Research section, or an empty one, is reported as invalid', async () => {
    const files = createFilesFake({ folders: { [FOLDER]: ['ledger.md', 'empty.md'] }, texts: pathsOf({ 'ledger.md': ledger, 'empty.md': emptyResearch }) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    const invalid = [
      { file: 'ledger.md', reason: NO_RESEARCH },
      { file: 'empty.md', reason: NO_RESEARCH },
    ];
    expect(list).toEqual({ ok: true, value: { plugins: [], invalid, research: [], rules: [], noProof: [] } });
  });

  it('a workspace with no plugins folder has no plugins, so that plugins lists none and collect updates only the store', async () => {
    const list = await createListPlugins({ files: createFilesFake(), logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list).toEqual({ ok: true, value: { plugins: [], invalid: [], research: [], rules: [], noProof: [] } });
  });

  it('a script plugin with timeout_minutes from 1 to 120 keeps that time limit, and any other value makes the plugin invalid', async () => {
    const texts = {
      'slow.md': scriptWithTimeout('slow', '120'),
      'quick.md': scriptWithTimeout('quick', '1'),
      'zero.md': scriptWithTimeout('zero', '0'),
      'big.md': scriptWithTimeout('big', '121'),
      'word.md': scriptWithTimeout('word', 'ten'),
      'half.md': scriptWithTimeout('half', '2.5'),
    };
    const files = createFilesFake({ folders: { [FOLDER]: Object.keys(texts) }, texts: pathsOf(texts) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list).toEqual({
      ok: true,
      value: {
        plugins: [
          { ...listed(texts['slow.md']), name: pluginNameUnsafe('slow'), kind: 'script', run: 'bun slow.ts', timeoutMinutes: 120, rules: '## Read' },
          { ...listed(texts['quick.md']), name: pluginNameUnsafe('quick'), kind: 'script', run: 'bun quick.ts', timeoutMinutes: 1, rules: '## Read' },
        ],
        invalid: [
          { file: 'zero.md', reason: timeoutReason('0') },
          { file: 'big.md', reason: timeoutReason('121') },
          { file: 'word.md', reason: timeoutReason('ten') },
          { file: 'half.md', reason: timeoutReason('2.5') },
        ],
        research: [],
        rules: [],
        noProof: [],
      },
    });
  });

  it('a plugin file with keep_days keeps it for tidy, and a value that is not a whole number of 1 or more is left out, so that the data of the plugin stays', async () => {
    const texts = {
      'tickets.md': '---\nname: tickets\nkind: script\nrun: bun tickets.ts\nkeep_days: 7\n---\n## Read',
      'transcripts.md': '---\nname: transcripts\nkind: agent\nkeep_days: 1\n---\n## Read',
      'commits.md': '---\nname: commits\nkind: script\nrun: bun commits.ts\nkeep_days: 0\n---\n## Read',
      'alerts.md': '---\nname: alerts\nkind: agent\nkeep_days: a week\n---\n## Read',
      'logs.md': '---\nname: logs\nkind: agent\nkeep_days: 1.5\n---\n## Read',
    };
    const files = createFilesFake({ folders: { [FOLDER]: Object.keys(texts) }, texts: pathsOf(texts) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    const keepDays = list.ok ? list.value.plugins.map((plugin) => `${plugin.name}: ${String(plugin.keepDays)}`) : [];
    expect(keepDays).toEqual(['tickets: 7', 'transcripts: 1', 'commits: undefined', 'alerts: undefined', 'logs: undefined']);
  });

  it('each rule plugin is in the rules list with its steps, its Rules text and its Map text, sorted by name, an old enabled false line too', async () => {
    const delegateRules = '- A topic that the owner does not keep is a delegation.\n- Write a short hand-over mail.';
    const delegateMap = '| Topic | Role |\n|:---|:---|\n| Invoices | Finance |';
    const texts = {
      'team-goals.md': ['---', 'name: team-goals', 'kind: rule', 'steps: plan', '---', '## Rules', '- Each plan row names its team goal.', '## Research', '- Tools: x.'].join('\n'),
      'delegate.md': ['---', 'name: delegate', 'kind: rule', 'steps: triage,  write', '---', '## Rules', delegateRules, '', '## Map', delegateMap].join('\n'),
      'old-rule.md': ['---', 'name: old-rule', 'kind: rule', 'enabled: false', 'steps: plan', '---', '## Rules', '- Old.'].join('\n'),
    };
    const files = createFilesFake({ folders: { [FOLDER]: Object.keys(texts) }, texts: pathsOf(texts) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.rules).toEqual([
      { name: 'delegate', steps: ['triage', 'write'], rules: delegateRules, map: delegateMap },
      { name: 'old-rule', steps: ['plan'], rules: '- Old.', map: null },
      { name: 'team-goals', steps: ['plan'], rules: '- Each plan row names its team goal.', map: null },
    ]);
    expect(list.ok && [list.value.invalid, list.value.research]).toEqual([[], []]);
  });

  it('a rule plugin needs steps of the run and a Rules section, and it can start no program', async () => {
    const texts = {
      'no-steps.md': rule('no-steps', '---', '## Rules', '- A rule.'),
      'bad-step.md': rule('bad-step', 'steps: triage, collect', '---', '## Rules', '- A rule.'),
      'no-rules.md': rule('no-rules', 'steps: plan', '---', '## Map', '| a | b |'),
      'empty-rules.md': rule('empty-rules', 'steps: plan', '---', '## Rules', '', '## Map'),
      'with-run.md': rule('with-run', 'steps: plan', 'run: bun x.ts', '---', '## Rules', '- A rule.'),
      'with-output.md': rule('with-output', 'steps: plan', 'output: data/x', '---', '## Rules', '- A rule.'),
      'with-timeout.md': rule('with-timeout', 'steps: plan', 'timeout_minutes: 5', '---', '## Rules', '- A rule.'),
      'with-command.md': rule('with-command', 'steps: plan', 'command: cloudcli', '---', '## Rules', '- A rule.'),
    };
    const files = createFilesFake({ folders: { [FOLDER]: Object.keys(texts) }, texts: pathsOf(texts) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    expect(list.ok && list.value.invalid).toEqual([
      { file: 'no-steps.md', reason: 'a rule plugin needs a steps line' },
      { file: 'bad-step.md', reason: 'steps must name triage, research, decisions, write or plan, not "collect"' },
      { file: 'no-rules.md', reason: 'a rule plugin needs a ## Rules section' },
      { file: 'empty-rules.md', reason: 'a rule plugin needs a ## Rules section' },
      { file: 'with-run.md', reason: 'a rule plugin cannot start a program: remove run' },
      { file: 'with-output.md', reason: 'a rule plugin cannot start a program: remove output' },
      { file: 'with-timeout.md', reason: 'a rule plugin cannot start a program: remove timeout_minutes' },
      { file: 'with-command.md', reason: 'a rule plugin cannot start a program: remove command' },
    ]);
  });

  it('P7: each plugin has the hash of its file, its Proof line and always; noProof names each rule or agent plugin with no Proof line', async () => {
    const copy = rule('plan-copy', 'steps: plan', 'always: true   # a time of the day', '---', '## Rules', '- Copy the plan.', '- **Proof:**  the copy on the task  ');
    const goals = rule('team-goals', 'steps: plan', 'always: yes', '---', '## Rules', '- Make the sheet.');
    const notes = '---\nkind: agent\n---\n- **Proof:**\n- No text after the label.';
    const texts = { 'plan-copy.md': copy, 'team-goals.md': goals, 'notes.md': notes, 'tickets.md': tickets };
    const files = createFilesFake({ folders: { [FOLDER]: Object.keys(texts) }, texts: pathsOf(texts) });

    const list = await createListPlugins({ files, logger: createLoggerFake(), pluginsFolder: FOLDER })();

    const plugins = list.ok ? list.value.plugins : [];
    expect(plugins.map(({ name, hash, proof, always }) => ({ name, hash, proof, always }))).toEqual([
      { name: pluginNameUnsafe('plan-copy'), hash: hashOf(copy), proof: 'the copy on the task', always: true },
      { name: pluginNameUnsafe('team-goals'), hash: hashOf(goals), proof: null, always: false },
      { name: pluginNameUnsafe('notes'), hash: hashOf(notes), proof: null, always: false },
      { name: pluginNameUnsafe('tickets'), hash: hashOf(tickets), proof: null, always: false },
    ]);
    expect(list.ok && list.value.noProof).toEqual(['team-goals', 'notes']);
    expect(accountedOf(plugins)).toEqual([
      { name: 'plan-copy', hash: hashOf(copy), always: true },
      { name: 'team-goals', hash: hashOf(goals), always: false },
      { name: 'notes', hash: hashOf(notes), always: false },
    ]);
  });
});
