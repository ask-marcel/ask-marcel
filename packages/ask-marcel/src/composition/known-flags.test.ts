import { describe, expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

const BATCH = ['--batch', '2026-12-17T09-15-00Z'];

// The first line of the reason for a refused command line, or '' when the command line is accepted.
const refused = (...argv: ReadonlyArray<string>): string => {
  const parsed = parseOptions(argv, 'C:/here');
  return parsed.ok ? '' : (parsed.error.message.split('\n', 1)[0] ?? '');
};
const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/here');
  return parsed.ok ? parsed.value : parsed.error.message;
};

// The least words that each command accepts.
const COMMANDS: ReadonlyArray<ReadonlyArray<string>> = [
  ['--version'],
  ['paths'],
  ['update'],
  ['plugins'],
  ['plugins', 'approve', 'tickets'],
  ['check'],
  ['collect'],
  ['changes', '--collect', 'c.json'],
  ['done', '--collect', 'c.json'],
  ['background'],
  ['tidy'],
  ['snapshot', '--collect', 'c.json', '--input', 'in.json'],
  ['diff', '--collect', 'c.json'],
  ['context-file', '--thread', 'abc'],
  ['items'],
  ['people'],
  ['words'],
  ['new-places'],
  ['plan', '--collect', 'c.json', '--text', 't.json'],
  ['write', 'plan', '--collect', 'c.json'],
  ['write', 'apply', ...BATCH],
  ['write', 'undo', ...BATCH],
  ['store-prune', '--days', '30'],
  ['store-setup', '--since', 'all', '--mailbox'],
  ['backup'],
];

// The command as the usage text names it: some have a second word.
const nameOf = ([command, word]: ReadonlyArray<string>): string | undefined => (command === 'write' || word === 'approve' ? `${command} ${word}` : command);

describe('a command line that is not clear is refused, never guessed', () => {
  it('each command of the usage text is in this list', () => {
    const named = Array.from(USAGE.matchAll(/ask-marcel (write \w+|plugins approve|[\w-]+)/g), (match) => match[1]);

    expect(COMMANDS.map((command) => nameOf(command))).toEqual(named);
  });

  it('each command refuses a flag that it does not know, and a word that no flag takes', () => {
    for (const command of COMMANDS) {
      const name = nameOf(command);
      const setup = 'store-setup does not pass "--worspace" to ask-marcel-office-sync: give source flags such as --mailbox, --team <name> or --sites all';

      expect(refused(...command)).toBe('');
      expect(refused(...command, '--worspace', 'C:/work')).toBe(name === 'store-setup' ? setup : `${name} does not know "--worspace"`);
      // A word after `plugins approve` is one more name.
      if (name !== 'store-setup' && name !== 'plugins approve') expect(refused(...command, 'now')).toBe(`${name} does not know "now"`);
    }
  });

  it('--name=value is the same as --name value: the lines that the owner took out stay out, and the kept folder stays', () => {
    expect(read('write', 'apply', ...BATCH, '--without=3,7')).toEqual(read('write', 'apply', ...BATCH, '--without', '3,7'));
    expect(read('write', 'undo', ...BATCH, '--apply', '--lines=3')).toMatchObject({ lines: [3], apply: true });
    expect(read('store-prune', '--days=30', '--keep-folder=To do', '--apply')).toMatchObject({ keepFolders: ['To do'], mode: 'apply', days: 30 });
    expect(read('context-file', '--thread=AAQk=')).toMatchObject({ thread: 'AAQk=' });
    expect(refused('tidy', '--delete-archives=false')).toBe('tidy does not know "false"');
  });

  it('a flag with no value, and a flag that is there two times, are refused; --keep-folder and the name of a source can come again', () => {
    expect(refused('check', '--workspace')).toBe('check: --workspace needs a value');
    expect(refused('check', '--workspace', '')).toBe('check: --workspace needs a value');
    expect(refused('collect', '--store', '--workspace', 'C:/work')).toBe('collect: --store needs a value');
    expect(refused('store-setup', '--since', 'all', '--mailbox', '--store')).toBe('store-setup: --store needs a value');
    expect(refused('write', 'apply', ...BATCH, '--without', '3', '--without', '7')).toBe('write apply: --without is there two times');
    expect(refused('tidy', '--delete-archives', '--delete-archives')).toBe('tidy: --delete-archives is there two times');
    expect(refused('store-setup', '--since', 'all', '--mailbox', '--mailbox')).toBe('store-setup: --mailbox is there two times');
    expect(refused('store-setup', '--since', 'all', '--team', 'North', '--team', 'South', '--sites', 'all')).toBe('');
    expect(refused('store-prune', '--days', '30', '--keep-folder', 'To do', '--keep-folder', 'Waiting')).toBe('');
  });

  it('collect --out names the file that gets the summary, and with no --out there is no file', () => {
    expect(read('collect', '--out', 'C:/work/last.json', '--workspace', 'C:/work')).toMatchObject({ command: 'collect', workspace: 'C:/work', outFile: 'C:/work/last.json' });
    expect(read('collect')).not.toHaveProperty('outFile');
    expect(refused('collect', '--out')).toBe('collect: --out needs a value');
    expect(USAGE).toContain('ask-marcel collect [--workspace <folder>] [--store <folder>] [--out <file>]');
  });

  it('plugins approve takes the names of one or more plugins, before its flags', () => {
    expect(read('plugins', 'approve', 'tickets', 'delegate', '--workspace', 'C:/work')).toEqual({
      command: 'plugins-approve',
      pluginsFolder: 'C:/work/.marcel/plugins',
      names: ['tickets', 'delegate'],
    });
    expect(read('plugins', 'approve', 'tickets')).toMatchObject({ pluginsFolder: 'C:/here/.marcel/plugins', names: ['tickets'] });
    expect(refused('plugins', 'approve')).toBe('plugins approve needs the name of a plugin');
    expect(refused('plugins', 'approve', '--workspace', 'C:/work')).toBe('plugins approve needs the name of a plugin');
    expect(refused('plugins', 'tickets')).toBe('plugins does not know "tickets"');
  });

  it('write undo --apply needs the lines, or --all for the whole batch; a dry run needs neither', () => {
    const needs = 'write undo --apply needs --lines <numbers>, or --all for the whole batch';

    expect(refused('write', 'undo', ...BATCH, '--apply')).toBe(needs);
    expect(read('write', 'undo', ...BATCH, '--apply', '--all')).toMatchObject({ command: 'write-undo', lines: [], apply: true });
    expect(read('write', 'undo', ...BATCH, '--all')).toMatchObject({ lines: [], apply: false });
    expect(refused('write', 'undo', ...BATCH, '--apply', '--all', '--lines', '3')).toBe('write undo takes --lines or --all, not both');
    expect(USAGE).toContain('--all for the whole batch');
  });
});
