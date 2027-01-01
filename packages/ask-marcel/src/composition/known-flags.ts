import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { SETUP_FLAGS } from './source-flags.ts';

// What a flag takes: `value` (the next word), `values` (the same, and the flag can come more than one time), nothing (`switch`),
// or the next word when it is no flag (`option`).
export type FlagKind = 'value' | 'values' | 'switch' | 'option';
type Flags = Readonly<Record<string, FlagKind>>;

const PLACE = { '--workspace': 'value' } as const satisfies Flags;
const STORED = { ...PLACE, '--store': 'value' } as const satisfies Flags;
const OF_RUN = { ...STORED, '--collect': 'value' } as const satisfies Flags;

// The flags of each command. A flag that is not here is refused: a flag that the program ignores is an order of the
// owner that is lost, for example a line that he took out of a write batch.
const KNOWN: Readonly<Record<string, Flags>> = {
  '--version': {},
  paths: { ...PLACE, '--tz': 'value' },
  update: { ...PLACE, '--skip': 'value', '--later': 'value', '--on': 'switch', '--off': 'switch', '--check': 'switch', '--line': 'switch', '--ask': 'switch', '--now': 'switch' },
  plugins: { ...PLACE, '--draft': 'value', '--catalog': 'option', '--refuse': 'value', '--shown': 'value' },
  'plugins approve': { ...PLACE, '--shown': 'value' },
  check: { ...STORED, '--accept': 'values' },
  collect: { ...STORED, '--out': 'value', '--complete': 'switch', '--unattended': 'switch' },
  changes: OF_RUN,
  done: { ...OF_RUN, '--plugins': 'value', '--no-receipt': 'value', '--no-plan': 'value' },
  background: { ...STORED, '--tick': 'switch' },
  'background-job': { '--hold': 'switch' },
  'background on': { ...STORED, '--days': 'value', '--from': 'value', '--to': 'value' },
  'background pause': { ...STORED, '--until': 'value' },
  'background off': STORED,
  backup: { ...STORED, '--to': 'value', '--cloud-ok': 'switch' },
  'backup restore': { ...STORED, '--apply': 'switch', '--cloud-ok': 'switch' },
  tidy: { ...PLACE, '--delete-archives': 'switch' },
  snapshot: { ...PLACE, '--collect': 'value', '--input': 'value' },
  diff: OF_RUN,
  'context-file': { ...PLACE, '--thread': 'value' },
  items: { ...STORED, '--input': 'value', '--damaged': 'switch', '--apply': 'switch' },
  people: { ...STORED, '--input': 'value' },
  words: { ...STORED, '--input': 'value' },
  'new-places': { ...STORED, '--yes': 'values', '--no': 'values' },
  plan: { ...OF_RUN, '--text': 'value' },
  'write plan': { ...PLACE, '--collect': 'value' },
  'write apply': { ...STORED, '--batch': 'value', '--without': 'value' },
  'write undo': { ...PLACE, '--batch': 'value', '--lines': 'value', '--apply': 'switch', '--all': 'switch' },
  'store-prune': { ...STORED, '--days': 'value', '--keep-folder': 'values', '--apply': 'switch', '--off': 'switch' },
  'store-setup': SETUP_FLAGS,
};

// `--name=value` is the same as `--name value`.
export const splitValues = (words: ReadonlyArray<string>): ReadonlyArray<string> =>
  words.flatMap((word) => {
    const at = word.indexOf('=');
    return at !== -1 && word.startsWith('--') ? [word.slice(0, at), word.slice(at + 1)] : word;
  });

const isValue = (word: string): boolean => word !== '' && !word.startsWith('--');
const needsValue = (kind: FlagKind, value: string): boolean => (kind === 'value' || kind === 'values') && !isValue(value);

const takesNext = (kind: FlagKind, value: string): boolean => kind !== 'switch' && (kind !== 'option' || isValue(value));

// Why a command line is not clear, or ok: each word is a flag of the command or the value of one, each value is there,
// and no flag comes two times. `command` is the name of the command, with the word of `write`.
export const checkFlags = (command: string, words: ReadonlyArray<string>): Result<true, string> => {
  const known = new Map(Object.entries(KNOWN[command] ?? {}));
  const seen = new Set<string>();
  for (let at = 0; at < words.length;) {
    const [word = '', value = ''] = words.slice(at, at + 2);
    const kind = known.get(word);
    if (kind === undefined) return err(`${command} does not know "${word}"`);
    if (needsValue(kind, value)) return err(`${command}: ${word} needs a value`);
    if (kind !== 'values' && seen.has(word)) return err(`${command}: ${word} is there two times`);
    seen.add(word);
    at += takesNext(kind, value) ? 2 : 1;
  }
  return ok(true);
};
