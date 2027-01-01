import type { Result } from '../domain/result.ts';
import { dayBefore } from '../domain/calendar-day.ts';
import { NEW_HOME, OLD_HOME } from '../domain/old-names.ts';
import type { Release } from '../domain/release-name.ts';
import { releaseOf } from '../domain/release-name.ts';
import { isTime } from '../domain/run-state.ts';
import { err, ok } from '../domain/result.ts';
import { isZoneName } from '../domain/zone-time.ts';
import type { StoreWindow } from '../use-cases/store-setup.ts';
import type { BackgroundOrder } from './background-options.ts';
import { backgroundOrder, backgroundWord } from './background-options.ts';
import type { BackupOrder } from './backup-options.ts';
import { BACKUP_USAGE, backupOrder, RESTORE_WORD, zipWord } from './backup-options.ts';
import { checkFlags, splitValues } from './known-flags.ts';
import { sourceFlagsOf } from './source-flags.ts';

export type Options =
  | { readonly command: 'version' }
  // `zone`: the zone of the owner, when the agent knows it and no work folder does.
  | { readonly command: 'paths'; readonly zone?: string }
  // `update`: what is known about a newer version, or the owner's answer on it. `check` is the check in the background, and `line` is
  // for the last message of a scheduled run.
  | { readonly command: 'update'; readonly act: UpdateAct | { readonly kind: 'line' } | { readonly kind: 'ask' } }
  | { readonly command: 'plugins'; readonly pluginsFolder: string }
  // `plugins approve`: the owner's yes for these plugins.
  // With `shown`, one plugin, and only when its text is still the one with this fingerprint.
  | { readonly command: 'plugins-approve'; readonly pluginsFolder: string; readonly names: ReadonlyArray<string>; readonly shown?: string }
  // `plugins --refuse`: the owner's no to the text with this fingerprint.
  | { readonly command: 'plugins-refuse'; readonly pluginsFolder: string; readonly name: string; readonly shown: string }
  // `plugins --draft`: the text of one plugin, to show it to the owner before his yes.
  | { readonly command: 'plugins-draft'; readonly pluginsFolder: string; readonly name: string }
  // `plugins --catalog`: the list of the catalogue, or one text of it, laid ready for the owner's yes.
  | { readonly command: 'plugins-catalog'; readonly pluginsFolder: string; readonly name?: string }
  | {
      readonly command: 'check';
      readonly pluginsFolder: string;
      readonly memoryFolder: string;
      readonly store: string;
      readonly marker: string;
      // The workspace folder, and the folder with the name from before the first release (`check` names it).
      readonly home: string;
      readonly oldHome: string;
      // The files over their limit whose size the owner accepts.
      readonly accept?: ReadonlyArray<string>;
    }
  // `outFile`: the file that gets the summary too (`--out`). `isComplete`: each source is updated, also when the copy is fresh.
  // `isUnattended`: a run that started by itself, with nobody there.
  | {
      readonly command: 'collect';
      readonly pluginsFolder: string;
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly marker: string;
      readonly outFile?: string;
      readonly isComplete?: true;
      readonly isUnattended?: true;
    }
  | {
      readonly command: 'changes';
      readonly home: string;
      readonly store: string;
      readonly collectFile: string;
      readonly pluginsFolder: string;
      readonly workspace: string;
      readonly marker: string;
    }
  // `pluginsFile`: the receipt input of the run (`--plugins`), or null. `noReceipt`: the reason of a close by hand, or null.
  | {
      readonly command: 'done';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly collectFile: string;
      readonly pluginsFolder: string;
      readonly pluginsFile: string | null;
      readonly noReceipt: string | null;
      // The reason of the owner for a close with no plan.
      readonly noPlan?: string;
    }
  // `background-job`: what the job of the scheduler starts, for each work folder. `isHold`: the job goes away before an update of Ask Marcel.
  | { readonly command: 'background-job'; readonly isHold: boolean }
  // `background`: the update of the copy with no plan. Its state, the owner's answer, or one start of it.
  | {
      readonly command: 'background';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly marker: string;
      readonly order: BackgroundOrder;
    }
  // `backup`: a zip of what Microsoft 365 does not hold.
  | { readonly command: 'backup'; readonly workspace: string; readonly home: string; readonly store: string; readonly order: BackupOrder }
  | { readonly command: 'tidy'; readonly pluginsFolder: string; readonly home: string; readonly deleteArchives: boolean }
  | { readonly command: 'snapshot'; readonly home: string; readonly collectFile: string; readonly inputFile: string }
  | { readonly command: 'diff'; readonly home: string; readonly store: string; readonly collectFile: string }
  | { readonly command: 'context-file'; readonly contextFolder: string; readonly thread: string }
  // `inputFile` is '' with no --input: then the command lists the open items.
  | { readonly command: 'items'; readonly home: string; readonly store: string; readonly inputFile: string }
  // `items --damaged`: what can be read of a damaged item file. With `apply`: the owner said yes to keep it.
  | { readonly command: 'items-damaged'; readonly workspace: string; readonly home: string; readonly store: string; readonly apply: boolean }
  | { readonly command: 'people'; readonly home: string; readonly store: string; readonly inputFile: string }
  | { readonly command: 'words'; readonly home: string; readonly store: string; readonly inputFile: string }
  // `new-places`: what is new in Microsoft 365 and not in the store. `yes` and `no`: the ids that the owner answered.
  | {
      readonly command: 'new-places';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly marker: string;
      readonly yes: ReadonlyArray<string>;
      readonly no: ReadonlyArray<string>;
    }
  // The week file, written again from the data. `textFile` is the JSON of the text of the agent.
  | { readonly command: 'plan'; readonly workspace: string; readonly home: string; readonly store: string; readonly collectFile: string; readonly textFile: string }
  // `write plan`: the write batch of a run.
  | { readonly command: 'write-plan'; readonly workspace: string; readonly home: string; readonly collectFile: string }
  // `write apply`: the writes of a batch, without the lines that the owner took out.
  | {
      readonly command: 'write-apply';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly batch: string;
      readonly without: ReadonlyArray<number>;
    }
  // `write undo`: the undo of the lines of a batch (all of them with no `lines`). With no `apply`, a dry run. With
  // `apply`, the command line needs the lines, or `--all`: a lost `--lines` must not undo the whole batch.
  | {
      readonly command: 'write-undo';
      readonly workspace: string;
      readonly home: string;
      readonly batch: string;
      readonly lines: ReadonlyArray<number>;
      readonly apply: boolean;
    }
  | {
      readonly command: 'store-prune';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly marker: string;
      // `days` is 0 with --off.
      readonly mode: 'dry-run' | 'apply' | 'off';
      readonly days: number;
      readonly keepFolders: ReadonlyArray<string>;
    }
  | ({
      readonly command: 'store-setup';
      readonly workspace: string;
      readonly home: string;
      readonly store: string;
      readonly marker: string;
      readonly run: SetupRun;
      readonly sources: ReadonlyArray<string>;
    } & StoreWindow);

