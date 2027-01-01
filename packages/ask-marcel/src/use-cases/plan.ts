import { slowPluginsLine } from '../domain/slow-plugins.ts';
import { changedNotesLines } from '../domain/changed-notes.ts';
import { keptNotesLines } from '../domain/kept-notes.ts';
import type { CleanUp, CleanUpState } from '../domain/clean-up.ts';
import { checkCleanUp, cleanUpStatus } from '../domain/clean-up.ts';
import { copyAgeOf } from '../domain/copy-age.ts';
import { inboxFoldersOf } from '../domain/folder-rules.ts';
import type { IndexedMessage } from '../domain/message-index.ts';
import { moveListOf, moveListText } from '../domain/move-list.ts';
import { newStartsOf } from '../domain/moved-draft.ts';
import type { Written } from '../domain/written-lines.ts';
import { NOTHING_WRITTEN, writtenOf } from '../domain/written-lines.ts';
import { batchesIn } from './apply-checks.ts';
import type { PlanParts } from '../domain/plan-file.ts';
import { isThisWeek, leftOutOf, newNameLine, nextWeekLine, planFileName, planPartsOf, previousPlanName } from '../domain/plan-file.ts';
import { signInOf } from '../domain/plan-sign-in.ts';
import type { PlanText } from '../domain/plan-text.ts';
import { restingOf } from '../domain/plugin-times.ts';
import { parsePlanText } from '../domain/plan-text.ts';
import { blocksOutside } from '../domain/plan-view.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { renderWeek } from '../domain/week-file.ts';
import { localOf, weekStartOf } from '../domain/zone-time.ts';
import { hasCutChats } from './cut-chats.ts';
import { planMark } from './open-runs.ts';
import { oldPlanWords } from './old-plan-words.ts';
import { oldListsForPlan } from './old-lists.ts';
import { stoppedForPlan } from './background.ts';
import { failedStateAt, keepTold } from './failed-sources.ts';
import type { OffPlugin } from '../domain/off-plugins.ts';
import { keepPlacesShown } from './find-no-access.ts';
import { firstCopyForPlan } from './first-copy-news.ts';
import { readItemBook } from './items.ts';
import { missingFaultAt } from './lost-items.ts';
import { agendaOf, folderRulesAt, inboxListAt, noAccessOf, pluginSecondsOf, receiptAt, sourcesOf, timedSourcesOf, zoneOf } from './plan-inputs.ts';
import { changedNotesFor, copiesLimit, keptNotesFor } from './changed-notes.ts';
import type { Clock } from './ports/clock.ts';
import type { CommandStart } from '../domain/shell-line.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';
import { readCollect } from './read-collect.ts';
import { joinedPlacesForPlan } from './new-places.ts';
import { runWrites } from './run-writes.ts';
import { stuckNotes } from './stuck-notes.ts';
import { writeFiles } from './write-files.ts';
import { waitingMailForPlan } from './waiting-mail.ts';
import { zoneLinesFor } from './zone-news.ts';
import { storeSettingsPath } from './store-settings.ts';

// `plan` writes the week file again from the data: the item file, the agenda of the store, the collect summary and
// the text of the agent. Before it changes a file, it keeps a copy of that file in the folder of the run. It also
// writes the move list of the run (`moves.json`): the plan shows the counts of that list.

export type PlanDeps = {
  readonly files: Files;
  // Reads the message index of the store, for the ids of the moves.
  readonly reader: Store;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly workspace: string;
  readonly home: string;
  readonly store: string;
  readonly version: string;
  // The IANA zone of this computer: the last choice, after the profile and the store.
  readonly computerZone: string;
  // The words that start a set-up of this workspace, or null with an older sync tool (`old-lists.ts`).
  readonly setUpCommand?: CommandStart | null;
  // Is there a plugin, on, waiting or with a fault? Not given: the plan does not know.
  readonly hasPlugins?: () => Promise<boolean>;
  // The plugins that wait for the owner's yes when the plan is written: a yes in the run takes one away.
  readonly offPlugins?: () => Promise<ReadonlyArray<OffPlugin>>;
};

