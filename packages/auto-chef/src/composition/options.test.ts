import { describe, expect, it } from 'bun:test';
import type { Options } from './options.ts';
import { parseOptions, USAGE } from './options.ts';

// The first line of the reason for a refused command line, or '' when the command line is accepted.
const refused = (argv: ReadonlyArray<string>): string => {
  const parsed = parseOptions(argv, 'C:/here');
  return parsed.ok ? '' : (parsed.error.message.split(String.fromCodePoint(10))[0] ?? '');
};

// The options of store-prune in the workspace C:/work.
const prune = (mode: 'dry-run' | 'apply' | 'off', days: number, keepFolders: ReadonlyArray<string>): Options => ({
  command: 'store-prune',
  workspace: 'C:/work',
  home: 'C:/work/.auto-chef',
  store: 'C:/work/.auto-chef/store',
  marker: 'C:/work/.auto-chef/store-sync.json',
  mode,
  days,
  keepFolders,
});

const apply = (...flags: ReadonlyArray<string>): ReadonlyArray<string> => ['write', 'apply', '--workspace', 'C:/work', ...flags];
const undo = (...flags: ReadonlyArray<string>): ReadonlyArray<string> => ['write', 'undo', '--workspace', 'C:/work', ...flags];

describe('reading the command line', () => {
  it('plugins with a workspace reads the plugin files of that workspace, and with no flag it uses the current folder', () => {
    expect(parseOptions(['plugins', '--workspace', 'C:/work'], 'C:/here')).toEqual({ ok: true, value: { command: 'plugins', pluginsFolder: 'C:/work/.auto-chef/plugins' } });
    expect(parseOptions(['plugins'], 'C:/here')).toEqual({ ok: true, value: { command: 'plugins', pluginsFolder: 'C:/here/.auto-chef/plugins' } });
  });

  it('--version asks for the version of auto-chef, and paths asks where the tools of the package are; the two need no workspace', () => {
    expect(parseOptions(['--version'], 'C:/here')).toEqual({ ok: true, value: { command: 'version' } });
    expect(parseOptions(['paths', '--workspace', 'C:/work'], 'C:/here')).toEqual({ ok: true, value: { command: 'paths' } });
    expect(USAGE).toContain('auto-chef --version');
    expect(USAGE).toContain('auto-chef paths');
  });

  it('context-file names the context folder of the workspace and the thread, and with no workspace it uses the current folder', () => {
    const thread = 'AAQkADAwATM3ZmYAZS0xYWE2LTU0ZjktMDACLTAwCgAQAJcGs0RkvW5Gm0VDUQ3pfDUAAQAA=';

    expect(parseOptions(['context-file', '--thread', thread, '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'context-file', contextFolder: 'C:/work/.auto-chef/context', thread },
    });
    expect(parseOptions(['context-file', '--thread', 'abc'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'context-file', contextFolder: 'C:/here/.auto-chef/context', thread: 'abc' },
    });
    expect(USAGE).toContain('auto-chef context-file --thread <conversationId> [--workspace <folder>]');
  });

  it('context-file with no --thread, an empty thread or a thread of spaces only is refused', () => {
    const reason = 'context-file needs --thread <conversationId>, the id of the mail thread';

    expect([refused(['context-file']), refused(['context-file', '--thread', '']), refused(['context-file', '--thread', ' '.repeat(3)])]).toEqual([reason, reason, reason]);
  });

  it('store-prune is a dry run with the days and each kept folder; --apply keeps the limit, and --off removes it', () => {
    expect(parseOptions(['store-prune', '--days', '30', '--keep-folder', 'Waiting for others', '--keep-folder', 'Act', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: prune('dry-run', 30, ['Waiting for others', 'Act']),
    });
    expect(parseOptions(['store-prune', '--days', '14', '--apply', '--workspace', 'C:/work'], 'C:/here')).toEqual({ ok: true, value: prune('apply', 14, []) });
    expect(parseOptions(['store-prune', '--off', '--workspace', 'C:/work'], 'C:/here')).toEqual({ ok: true, value: prune('off', 0, []) });
    expect(USAGE).toContain('auto-chef store-prune --days <n> [--keep-folder <name>]... [--apply] | --off [--workspace <folder>] [--store <folder>]');
  });

  it('store-prune with no days, days out of range, an empty kept folder, or both --apply and --off is refused', () => {
    const days = 'store-prune needs --days <n>, a whole number from 1 to 36500 (or --off)';

    expect([refused(['store-prune']), refused(['store-prune', '--days', '0']), refused(['store-prune', '--days', '36501']), refused(['store-prune', '--days', '7.5'])]).toEqual([
      days,
      days,
      days,
      days,
    ]);
    expect(refused(['store-prune', '--days', '30', '--keep-folder'])).toBe('store-prune --keep-folder needs the name of a mail folder');
    expect(refused(['store-prune', '--days', '30', '--keep-folder', ' '])).toBe('store-prune --keep-folder needs the name of a mail folder');
    expect(refused(['store-prune', '--days', '30', '--apply', '--off'])).toBe('store-prune takes --apply or --off, not both');
  });

  it('items applies an operations file, or with no --input lists the open items', () => {
    expect(parseOptions(['items', '--input', 'C:/work/ops.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'items', home: 'C:/work/.auto-chef', store: 'C:/work/.auto-chef/store', inputFile: 'C:/work/ops.json' },
    });
    expect(parseOptions(['items', '--store', 'D:/store'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'items', home: 'C:/here/.auto-chef', store: 'D:/store', inputFile: '' },
    });
    expect(USAGE).toContain('auto-chef items [--input <file>] [--workspace <folder>] [--store <folder>]');
  });

  it('plan writes the week file from the collect file and the text of the agent; it needs both files', () => {
    expect(parseOptions(['plan', '--collect', 'C:/work/collect.json', '--text', 'C:/work/text.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'plan',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        collectFile: 'C:/work/collect.json',
        textFile: 'C:/work/text.json',
      },
    });
    expect(parseOptions(['plan', '--collect', 'C:/work/collect.json'], 'C:/here')).toEqual({
      ok: false,
      error: { message: `plan needs --text <file>, the JSON of the text of the agent\n\n${USAGE}` },
    });
    expect(parseOptions(['plan', '--text', 'C:/work/text.json'], 'C:/here')).toEqual({
      ok: false,
      error: { message: `plan needs --collect <file>, the JSON that collect printed\n\n${USAGE}` },
    });
    expect(USAGE).toContain('auto-chef plan --collect <file> --text <file> [--workspace <folder>] [--store <folder>]');
  });

  it('write plan makes the write batch of a run from its collect file; write needs a word that it knows', () => {
    const asked = ['write', 'plan', '--collect', 'C:/work/collect.json', '--workspace', 'C:/work'];
    const value: Options = { command: 'write-plan', workspace: 'C:/work', home: 'C:/work/.auto-chef', collectFile: 'C:/work/collect.json' };

    expect(parseOptions(asked, 'C:/here')).toEqual({ ok: true, value });
    expect(refused(['write', 'plan'])).toBe('write plan needs --collect <file>, the JSON that collect printed');
    expect(refused(['write'])).toBe('write needs a word: plan, apply or undo');
    expect(refused(['write', 'send', '--collect', 'C:/work/collect.json'])).toBe('write needs a word: plan, apply or undo');
    expect(refused(['write-plan', '--collect', 'C:/work/collect.json'])).toBe('unknown command: write-plan');
    expect(USAGE).toContain('auto-chef write plan --collect <file> [--workspace <folder>]');
  });

  it('write apply needs the id of a batch, and takes the numbers of the lines that the owner took out', () => {
    const place = { workspace: 'C:/work', home: 'C:/work/.auto-chef', store: 'C:/work/.auto-chef/store' };
    const value: Options = { command: 'write-apply', ...place, batch: '2026-12-17T09-15-00Z', without: [] };
    const batch = ['--batch', '2026-12-17T09-15-00Z'];

    expect(parseOptions(apply(...batch), 'C:/here')).toEqual({ ok: true, value });
    expect(parseOptions(apply(...batch, '--without', '3,17'), 'C:/here')).toEqual({ ok: true, value: { ...value, without: [3, 17] } });
    const noBatch = 'write apply needs --batch <id>, the id that write plan printed';
    expect(refused(apply())).toBe(noBatch);
    for (const id of ['../../items', '2026-12-17', 'x2026-12-17T09-15-00Z', '2026-12-17T09-15-00Z.json', '2026-99-17T09-15-00Z'])
      expect(refused(apply('--batch', id))).toBe(noBatch);
    const noLines = 'write apply --without needs line numbers with commas between them, for example 3,7';
    for (const lines of ['', '3;7', '0', '3,', 'all', '--workspace', '99999999999999999999']) expect(refused(apply(...batch, '--without', lines))).toBe(noLines);
    expect(refused(apply(...batch, '--without'))).toBe(noLines);
    expect(USAGE).toContain('auto-chef write apply --batch <id> [--without <numbers>] [--workspace <folder>] [--store <folder>]');
  });

  it('write undo needs the id of a batch; --apply does the undo, and --lines takes the numbers of some lines', () => {
    const value: Options = { command: 'write-undo', workspace: 'C:/work', home: 'C:/work/.auto-chef', batch: '2026-12-17T09-15-00Z', lines: [], apply: false };
    const batch = ['--batch', '2026-12-17T09-15-00Z'];

    expect(parseOptions(undo(...batch), 'C:/here')).toEqual({ ok: true, value });
    expect(parseOptions(undo(...batch, '--apply', '--lines', '3,7'), 'C:/here')).toEqual({ ok: true, value: { ...value, lines: [3, 7], apply: true } });
    expect(refused(undo('--batch', '../items'))).toBe('write undo needs --batch <id>, the id that write plan printed');
    for (const lines of ['', '3;7', '0']) expect(refused(undo(...batch, '--lines', lines))).toBe('write undo --lines needs line numbers with commas between them, for example 3,7');
    expect(refused(['write', 'send'])).toBe('write needs a word: plan, apply or undo');
    expect(USAGE).toContain('auto-chef write undo --batch <id> [--apply] [--lines <numbers>] [--workspace <folder>]');
  });

  it('an unknown command, or no command, is refused with the usage text', () => {
    expect(parseOptions(['explode'], 'C:/here')).toEqual({ ok: false, error: { message: `unknown command: explode\n\n${USAGE}` } });
    expect(parseOptions([], 'C:/here')).toEqual({ ok: false, error: { message: `no command\n\n${USAGE}` } });
    expect(USAGE).toContain('plugins [--workspace <folder>]');
  });

  it('check with a workspace reads the plugin files and the memory files of that workspace', () => {
    expect(parseOptions(['check', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'check',
        pluginsFolder: 'C:/work/.auto-chef/plugins',
        memoryFolder: 'C:/work/.auto-chef/memory',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        home: 'C:/work/.auto-chef',
        oldHome: 'C:/work/.auto-claw',
      },
    });
    expect(USAGE).toContain('check [--workspace <folder>] [--store <folder>]');
  });

  it('collect reads the plugins of the workspace and updates its store, or the store that the command line names', () => {
    expect(parseOptions(['collect', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'collect',
        pluginsFolder: 'C:/work/.auto-chef/plugins',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
      },
    });
    expect(parseOptions(['collect', '--store', 'D:/kb'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'collect',
        pluginsFolder: 'C:/here/.auto-chef/plugins',
        workspace: 'C:/here',
        home: 'C:/here/.auto-chef',
        store: 'D:/kb',
        marker: 'C:/here/.auto-chef/store-sync.json',
      },
    });
    expect(USAGE).toContain('collect [--workspace <folder>] [--store <folder>]');
  });

  it('changes reads the collect file, the state of the workspace and its store, or the store that the command line names', () => {
    expect(parseOptions(['changes', '--collect', 'C:/work/collect.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'changes',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        collectFile: 'C:/work/collect.json',
        pluginsFolder: 'C:/work/.auto-chef/plugins',
        workspace: 'C:/work',
        marker: 'C:/work/.auto-chef/store-sync.json',
      },
    });
    expect(parseOptions(['changes', '--collect', 'c.json', '--store', 'D:/kb'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'changes',
        home: 'C:/here/.auto-chef',
        store: 'D:/kb',
        collectFile: 'c.json',
        pluginsFolder: 'C:/here/.auto-chef/plugins',
        workspace: 'C:/here',
        marker: 'C:/here/.auto-chef/store-sync.json',
      },
    });
    expect(parseOptions(['changes'], 'C:/here')).toEqual({ ok: false, error: { message: `changes needs --collect <file>, the JSON that collect printed\n\n${USAGE}` } });
    expect(USAGE).toContain('changes --collect <file> [--workspace <folder>] [--store <folder>]');
  });

  it('reading reads the collect file, the store and the plugins of the workspace, and --after names the run folder of phase 1', () => {
    expect(parseOptions(['reading', '--collect', 'C:/work/collect.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'reading',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        collectFile: 'C:/work/collect.json',
        pluginsFolder: 'C:/work/.auto-chef/plugins',
        after: null,
      },
    });
    const phase2 = parseOptions(['reading', '--collect', 'c.json', '--after', 'C:/work/.auto-chef/runs/2026-12-18T03-00-00Z'], 'C:/work');
    expect(phase2.ok && phase2.value.command === 'reading' && phase2.value.after).toBe('C:/work/.auto-chef/runs/2026-12-18T03-00-00Z');
    expect(parseOptions(['reading'], 'C:/here')).toEqual({ ok: false, error: { message: `reading needs --collect <file>, the JSON that collect printed\n\n${USAGE}` } });
    expect(USAGE).toContain('auto-chef reading --collect <file> [--after <phase 1 run folder>] [--workspace <folder>] [--store <folder>]');
  });

  it('reading-check reads the collect file of the run, and with no collect file it is refused', () => {
    expect(parseOptions(['reading-check', '--collect', 'c.json'], 'C:/work')).toEqual({
      ok: true,
      value: { command: 'reading-check', home: 'C:/work/.auto-chef', collectFile: 'c.json' },
    });
    expect(parseOptions(['reading-check'], 'C:/here')).toEqual({
      ok: false,
      error: { message: `reading-check needs --collect <file>, the JSON that collect printed\n\n${USAGE}` },
    });
    expect(USAGE).toContain('auto-chef reading-check --collect <file> [--workspace <folder>]');
  });

  it('done reads the collect file that the command line names, and with no collect file it is refused with the usage text', () => {
    expect(parseOptions(['done', '--collect', 'C:/work/collect.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'done',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        collectFile: 'C:/work/collect.json',
        pluginsFolder: 'C:/work/.auto-chef/plugins',
        pluginsFile: null,
        noReceipt: null,
      },
    });
    expect(parseOptions(['done'], 'C:/here')).toEqual({ ok: false, error: { message: `done needs --collect <file>, the JSON that collect printed\n\n${USAGE}` } });
    const withInput = parseOptions(['done', '--collect', 'c.json', '--plugins', 'run/plugins-input.json'], 'C:/work');
    expect(withInput.ok && withInput.value).toMatchObject({ pluginsFile: 'run/plugins-input.json', noReceipt: null });
    const byHand = parseOptions(['done', '--collect', 'c.json', '--no-receipt', 'closed by hand'], 'C:/work');
    expect(byHand.ok && byHand.value).toMatchObject({ pluginsFile: null, noReceipt: 'closed by hand' });
    expect(parseOptions(['done', '--collect', 'c.json', '--plugins', 'p.json', '--no-receipt', 'x'], 'C:/work')).toEqual({
      ok: false,
      error: { message: `done takes --plugins or --no-receipt, not both\n\n${USAGE}` },
    });
    expect(USAGE).toContain('done --collect <file> [--plugins <file> | --no-receipt <reason>] [--workspace <folder>] [--store <folder>]');
  });

  it('tidy cleans the workspace, and it deletes the old archive months only with the delete-archives flag', () => {
    expect(parseOptions(['tidy', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'tidy', pluginsFolder: 'C:/work/.auto-chef/plugins', home: 'C:/work/.auto-chef', deleteArchives: false },
    });
    expect(parseOptions(['tidy', '--delete-archives'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'tidy', pluginsFolder: 'C:/here/.auto-chef/plugins', home: 'C:/here/.auto-chef', deleteArchives: true },
    });
    expect(USAGE).toContain('tidy [--workspace <folder>] [--delete-archives]');
  });

  it('snapshot reads the collect file and the input file of the skill, and it is refused without one of them', () => {
    expect(parseOptions(['snapshot', '--collect', 'c.json', '--input', 'in.json', '--workspace', 'C:/work'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'snapshot', home: 'C:/work/.auto-chef', collectFile: 'c.json', inputFile: 'in.json' },
    });
    expect(parseOptions(['snapshot', '--collect', 'c.json'], 'C:/here')).toEqual({
      ok: false,
      error: { message: `snapshot needs --input <file>, the JSON of what the run proposed\n\n${USAGE}` },
    });
    expect(parseOptions(['snapshot', '--input', 'in.json'], 'C:/here')).toEqual({
      ok: false,
      error: { message: `snapshot needs --collect <file>, the JSON that collect printed\n\n${USAGE}` },
    });
    expect(USAGE).toContain('snapshot --collect <file> --input <file> [--workspace <folder>]');
  });

  it('diff reads the collect file, the workspace and the store', () => {
    expect(parseOptions(['diff', '--collect', 'c.json', '--store', 'D:/kb'], 'C:/here')).toEqual({
      ok: true,
      value: { command: 'diff', home: 'C:/here/.auto-chef', store: 'D:/kb', collectFile: 'c.json' },
    });
    expect(parseOptions(['diff'], 'C:/here')).toEqual({ ok: false, error: { message: `diff needs --collect <file>, the JSON that collect printed\n\n${USAGE}` } });
    expect(USAGE).toContain('diff --collect <file> [--workspace <folder>] [--store <folder>]');
  });

  it('store-setup reads the first day and the decant source flags, and refuses a flag that is not a source or no source at all', () => {
    const argv = ['store-setup', '--since', '2026-11-01', '--mailbox', '--team', 'Operations', '--workspace', 'C:/work', '--sites', 'all', '--people'];

    expect(parseOptions(argv, 'C:/here')).toEqual({
      ok: true,
      value: {
        command: 'store-setup',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        run: { kind: 'wait' },
        since: '2026-11-01',
        sources: ['--mailbox', '--team', 'Operations', '--sites', 'all', '--people'],
      },
    });
    const refused = (argvOf: ReadonlyArray<string>): string => {
      const parsed = parseOptions(argvOf, 'C:/here');
      return parsed.ok ? '' : (parsed.error.message.split(String.fromCodePoint(10))[0] ?? '');
    };
    expect(refused(['store-setup', '--mailbox'])).toBe('store-setup needs --since <YYYY-MM-DD|all>, --days <n> or --since-days <n>, the first day of the store');
    expect(refused(['store-setup', '--since', 'all'])).toBe('store-setup needs at least one source flag, for example --mailbox');
    expect(refused(['store-setup', '--since', 'all', '--dry-run'])).toBe(
      'store-setup does not pass "--dry-run" to decant: give source flags such as --mailbox, --team <name> or --sites all'
    );
    expect(refused(['store-setup', '--since', 'all', '--sites', 'ACME'])).toBe(
      'store-setup does not pass "--sites" to decant: give source flags such as --mailbox, --team <name> or --sites all'
    );
    expect(refused(['store-setup', '--since', 'all', '--team'])).toBe(
      'store-setup does not pass "--team" to decant: give source flags such as --mailbox, --team <name> or --sites all'
    );
  });

  it('store-setup --days 14 starts the store 14 days before today, the small first sync, and refuses a count that is not a whole number of 1 or more', () => {
    const now = new Date('2026-11-30T08:00:00.000Z');
    const small = ['store-setup', '--days', '14', '--mailbox', '--calendar', '--todo-lists', 'all', '--people'];

    expect(parseOptions(small, 'C:/work', now)).toEqual({
      ok: true,
      value: {
        command: 'store-setup',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        run: { kind: 'wait' },
        since: '2026-11-16',
        sources: ['--mailbox', '--calendar', '--todo-lists', 'all', '--people'],
      },
    });
    for (const days of ['0', 'two', '1.5']) expect(parseOptions(['store-setup', '--days', days, '--mailbox'], 'C:/work', now).ok).toBe(false);
  });

  it('store-setup passes the Teams chats to decant, and --since-days <n> gives decant a window of n days that moves with each run', () => {
    const now = new Date('2026-11-30T08:00:00.000Z');
    const small = ['store-setup', '--days', '14', '--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'];
    const moving = ['store-setup', '--since-days', '7', '--chat', 'Project X', '--mailbox'];

    expect(parseOptions(small, 'C:/work', now)).toEqual({
      ok: true,
      value: {
        command: 'store-setup',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        run: { kind: 'wait' },
        since: '2026-11-16',
        sources: ['--mailbox', '--calendar', '--todo-lists', 'all', '--people', '--chats', 'all'],
      },
    });
    expect(parseOptions(moving, 'C:/work', now)).toEqual({
      ok: true,
      value: {
        command: 'store-setup',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        run: { kind: 'wait' },
        sinceDays: 7,
        sources: ['--chat', 'Project X', '--mailbox'],
      },
    });
    expect(parseOptions(['store-setup', '--since-days', '0', '--mailbox'], 'C:/work', now)).toEqual({
      ok: true,
      value: {
        command: 'store-setup',
        workspace: 'C:/work',
        home: 'C:/work/.auto-chef',
        store: 'C:/work/.auto-chef/store',
        marker: 'C:/work/.auto-chef/store-sync.json',
        run: { kind: 'wait' },
        sinceDays: 0,
        sources: ['--mailbox'],
      },
    });
    expect(USAGE).toContain('store-setup --since <YYYY-MM-DD|all> | --days <n> | --since-days <n> <decant source flags> [--background] [--workspace <folder>] [--store <folder>]');
  });

  it('store-setup refuses a --since-days that decant refuses, two window flags in one command, and --chats with a value that is not all', () => {
    const needsWindow = 'store-setup needs --since <YYYY-MM-DD|all>, --days <n> or --since-days <n>, the first day of the store';
    const twoWindows = 'store-setup takes one of --since, --days and --since-days, not two';

    for (const days of ['-1', '36501', '1.5', 'seven', '']) expect(refused(['store-setup', '--since-days', days, '--mailbox'])).toBe(needsWindow);
    expect(refused(['store-setup', '--since', 'all', '--since-days', '7', '--mailbox'])).toBe(twoWindows);
    expect(refused(['store-setup', '--days', '14', '--since-days', '7', '--mailbox'])).toBe(twoWindows);
    expect(refused(['store-setup', '--since', 'all', '--days', '14', '--mailbox'])).toBe(twoWindows);
    expect(refused(['store-setup', '--since-days', '7', '--chats', 'mine'])).toBe(
      'store-setup does not pass "--chats" to decant: give source flags such as --mailbox, --team <name> or --sites all'
    );
  });

  it('store-setup --background starts the sync in its own process; that process takes --sync-child and the start time of its sync', () => {
    const now = new Date('2026-11-30T08:00:00.000Z');
    const small = ['store-setup', '--days', '14', '--mailbox', '--chats', 'all', '--background'];
    const base = {
      command: 'store-setup' as const,
      workspace: 'C:/work',
      home: 'C:/work/.auto-chef',
      store: 'C:/work/.auto-chef/store',
      marker: 'C:/work/.auto-chef/store-sync.json',
      since: '2026-11-16',
    };

    expect(parseOptions(small, 'C:/work', now)).toEqual({ ok: true, value: { ...base, run: { kind: 'background' }, sources: ['--mailbox', '--chats', 'all'] } });
    const child = ['store-setup', '--since', '2026-11-16', '--mailbox', '--sync-child', '2026-11-30T08:00:00.000Z'];
    expect(parseOptions(child, 'C:/work', now)).toEqual({ ok: true, value: { ...base, run: { kind: 'child', startedAt: '2026-11-30T08:00:00.000Z' }, sources: ['--mailbox'] } });
    expect(refused(['store-setup', '--since', 'all', '--mailbox', '--background', '--sync-child', '2026-11-30T08:00:00.000Z'])).toBe(
      'store-setup takes --background or --sync-child, not both'
    );
    expect(refused(['store-setup', '--since', 'all', '--mailbox', '--sync-child', 'soon'])).toBe('store-setup --sync-child needs the start time of its sync');
  });
});