// `wait`: run the sync and wait for its end. `background`: start it in a new process and return at once.
// `child`: that process, with the start time of its sync (`--sync-child <time>`, given by `--background` only).
export type SetupRun = { readonly kind: 'wait' } | { readonly kind: 'background' } | { readonly kind: 'child'; readonly startedAt: string };
export type UpdateAct = { readonly kind: 'tell' | 'now' | 'check' | 'on' | 'off' } | { readonly kind: 'skip' | 'later'; readonly release: Release };
export type OptionsError = { readonly message: string };

export const USAGE = [
  'Usage: ask-marcel --version',
  '       ask-marcel paths [--tz <zone>]',
  '       ask-marcel update [--skip <version> | --off | --on]',
  '         (in a run: update --ask | --later <version> | --line, and when the owner asks: update --now)',
  '       ask-marcel plugins [--workspace <folder>] [--draft <name>] [--catalog [<name>]] [--refuse <name> --shown <fingerprint>]',
  '       ask-marcel plugins approve <name> [<name>]... [--shown <fingerprint>] [--workspace <folder>]',
  '       ask-marcel check [--workspace <folder>] [--store <folder>] [--accept <file>]...',
  '       ask-marcel collect [--workspace <folder>] [--store <folder>] [--out <file>] [--complete] [--unattended]',
  '       ask-marcel changes --collect <file> [--workspace <folder>] [--store <folder>]',
  '       ask-marcel done --collect <file> [--plugins <file> | --no-receipt <reason>] [--workspace <folder>] [--store <folder>] [--no-plan <reason>]',
  '       ask-marcel background [on [--days <mon-fri> --from <07:00> --to <17:00>] | pause --until <YYYY-MM-DD> | off] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel tidy [--workspace <folder>] [--delete-archives]',
  '       ask-marcel snapshot --collect <file> --input <file> [--workspace <folder>]',
  '       ask-marcel diff --collect <file> [--workspace <folder>] [--store <folder>]',
  '       ask-marcel context-file --thread <conversationId> [--workspace <folder>]',
  '       ask-marcel items [--input <file>] [--workspace <folder>] [--store <folder>]',
  '         (when items.json cannot be read: items --damaged [--apply])',
  '       ask-marcel people [--input <file>] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel words [--input <file>] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel new-places [--yes <id>]... [--no <id>]... [--workspace <folder>] [--store <folder>]',
  '       ask-marcel plan --collect <file> --text <file> [--workspace <folder>] [--store <folder>]',
  '       ask-marcel write plan --collect <file> [--workspace <folder>]',
  '       ask-marcel write apply --batch <id> [--without <numbers>] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel write undo --batch <id> [--apply] [--lines <numbers>] [--workspace <folder>]',
  '         (with --apply: --lines <numbers> for some lines, or --all for the whole batch)',
  '       ask-marcel store-prune --days <n> [--keep-folder <name>]... [--apply] | --off [--workspace <folder>] [--store <folder>]',
  '       ask-marcel store-setup --since <YYYY-MM-DD|all> | --days <n> | --since-days <n> <ask-marcel-office-sync source flags> [--background] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel backup [--to <folder>] [--cloud-ok] [--workspace <folder>] [--store <folder>]',
  '         (the way back: backup restore <zip> [--apply] [--cloud-ok])',
].join('\n');