export type PlanSummary = {
  readonly file: string;
  readonly zone: string;
  readonly zoneSource: string;
  // The copy of the file that this run changed, or null when it changed none.
  readonly before: string | null;
  // The week file before this week, when this run starts a new week.
  readonly previous: string | null;
  readonly open: number;
  // The rows of the agenda of the store, with the cancelled and declined meetings.
  readonly agendaRows: number;
  readonly agendaBadLines: number;
  // `ok`, `missing` (no clean-up in the text file) or `not checked: <why>`. A wrong clean-up refuses the text file.
  readonly cleanUp: string;
  // The Inbox threads of the Inbox list of `changes`, or null when the run has no list with an Inbox folder.
  readonly inboxThreads: number | null;
  // The sections of the old week file that the new one does not have, when there is one. `before` has their text, or
  // `previous` at the first plan of a week.
  readonly leftOut?: ReadonlyArray<string>;
  // The time of the plugins and the slowest one, when they took 5 minutes or more: the line of the plan.
  readonly slowPlugins?: string;
  // Only when the plan is long, so that the file starts with a first page: who chose its rows.
  readonly firstPage?: 'chosen' | 'by date';
  // The items with a deadline by the next working day that the first page has no room for.
  readonly deadlinesWithNoRow?: ReadonlyArray<number>;
  // Only for a long plan whose text chose no rows: what the agent does now.
  readonly chooseRows?: string;
  // The words of an earlier plan that name a day, and that came again after the one refusal (`old-plan-words.ts`).
  readonly oldWords?: ReadonlyArray<string>;
};

export type MakePlan = (collectFile: string, textFile: string) => Promise<Result<PlanSummary, StepError>>;

const STEP = 'plan';
const NO_PARTS: PlanParts = { made: null, pastDays: [], notes: null };

// `old`: the text of the week file that the run writes again, or of the week before at the first plan of a week.
type Carried = {
  readonly old: string;
  readonly parts: PlanParts;
  readonly before: string | null;
  readonly previous: string | null;
  readonly writes: ReadonlyArray<readonly [string, string]>;
};
// The run folder, the week file, the copy of the file that the run changes, the Monday and today, in the zone.
type Place = { readonly run: string; readonly file: string; readonly before: string; readonly weekStart: string; readonly today: string };

const wrongText = (path: string, why: string): Result<never, StepError> => err({ step: STEP, cause: 'invalid-text', message: `cannot read the plan text in ${path}: ${why}` });

const readPlanText = async (files: Files, path: string): Promise<Result<PlanText, StepError>> => {
  const text = await files.readText(path);
  if (!text.ok) return err({ step: STEP, cause: text.error.kind, message: text.error.message });
  const parsed = parsePlanText(text.value);
  return parsed.ok ? parsed : wrongText(path, parsed.error.message);
};

// The texts for Teams of today, when a run wrote them: the first page links that file.
const textsFileOf = async ({ files, workspace }: PlanDeps, today: string): Promise<{ readonly textsFile?: string }> => {
  const name = `teams-texts-${today}.md`;
  const found = await files.exists(`${workspace}/${name}`);
  return found.ok && found.value ? { textsFile: name } : {};
};

// The calendar drafts that this run proposes to move. A bad ops file is a matter of `write plan`, which names it.
const newStartsIn = async (files: Files, run: string): Promise<ReadonlyMap<string, string>> => {
  const writes = await runWrites(files, run);
  return newStartsOf(writes.ok ? writes.value : []);
};

// What `write apply` did for this run. A batch that cannot be read says nothing: the plan then says "proposed", as before the batch.
const writtenIn = async (files: Files, home: string, run: string): Promise<Written> => {
  const batches = await batchesIn(files, home);
  const stamp = run.slice(run.lastIndexOf('/') + 1);
  return batches.ok ? writtenOf(batches.value.filter((batch) => batch.run.endsWith(`/${stamp}`))) : NOTHING_WRITTEN;
};

