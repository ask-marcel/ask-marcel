import { ANSWERS_FILE, answersText, FOUND_FILE, joinedForDay, openPlaces, parseAnswers, parseFound } from '../domain/new-places.ts';
import type { Answer, Answers, FoundPlaces, OpenPlaces, Place } from '../domain/new-places.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import type { StoreSetup } from './store-setup.ts';
import type { StoreZone } from './store-zone.ts';
import { windowOfStore } from './store-settings.ts';
import { heldPlaces } from './synced-sources.ts';

export type NewPlacesDeps = { readonly files: Files; readonly home: string; readonly store: string; readonly copy: StoreSetup['background'] };

// `firstLook`: how many places are not in the store, one time after the first look. `sitesToTell` and `parts`: the sites and the parts
// that no earlier answer of the command gave. `sites`: each new site, for an owner who asks for the names.
export type NewPlacesSummary = {
  readonly firstLook?: number;
  readonly ask: ReadonlyArray<Pick<Place, 'id' | 'kind' | 'name' | 'with'>>;
  readonly sitesToTell: number;
  readonly sites: ReadonlyArray<Pick<Place, 'id' | 'name'>>;
  readonly parts: ReadonlyArray<string>;
};
// With `startedAt`: the copy runs in the background, and the lines on the zone are for the owner, as in `store-setup`.
export type AnsweredSummary = StoreZone['said'] & { readonly copying: ReadonlyArray<string>; readonly never: ReadonlyArray<string>; readonly startedAt?: string };

export type NewPlacesAnswer = { readonly yes: ReadonlyArray<string>; readonly no: ReadonlyArray<string> };

const STEP = 'newPlaces';
const failed = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

type Now = { readonly found: FoundPlaces; readonly answers: Answers; readonly open: OpenPlaces };

const NOTHING: FoundPlaces = { firstLookAt: '', notCopied: 0, found: [], joined: [] };

// With no look of the sync tool yet, nothing is new. Answers that the disk refuses stop the command: without them, a "no" would be asked again.
const nowOf = async ({ files, home, store }: NewPlacesDeps): Promise<Result<Now, StepError>> => {
  const text = await files.readText(`${store}/${FOUND_FILE}`);
  const found = parseFound(text.ok ? text.value : '') ?? NOTHING;
  const kept = await files.readText(`${home}/${ANSWERS_FILE}`);
  if (!kept.ok && kept.error.kind !== 'not-found') return failed(kept.error.kind, `cannot read ${home}/${ANSWERS_FILE}: ${kept.error.message}`);
  const answers = parseAnswers(kept.ok ? kept.value : '');
  return ok({ found, answers, open: openPlaces(found, answers, await heldPlaces(files, store)) });
};

const keep = async ({ files, home }: NewPlacesDeps, answers: Answers): Promise<Result<void, StepError>> => {
  const written = await files.writeText(`${home}/${ANSWERS_FILE}`, answersText(answers));
  return written.ok ? ok(undefined) : failed(written.error.kind, `cannot write ${home}/${ANSWERS_FILE}: ${written.error.message}`);
};

// What is new and not answered. What nobody asks about is said one time, so the command keeps what it gave.
export const showNewPlaces = async (deps: NewPlacesDeps): Promise<Result<NewPlacesSummary, StepError>> => {
  const now = await nowOf(deps);
  if (!now.ok) return now;
  const { found, answers, open } = now.value;
  const isFirst = answers.firstLookTold === '' && found.firstLookAt !== '';
  const isNews = ({ id }: { readonly id: string }): boolean => !answers.told.has(id);
  const [sites, parts] = [open.sites.filter((site) => isNews(site)), open.parts.filter((part) => isNews(part))];
  const news = [...sites, ...parts].map(({ id }) => id);
  const isSame = !isFirst && news.length === 0;
  const kept = isSame ? ok(undefined) : await keep(deps, { ...answers, firstLookTold: found.firstLookAt, told: new Set([...answers.told, ...news]) });
  if (!kept.ok) return kept;
  return ok({
    ...(isFirst && found.notCopied > 0 && { firstLook: found.notCopied }),
    ask: open.ask.map(({ id, kind, name, with: more }) => ({ id, kind, name, with: more })),
    sitesToTell: sites.length,
    sites: open.sites.map(({ id, name }) => ({ id, name })),
    parts: parts.map(({ name }) => name),
  });
};