type Context = {
  readonly flags: ReadonlyArray<string>;
  readonly now: Date;
  readonly cwd: string;
  readonly workspace: string;
  readonly home: string;
  readonly pluginsFolder: string;
  readonly store: string;
  readonly collectFile: string;
  // The record of the last store sync.
  readonly marker: string;
};

const refuse = (reason: string, usage = USAGE): Result<never, OptionsError> => err({ message: `${reason}\n\n${usage}` });

const flagOf = (flags: ReadonlyArray<string>, name: string, fallback: string): string => {
  const at = flags.indexOf(name);
  return at === -1 ? fallback : (flags[at + 1] ?? fallback);
};

// A step of a run reads the JSON that `collect` printed, so it cannot run without that file.
const withCollect = (command: string, context: Context, options: Options): Result<Options, OptionsError> =>
  context.collectFile === '' ? refuse(`${command} needs --collect <file>, the JSON that collect printed`) : ok(options);

// The receipt of the plugins: the input file of the run, or the reason of a close by hand, not both.
const doneOptions = (context: Context): Result<Options, OptionsError> => {
  const [pluginsFile, noReceipt] = [flagOf(context.flags, '--plugins', ''), flagOf(context.flags, '--no-receipt', '')];
  if (pluginsFile !== '' && noReceipt !== '') return refuse('done takes --plugins or --no-receipt, not both');
  const receipt = { pluginsFile: pluginsFile === '' ? null : pluginsFile, noReceipt: noReceipt === '' ? null : noReceipt };
  const noPlan = flagOf(context.flags, '--no-plan', '').trim();
  return withCollect('done', context, {
    command: 'done',
    workspace: context.workspace,
    home: context.home,
    store: context.store,
    collectFile: context.collectFile,
    pluginsFolder: context.pluginsFolder,
    ...receipt,
    ...(noPlan !== '' && { noPlan }),
  });
};

const snapshotOptions = (context: Context): Result<Options, OptionsError> => {
  const inputFile = flagOf(context.flags, '--input', '');
  if (inputFile === '') return refuse('snapshot needs --input <file>, the JSON of what the run proposed');
  return withCollect('snapshot', context, { command: 'snapshot', home: context.home, collectFile: context.collectFile, inputFile });
};

// The first ask-marcel-office-sync sync: from which day, and which sources. The skill asks the owner both at the first start.
// `--days <n>`: the day n days before today, a first day that stays. ask-marcel-office-sync keeps one window for all the sources.
const sinceOf = (context: Context): string => {
  const days = flagOf(context.flags, '--days', '');
  if (days === '') return flagOf(context.flags, '--since', '');
  const count = Number(days);
  return Number.isSafeInteger(count) && count > 0 ? dayBefore(context.now, count) : '';
};