// The first run of a week: the notes of the week before come back, and that file gets one line to the new file. The file
// of this week with the old name gives all its parts.
const fromPrevious = async (deps: PlanDeps, place: Place): Promise<Result<Carried, StepError>> => {
  const names = await deps.files.listFileNames(deps.workspace);
  const previous = previousPlanName(names.ok ? names.value : [], place.weekStart);
  if (previous === undefined) return ok({ old: '', parts: NO_PARTS, before: null, previous: null, writes: [] });
  const path = `${deps.workspace}/${previous}`;
  const text = await deps.files.readText(path);
  if (!text.ok) return err({ step: STEP, cause: text.error.kind, message: text.error.message });
  const sameWeek = isThisWeek(previous, place.weekStart);
  const line = sameWeek ? newNameLine(place.weekStart) : nextWeekLine(place.weekStart);
  const writes: ReadonlyArray<readonly [string, string]> = text.value.includes(line)
    ? []
    : [
        [place.before, text.value],
        [path, `${text.value.trimEnd()}\n\n${line}\n`],
      ];
  const all = planPartsOf(text.value, place.today);
  const parts = sameWeek ? all : { ...NO_PARTS, notes: all.notes };
  return ok({ old: text.value, parts, before: writes.length === 0 ? null : place.before, previous, writes });
};

// The week file of this week, when a run of this week wrote it: its parts come back, and a copy of it stays.
const carriedOf = async (deps: PlanDeps, place: Place): Promise<Result<Carried, StepError>> => {
  const current = await deps.files.readText(place.file);
  if (current.ok) {
    const parts = planPartsOf(current.value, place.today);
    return ok({ old: current.value, parts, before: place.before, previous: null, writes: [[place.before, current.value]] });
  }
  return current.error.kind === 'not-found' ? fromPrevious(deps, place) : err({ step: STEP, cause: current.error.kind, message: current.error.message });
};

type Checked = { readonly state: CleanUpState; readonly inboxThreads: number | null; readonly moveList: string };

// The messages of the store, only for a clean-up that moves mail: the plan of a run with no move needs no index.
const messagesFor = async (deps: PlanDeps, cleanUp: CleanUp | null): Promise<Result<ReadonlyArray<IndexedMessage>, StepError>> => {
  if (cleanUp === null || cleanUp.moves.length + cleanUp.otherMoves.length === 0) return ok([]);
  const index = await deps.reader.readMessageIndex(`${deps.store}/Mailbox/_meta/messages.jsonl`);
  return index.ok ? ok(index.value.messages) : err({ step: STEP, cause: index.error.kind, message: `no message index in the store (${index.error.message})` });
};

// With no mail in the copy, nothing can check a move, so the list stays empty. The answer of `plan` says how many moves are left out.
const withNoMail = (cleanUp: CleanUp | null, now: Date): Checked => ({
  moveList: moveListText({ version: 1, at: now.toISOString(), moves: [] }),
  state: { kind: 'no-mail', leftOut: cleanUp === null ? 0 : cleanUp.moves.length + cleanUp.otherMoves.length },
  inboxThreads: null,
});

// `moved`: the moves that a batch of this run did already.
type MailNow = { readonly now: Date; readonly hasMail: boolean; readonly moved: Written['moves'] };

// The clean-up of the text against the Inbox list of the run (`inbox.json` of `changes`) and the folder table, and the
// text of the move list. No clean-up gives an empty list, so that a list of an earlier plan of the run never stays.
const checkedCleanUp = async (deps: PlanDeps, text: PlanText, run: string, { now, hasMail, moved }: MailNow): Promise<Result<Checked, StepError>> => {
  if (!hasMail) return ok(withNoMail(text.cleanUp, now));
  const list = await inboxListAt(deps.files, `${run}/inbox.json`);
  const rules = await folderRulesAt(deps.files, `${deps.home}/memory/folder-rules.md`);
  const checked = checkCleanUp(text.cleanUp, list, rules);
  if (!checked.ok) return err({ step: STEP, cause: 'invalid-text', message: checked.error.message });
  const messages = await messagesFor(deps, text.cleanUp);
  if (!messages.ok) return messages;
  const moves = moveListOf(text.cleanUp, messages.value, inboxFoldersOf(rules), now.toISOString(), moved);
  if (!moves.ok) return err({ step: STEP, cause: 'invalid-text', message: moves.error.message });
  const moveList = moveListText(moves.value);
  return ok({ moveList, state: checked.value, inboxThreads: list === undefined || list.folders.length === 0 ? null : list.threads.length });
};