const withAnswer = (answers: Answers, places: ReadonlyArray<Place>, answer: Answer): Answers => ({
  ...answers,
  answers: new Map([...answers.answers, ...places.flatMap(({ keys }) => keys.map((key) => [key, answer] as const))]),
  ...(answer === 'yes' && { names: new Map([...answers.names, ...places.flatMap(({ names }) => names)]) }),
});

const NO_WINDOW = 'the store keeps no first day: run store-setup with the sources that the owner named';

type Copied = StoreZone['said'] & { readonly startedAt: string };

// Starts the copy of these places in the background, with the first day that the store has.
const startCopy = async ({ files, store, copy }: NewPlacesDeps, wanted: ReadonlyArray<Place>): Promise<Result<Copied, StepError>> => {
  const window = await windowOfStore(files, store);
  if (window === undefined) return failed('no-window', NO_WINDOW);
  const flags = wanted.flatMap((place) => place.flags);
  const started = await copy(window, flags);
  if (!started.ok) return started;
  const { startedAt, zoneKept, zoneChanged } = started.value;
  return ok({ startedAt, ...(zoneKept !== undefined && { zoneKept }), ...(zoneChanged !== undefined && { zoneChanged }) });
};

// The words of the owner. A "no" is kept first, because it needs no other program. A "yes" is kept only when its copy has begun: else it
// is asked again.
export const answerNewPlaces = async (deps: NewPlacesDeps, { yes, no }: NewPlacesAnswer): Promise<Result<AnsweredSummary, StepError>> => {
  const now = await nowOf(deps);
  if (!now.ok) return now;
  const { answers: before, open } = now.value;
  const places = [...open.ask, ...open.sites];
  const unknown = [...yes, ...no].find((id) => places.every((place) => place.id !== id));
  if (unknown !== undefined) return failed('unknown-place', `no new place without an answer has the id ${unknown}: run new-places again, and use its ids`);
  const [wanted, refused] = [places.filter(({ id }) => yes.includes(id)), places.filter(({ id }) => no.includes(id))];
  const names = { copying: wanted.map(({ name }) => name), never: refused.map(({ name }) => name) };
  const answers = withAnswer(before, refused, 'no');
  const kept = refused.length === 0 ? ok(undefined) : await keep(deps, answers);
  if (!kept.ok || wanted.length === 0) return kept.ok ? ok(names) : kept;
  const copied = await startCopy(deps, wanted);
  if (!copied.ok) return copied;
  const done = await keep(deps, withAnswer(answers, wanted, 'yes'));
  return done.ok ? ok({ ...names, ...copied.value }) : done;
};

type PlanPlaces = Pick<NewPlacesDeps, 'files' | 'home' | 'store'>;

// For `plan`: the line on what comes in by itself, and what to keep after the plan is written. Answers that cannot be read stay as they
// are, and the plan has the line.
export const joinedPlacesForPlan = async (
  { files, home, store }: PlanPlaces,
  today: string
): Promise<{ readonly lines: ReadonlyArray<string>; readonly keepShown: () => Promise<void> }> => {
  const text = await files.readText(`${store}/${FOUND_FILE}`);
  const kept = await files.readText(`${home}/${ANSWERS_FILE}`);
  const before = parseAnswers(kept.ok ? kept.value : '');
  const { lines, after } = joinedForDay(parseFound(text.ok ? text.value : '') ?? NOTHING, before, today);
  const canKeep = kept.ok || kept.error.kind === 'not-found';
  const keepShown = async (): Promise<void> => {
    if (canKeep && answersText(after) !== answersText(before)) await files.writeText(`${home}/${ANSWERS_FILE}`, answersText(after));
  };
  return { lines, keepShown };
};