const WINDOW_FLAGS = ['--since', '--days', '--since-days'];
// ask-marcel-office-sync takes a count of 0 to 36500 days.
const MOST_SINCE_DAYS = 36_500;

// `--since-days <n>`: a window that moves, n days before the day of each run, which ask-marcel-office-sync keeps for every update.
const windowOfFlags = (context: Context): StoreWindow | undefined => {
  if (!context.flags.includes('--since-days')) {
    const since = sinceOf(context);
    return since === '' ? undefined : { since };
  }
  const days = flagOf(context.flags, '--since-days', '');
  const count = Number(days);
  return /^\d+$/.test(days) && count <= MOST_SINCE_DAYS ? { sinceDays: count } : undefined;
};

const runOf = (context: Context): Result<SetupRun, OptionsError> => {
  const background = context.flags.includes('--background');
  if (!context.flags.includes('--sync-child')) return ok({ kind: background ? 'background' : 'wait' });
  if (background) return refuse('store-setup takes --background or --sync-child, not both');
  const startedAt = flagOf(context.flags, '--sync-child', '');
  return isTime(startedAt) ? ok({ kind: 'child', startedAt }) : refuse('store-setup --sync-child needs the start time of its sync');
};

const storeSetupOptions = (context: Context): Result<Options, OptionsError> => {
  if (WINDOW_FLAGS.filter((flag) => context.flags.includes(flag)).length > 1) return refuse('store-setup takes one of --since, --days and --since-days, not two');
  const window = windowOfFlags(context);
  if (window === undefined) return refuse('store-setup needs --since <YYYY-MM-DD|all>, --days <n> or --since-days <n>, the first day of the store');
  const run = runOf(context);
  if (!run.ok) return run;
  const sources = sourceFlagsOf(context.flags);
  if (!sources.ok) return refuse(sources.error);
  const place = { workspace: context.workspace, home: context.home, store: context.store, marker: context.marker };
  return ok({ command: 'store-setup', ...place, run: run.value, ...window, sources: sources.value });
};

// The window of a store-setup command, as the use case takes it.
export const windowOf = (options: Extract<Options, { readonly command: 'store-setup' }>): StoreWindow =>
  'since' in options ? { since: options.since } : { sinceDays: options.sinceDays };

// The plan needs the collect file of the run and the text of the agent.
const planOptions = (context: Context): Result<Options, OptionsError> => {
  const textFile = flagOf(context.flags, '--text', '');
  if (textFile === '') return refuse('plan needs --text <file>, the JSON of the text of the agent');
  const place = { workspace: context.workspace, home: context.home, store: context.store };
  return withCollect('plan', context, { command: 'plan', ...place, collectFile: context.collectFile, textFile });
};

// The id of a batch is the time of its plan: it names a file, so it can never be a path.
const BATCH_ID = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})Z$/;
const LINE_NUMBERS = /^\d+(,\d+)*$/;

// The line numbers of a flag, or none when the flag is not there.
const numbersOf = (flags: ReadonlyArray<string>, flag: string): ReadonlyArray<number> | undefined => {
  if (!flags.includes(flag)) return [];
  const text = flagOf(flags, flag, '');
  const numbers = text.split(',').map(Number);
  return LINE_NUMBERS.test(text) && numbers.every((n) => Number.isSafeInteger(n) && n > 0) ? numbers : undefined;
};

const batchOf = (flags: ReadonlyArray<string>): string | undefined => {
  const batch = flagOf(flags, '--batch', '');
  return BATCH_ID.test(batch) && !Number.isNaN(Date.parse(batch.replace(BATCH_ID, '$1:$2:$3Z'))) ? batch : undefined;
};

const noBatch = (word: string): Result<never, OptionsError> => refuse(`write ${word} needs --batch <id>, the id that write plan printed`);
const noNumbers = (words: string): Result<never, OptionsError> => refuse(`write ${words} needs line numbers with commas between them, for example 3,7`);

const applyOptions = (context: Context): Result<Options, OptionsError> => {
  const batch = batchOf(context.flags);
  if (batch === undefined) return noBatch('apply');
  const without = numbersOf(context.flags, '--without');
  if (without === undefined) return noNumbers('apply --without');
  return ok({ command: 'write-apply', workspace: context.workspace, home: context.home, store: context.store, batch, without });
};