const placeOf = (deps: PlanDeps, now: Date, zone: string, startedAt: string): Place => {
  const weekStart = weekStartOf(now, zone);
  const run = `${deps.home}/runs/${runStamp(new Date(startedAt))}`;
  return { run, file: `${deps.workspace}/${planFileName(weekStart)}`, before: `${run}/plan-before.md`, weekStart, today: localOf(now.toISOString(), zone).day };
};

type CheckedText = Checked & { readonly oldWords: ReadonlyArray<string> | undefined };

// The text of the agent against the days that the plan shows, then its clean-up.
const checkedText = async (
  deps: PlanDeps,
  { text, textFile, zone }: { readonly text: PlanText; readonly textFile: string; readonly zone: string },
  place: Place,
  mail: MailNow
): Promise<Result<CheckedText, StepError>> => {
  const outside = blocksOutside(text.rows, place, zone);
  const old = outside === undefined ? await oldPlanWords(deps.files, deps.home, { folder: place.run, text, zone, today: place.today }) : { problem: outside };
  if (old.problem !== undefined) return err({ step: STEP, cause: 'invalid-text', message: `cannot use the plan text in ${textFile}: ${old.problem}` });
  const checked = await checkedCleanUp(deps, text, place.run, mail);
  return checked.ok ? ok({ ...checked.value, oldWords: old.words }) : checked;
};

const pluginsNow = async (deps: PlanDeps): Promise<{ readonly offPlugins: ReadonlyArray<OffPlugin>; readonly hasPlugins: boolean }> => ({
  offPlugins: (await deps.offPlugins?.()) ?? [],
  hasPlugins: (await deps.hasPlugins?.()) ?? true,
});

const slowIn = (collectText: string): Pick<PlanSummary, 'slowPlugins'> => {
  const slowPlugins = slowPluginsLine(timedSourcesOf(collectText), pluginSecondsOf(collectText));
  return slowPlugins === undefined ? {} : { slowPlugins };
};

// For `done`, the move list says that the run has a plan. With no week file, the owner has none.
const withNoList = async <T>(files: Files, { run }: Place, failed: T): Promise<T> => {
  await files.remove(`${run}/moves.json`);
  return failed;
};

// A page by date has no advice, and it cannot know what is urgent. No refusal: a run must never end with no plan.
const CHOOSE_ROWS =
  'The text file has no `firstPage`, so the rows of the first page stand by date, with no advice. Choose them (`references/plan-commands.md`, "The first page") and run `plan` again. In the first version of step 5, leave it. Also when `plan` refused your rows three times in this run.';
const chooseRowsIn = ({ firstPage }: PlanText, form: PlanSummary['firstPage']): Pick<PlanSummary, 'chooseRows'> =>
  form === 'by date' && firstPage === undefined ? { chooseRows: CHOOSE_ROWS } : {};

const leftOutIn = (old: string, plan: string): Pick<PlanSummary, 'leftOut'> => {
  const titles = leftOutOf(old, plan);
  return titles.length === 0 ? {} : { leftOut: titles };
};