const undoOptions = (context: Context): Result<Options, OptionsError> => {
  const batch = batchOf(context.flags);
  if (batch === undefined) return noBatch('undo');
  const lines = numbersOf(context.flags, '--lines');
  if (lines === undefined) return noNumbers('undo --lines');
  const [apply, all] = [context.flags.includes('--apply'), context.flags.includes('--all')];
  if (all && lines.length > 0) return refuse('write undo takes --lines or --all, not both');
  if (apply && !all && lines.length === 0) return refuse('write undo --apply needs --lines <numbers>, or --all for the whole batch');
  return ok({ command: 'write-undo', workspace: context.workspace, home: context.home, batch, lines, apply });
};

// The writes of a run, one word for each step. `plan` writes nothing in Microsoft 365; `apply` writes a batch, and
// `undo` puts it back.
const writeOptions = (context: Context): Result<Options, OptionsError> => {
  if (context.flags[0] === 'apply') return applyOptions(context);
  if (context.flags[0] === 'undo') return undoOptions(context);
  if (context.flags[0] !== 'plan') return refuse('write needs a word: plan, apply or undo');
  return withCollect('write plan', context, { command: 'write-plan', workspace: context.workspace, home: context.home, collectFile: context.collectFile });
};

// The context file of a mail thread needs the id of its thread.
const contextFileOptions = (context: Context): Result<Options, OptionsError> => {
  const thread = flagOf(context.flags, '--thread', '');
  return thread.trim() === ''
    ? refuse('context-file needs --thread <conversationId>, the id of the mail thread')
    : ok({ command: 'context-file', contextFolder: `${context.home}/context`, thread });
};

// The word after each place of a flag that can come more than one time.
const valuesOf = (flags: ReadonlyArray<string>, name: string): ReadonlyArray<string> => flags.flatMap((flag, at) => (flag === name ? (flags[at + 1] ?? '') : []));

// The name after each --keep-folder: a mail folder whose threads stay.
const keepFoldersOf = (flags: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
  const names = valuesOf(flags, '--keep-folder');
  return names.some((name) => name.trim() === '' || name.startsWith('--')) ? undefined : names;
};

const newPlacesOptions = ({ flags, workspace, home, store, marker }: Context): Result<Options, OptionsError> => {
  const [yes, no] = [valuesOf(flags, '--yes'), valuesOf(flags, '--no')];
  const isBoth = yes.some((id) => no.includes(id));
  return isBoth ? refuse('new-places takes an id with --yes or with --no, not both') : ok({ command: 'new-places', workspace, home, store, marker, yes, no });
};

// The size limit of the store: a dry run by default. --apply keeps it after the first prune. --off removes it.
const storePruneOptions = (context: Context): Result<Options, OptionsError> => {
  const apply = context.flags.includes('--apply');
  const off = context.flags.includes('--off');
  if (apply && off) return refuse('store-prune takes --apply or --off, not both');
  const place = { command: 'store-prune' as const, workspace: context.workspace, home: context.home, store: context.store, marker: context.marker };
  if (off) return ok({ ...place, mode: 'off', days: 0, keepFolders: [] });
  const days = Number(flagOf(context.flags, '--days', ''));
  if (!Number.isSafeInteger(days) || days < 1 || days > MOST_SINCE_DAYS) return refuse(`store-prune needs --days <n>, a whole number from 1 to ${MOST_SINCE_DAYS} (or --off)`);
  const keepFolders = keepFoldersOf(context.flags);
  if (keepFolders === undefined) return refuse('store-prune --keep-folder needs the name of a mail folder');
  return ok({ ...place, mode: apply ? 'apply' : 'dry-run', days, keepFolders });
};

// `plugins approve <name> ...`: the names are the words before the first flag.
const APPROVE = 'approve';
const namesAfterApprove = (flags: ReadonlyArray<string>): ReadonlyArray<string> => {
  const end = flags.findIndex((flag) => flag.startsWith('--'));
  return flags.slice(1, end === -1 ? flags.length : end);
};

// A no is for the text that the owner saw, so it needs the fingerprint of it.
const refuseOptions = ({ flags, pluginsFolder }: Context): Result<Options, OptionsError> => {
  if (flags.includes('--draft') || flags.includes('--catalog')) return refuse('plugins --refuse and --shown go with no --draft and no --catalog');
  const [name, shown] = [flagOf(flags, '--refuse', ''), flagOf(flags, '--shown', '')];
  return name === '' || shown === ''
    ? refuse('plugins --refuse <name> needs --shown <fingerprint>, and --shown needs --refuse')
    : ok({ command: 'plugins-refuse', pluginsFolder, name, shown });
};

// `--catalog` alone gives the list: the next word is its name only when it is no flag.
const listOptions = ({ flags, pluginsFolder }: Context): Result<Options, OptionsError> => {
  if (flags.includes('--draft'))
    return flags.includes('--catalog')
      ? refuse('plugins takes --draft or --catalog, not both')
      : ok({ command: 'plugins-draft', pluginsFolder, name: flagOf(flags, '--draft', '') });
  if (!flags.includes('--catalog')) return ok({ command: 'plugins', pluginsFolder });
  const name = flagOf(flags, '--catalog', '');
  return ok({ command: 'plugins-catalog', pluginsFolder, ...(name !== '' && !name.startsWith('--') && { name }) });
};

const pluginsOptions = (context: Context): Result<Options, OptionsError> => {
  const { flags, pluginsFolder } = context;
  if (flags[0] !== APPROVE) return flags.includes('--refuse') || flags.includes('--shown') ? refuseOptions(context) : listOptions(context);
  const names = namesAfterApprove(flags);
  if (names.length === 0) return refuse('plugins approve needs the name of a plugin');
  if (!flags.includes('--shown')) return ok({ command: 'plugins-approve', pluginsFolder, names });
  // One text, one yes.
  return names.length > 1 ? refuse('plugins approve --shown takes one plugin') : ok({ command: 'plugins-approve', pluginsFolder, names, shown: flagOf(flags, '--shown', '') });
};

// The name of the command with its second word, and the words that must be its flags.
const flagsToCheck = (command: string, flags: ReadonlyArray<string>): readonly [string, ReadonlyArray<string>] => {
  if (command === 'write') return [`write ${flags[0]}`, flags.slice(1)];
  if (command === 'backup' && flags[0] === RESTORE_WORD) return ['backup restore', flags.slice(2)];
  if (command === 'plugins' && flags[0] === APPROVE) return ['plugins approve', flags.slice(1 + namesAfterApprove(flags).length)];
  const word = command === 'background' ? backgroundWord(flags) : undefined;
  return word === undefined ? [command, flags] : [`background ${word}`, flags.slice(1)];
};

const pathsOptions = ({ flags }: Context): Result<Options, OptionsError> => {
  if (!flags.includes('--tz')) return ok({ command: 'paths' });
  const zone = flagOf(flags, '--tz', '');
  return isZoneName(zone) ? ok({ command: 'paths', zone }) : refuse('paths --tz needs a zone name such as Asia/Shanghai');
};

const UPDATE_ACTS = ['check', 'on', 'off', 'line', 'ask', 'now'] as const;

const updateOptions = ({ flags }: Context): Result<Options, OptionsError> => {
  const acts = UPDATE_ACTS.filter((kind) => flags.includes(`--${kind}`));
  const answers = (['skip', 'later'] as const).filter((kind) => flags.includes(`--${kind}`));
  const answer = answers.at(0);
  if (acts.length + answers.length > 1) return refuse('update takes one of --skip, --off and --on, not two');
  if (answer === undefined) return ok({ command: 'update', act: { kind: acts[0] ?? 'tell' } });
  const release = releaseOf(flagOf(flags, `--${answer}`, ''));
  return release === undefined ? refuse(`update --${answer} needs a version, for example test-2 or 0.1.0`) : ok({ command: 'update', act: { kind: answer, release } });
};

const backgroundOptions = ({ flags, workspace, home, store, marker }: Context): Result<Options, OptionsError> => {
  const order = backgroundOrder(flags, (flag) => flagOf(flags, flag, ''));
  return order.ok ? ok({ command: 'background', workspace, home, store, marker, order: order.value }) : refuse(order.error);
};

const backupOptions = ({ flags, cwd, workspace, home, store }: Context): Result<Options, OptionsError> => {
  if (flags[0] === RESTORE_WORD && zipWord(flags) === '') return refuse('backup restore needs the path of a backup, a zip', BACKUP_USAGE);
  return ok({ command: 'backup', workspace, home, store, order: backupOrder(flags, flagOf(flags, '--to', ''), cwd) });
};