export const createPlan =
  (deps: PlanDeps): MakePlan =>
  async (collectFile, textFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const text = await readPlanText(deps.files, textFile);
    if (!text.ok) return text;
    const book = await readItemBook(deps.files, deps.home);
    if (!book.ok) return book;
    const missing = await missingFaultAt(deps);
    if (missing !== undefined) return err(missing);
    const now = deps.clock.now();
    const storeConfig = await storeSettingsPath(deps.files, deps.store);
    const zone = await zoneOf(deps.files, { profile: `${deps.home}/memory/profile.md`, storeConfig }, deps.computerZone);
    const place = placeOf(deps, now, zone.zone, collected.value.record.startedAt);
    const firstCopy = await firstCopyForPlan(deps, collected.value.record.startedAt);
    const batches = await writtenIn(deps.files, deps.home, place.run);
    const cleanUp = await checkedText(deps, { text: text.value, textFile, zone: zone.zone }, place, { now, hasMail: firstCopy.news.noMail === undefined, moved: batches.moves });
    if (!cleanUp.ok) return cleanUp;
    const carried = await carriedOf(deps, place);
    if (!carried.ok) return carried;
    const agenda = await agendaOf(deps.files, `${deps.store}/Calendar/_agenda.jsonl`);
    const noAccess = await noAccessOf(deps.files, `${place.run}/no-access.json`);
    const { parts } = carried.value;
    const storeZone = await zoneLinesFor(deps.files, deps.home, collected.value.record, storeConfig);
    const failed = await failedStateAt(deps.files, deps.home);
    const { day: today } = localOf(now.toISOString(), zone.zone);
    const copiesKept = await copiesLimit(deps.files, deps.home, storeConfig, today);
    const slow = slowIn(collected.value.text);
    const joined = await joinedPlacesForPlan(deps, today);
    const view = {
      now,
      zone,
      storeZone: storeZone.lines,
      weekStart: place.weekStart,
      made: parts.made,
      version: deps.version,
      sources: sourcesOf(collected.value.text),
      ...slow,
      resting: restingOf(collected.value.text),
      copyAge: copyAgeOf(collected.value.text),
      failed,
      changedNotes: changedNotesLines(await changedNotesFor(deps.files, deps.home, now), deps.store, copiesKept),
      keptNotes: keptNotesLines(await keptNotesFor(deps.files, deps.home, now), deps.store),
      ...(await pluginsNow(deps)),
      stuck: await stuckNotes(deps.files, deps.store),
      hasCutChats: await hasCutChats(deps.files, deps.home, collected.value.record.startedAt),
      ...(await waitingMailForPlan(deps.files, deps.home, collected.value.record.startedAt)),
      oldLists: await oldListsForPlan(deps, collected.value.record.startedAt, deps.setUpCommand),
      firstCopy: firstCopy.news,
      joined: joined.lines,
      signIn: signInOf(collected.value.text),
      stopped: await stoppedForPlan(deps, { now, zone: zone.zone }, signInOf(collected.value.text)),
      noAccess,
      cleanUp: cleanUp.value.state,
      receipt: await receiptAt(deps.files, `${deps.home}/plugins-applied.json`),
    };
    const texts = { ...(await textsFileOf(deps, today)), newStarts: await newStartsIn(deps.files, place.run), written: batches };
    const data = { ...view, ...texts, items: book.value.items, meetings: agenda.rows, text: text.value, pastDays: parts.pastDays, notes: parts.notes };
    const week = renderWeek(data, carried.value.old);
    if (!week.ok) return wrongText(textFile, week.error.message);
    const { plan, ...form } = week.value;
    const mark = await planMark(deps.files, deps.home, runStamp(new Date(collected.value.record.startedAt)));
    const written = await writeFiles(deps.files, STEP, [[`${place.run}/moves.json`, cleanUp.value.moveList], ...carried.value.writes, [place.file, plan], ...mark]);
    if (!written.ok) return withNoList(deps.files, place, written);
    await storeZone.markShown();
    await keepTold(deps.files, deps.home, failed, now);
    await keepPlacesShown(deps.files, deps.home, `${place.run}/no-access.json`, collected.value.record.startedAt);
    await firstCopy.keepShown();
    await joined.keepShown();
    const counts = { open: book.value.items.filter((item) => item.state === 'open').length, agendaRows: agenda.rows.length, agendaBadLines: agenda.badLines };
    const checked = { cleanUp: cleanUpStatus(cleanUp.value.state), inboxThreads: cleanUp.value.inboxThreads };
    deps.logger.info('plan.written', { zoneSource: zone.source, ...counts, ...checked, pastDays: parts.pastDays.length, newWeek: carried.value.previous !== null });
    return ok({
      file: place.file,
      zone: zone.zone,
      zoneSource: zone.source,
      before: carried.value.before,
      previous: carried.value.previous,
      ...counts,
      ...checked,
      ...leftOutIn(carried.value.old, plan),
      ...chooseRowsIn(text.value, form.firstPage),
      ...(cleanUp.value.oldWords !== undefined && { oldWords: cleanUp.value.oldWords }),
      ...slow,
      ...form,
    });
  };