const itemsOptions = ({ flags, workspace, home, store }: Context): Result<Options, OptionsError> => {
  const [isDamaged, apply] = [flags.includes('--damaged'), flags.includes('--apply')];
  if (isDamaged && flags.includes('--input')) return refuse('items takes --damaged or --input, not both');
  if (isDamaged) return ok({ command: 'items-damaged', workspace, home, store, apply });
  return apply ? refuse('items --apply goes with --damaged only') : ok({ command: 'items', home, store, inputFile: flagOf(flags, '--input', '') });
};

const BUILDERS: Readonly<Record<string, (context: Context) => Result<Options, OptionsError>>> = {
  '--version': () => ok({ command: 'version' }),
  // The absolute path of each tool of the package, for the agents that start them.
  paths: pathsOptions,
  update: updateOptions,
  plugins: pluginsOptions,
  background: backgroundOptions,
  backup: backupOptions,
  'background-job': ({ flags }) => ok({ command: 'background-job', isHold: flags.includes('--hold') }),
  check: (context) =>
    ok({
      command: 'check',
      pluginsFolder: context.pluginsFolder,
      memoryFolder: `${context.home}/memory`,
      store: context.store,
      marker: context.marker,
      home: context.home,
      oldHome: `${context.workspace}/${OLD_HOME}`,
      ...(context.flags.includes('--accept') && { accept: valuesOf(context.flags, '--accept') }),
    }),
  // The archive months older than 12 months go only with this flag: the owner's yes.
  tidy: (context) => ok({ command: 'tidy', pluginsFolder: context.pluginsFolder, home: context.home, deleteArchives: context.flags.includes('--delete-archives') }),
  'store-prune': storePruneOptions,
  items: itemsOptions,
  people: (context) => ok({ command: 'people', home: context.home, store: context.store, inputFile: flagOf(context.flags, '--input', '') }),
  words: (context) => ok({ command: 'words', home: context.home, store: context.store, inputFile: flagOf(context.flags, '--input', '') }),
  'new-places': newPlacesOptions,
  plan: planOptions,
  write: writeOptions,
  collect: (context) => {
    const place = { pluginsFolder: context.pluginsFolder, workspace: context.workspace, home: context.home, store: context.store, marker: context.marker };
    const outFile = flagOf(context.flags, '--out', '');
    const [isComplete, isUnattended] = [context.flags.includes('--complete'), context.flags.includes('--unattended')];
    return ok({ command: 'collect', ...place, ...(outFile !== '' && { outFile }), ...(isComplete && { isComplete }), ...(isUnattended && { isUnattended }) });
  },
  changes: (context) =>
    withCollect('changes', context, {
      command: 'changes',
      home: context.home,
      store: context.store,
      collectFile: context.collectFile,
      pluginsFolder: context.pluginsFolder,
      workspace: context.workspace,
      marker: context.marker,
    }),
  done: doneOptions,
  diff: (context) => withCollect('diff', context, { command: 'diff', home: context.home, store: context.store, collectFile: context.collectFile }),
  snapshot: snapshotOptions,
  'store-setup': storeSetupOptions,
  'context-file': contextFileOptions,
};

// The workspace is the folder that holds `.marcel/`. With no flag it is the folder the command runs in.
const workspaceIn = (flags: ReadonlyArray<string>, cwd: string): string => flagOf(flags, '--workspace', cwd);

// The workspace of a command line that parseOptions took.
export const workspaceOf = (argv: ReadonlyArray<string>, cwd: string): string => workspaceIn(splitValues(argv), cwd);

export const parseOptions = (argv: ReadonlyArray<string>, cwd: string, now: Date = new Date()): Result<Options, OptionsError> => {
  if (argv.length === 0) return refuse('no command');
  const [command = '', ...flags] = splitValues(argv);
  if (!Object.hasOwn(BUILDERS, command)) return refuse(`unknown command: ${command}`);
  const workspace = workspaceIn(flags, cwd);
  const home = `${workspace}/${NEW_HOME}`;
  const context = {
    flags,
    now,
    cwd,
    workspace,
    home,
    pluginsFolder: `${home}/plugins`,
    store: flagOf(flags, '--store', `${home}/store`),
    collectFile: flagOf(flags, '--collect', ''),
    marker: `${home}/store-sync.json`,
  };
  // The reasons of the command first: they say more than "needs a value".
  const options = BUILDERS[command]?.(context) ?? refuse(`unknown command: ${command}`);
  if (!options.ok) return options;
  const checked = checkFlags(...flagsToCheck(command, flags));
  if (checked.ok) return options;
  return refuse(checked.error, command === 'backup' ? BACKUP_USAGE : USAGE);
};
