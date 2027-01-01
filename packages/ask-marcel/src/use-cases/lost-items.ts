import { rescueItems } from '../domain/rescued-items.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { isRunStamp, timeOfStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Items } from './items.ts';
import { itemsPath, readItemBook } from './items.ts';
import type { LastPlan } from './last-plan.ts';
import { lastPlanAt, PLAN_WAY_ON, planUnread } from './last-plan.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// `items.json` is not there, but this folder had open work. In a new work folder it is not there too, and that is no fault. What tells
// them apart: a list of a run with an item (`items-open.json`, the output of `items`), or an item in the last plan.

type Places = { readonly files: Files; readonly home: string; readonly workspace?: string };
// The open items that a run wrote down. `run`: the name of its folder.
export type LastList = { readonly run: string; readonly file: string; readonly at: string; readonly text: string };
// `highest`: the highest number of an item that the plan or a list shows.
export type LostItems = { readonly reason: string; readonly lastList: LastList | undefined; readonly plan: string | undefined; readonly highest: number };

const hasItem = ({ text }: LastList): boolean => rescueItems(text).items.length > 0;

// The newest list first, down to the first one with an item in it. A newer one that is whole and empty says that all was closed since
// then: it is the last list, and the work of the older one must not come back as open. Empty: no list ever had an item.
export const lastListsAt = async (files: Files, home: string): Promise<ReadonlyArray<LastList>> => {
  const runs = await files.listEntries(`${home}/runs`);
  if (!runs.ok) return [];
  const names = runs.value.map(({ name }) => name).filter((name) => isRunStamp(name));
  const newestFirst = names.toSorted((one, other) => other.localeCompare(one));
  const lists: LastList[] = [];
  for (const run of newestFirst) {
    const file = `${home}/runs/${run}/items-open.json`;
    const text = await files.readText(file);
    if (!text.ok) continue;
    const list = { run, file, at: timeOfStamp(run), text: text.value };
    if (hasItem(list)) return [...lists, list];
    if (Array.isArray(jsonFieldsOf(text.value)['items'])) lists.push(list);
  }
  return [];
};

// `unread`: the last plan is there and cannot be read.
type Traces = { readonly lists: ReadonlyArray<LastList>; readonly plan: LastPlan | undefined; readonly unread: string | undefined; readonly highest: number };
const tracesAt = async (places: Places): Promise<Traces> => {
  const { files, home, workspace } = places;
  const lists = await lastListsAt(files, home);
  const read = workspace === undefined ? ok(undefined) : await lastPlanAt(files, workspace);
  const [plan, unread] = read.ok ? [read.value, undefined] : [undefined, read.error];
  const inLists = lists.map(({ text }) => rescueItems(text).nextId - 1);
  return { lists, plan, unread, highest: Math.max(plan?.highest ?? 0, ...inLists) };
};

// A folder in the place of the file is there too: the reader of the items says it, in the same words as `check`.
const isThere = async (files: Files, file: string): Promise<boolean> => {
  const text = await files.readText(file);
  if (text.ok || text.error.kind !== 'not-found') return true;
  const folder = await files.listEntries(file);
  return folder.ok;
};

// Undefined: the file is there, or a folder in its place, or this folder had no open work. With no list, a last plan that cannot be read now is no new folder.
export const lostItemsAt = async (places: Places): Promise<LostItems | undefined> => {
  const file = itemsPath(places.home);
  if (await isThere(places.files, file)) return undefined;
  const { lists, plan, unread, highest } = await tracesAt(places);
  if (highest === 0) {
    if (unread === undefined) return undefined;
    const reason = `there is no file ${file}, and ${planUnread(unread)}. So nobody knows if this folder had open work. ${PLAN_WAY_ON}`;
    return { reason, lastList: lists[0], plan: undefined, highest };
  }
  const seen = plan !== undefined && plan.highest > 0 ? plan.path : (lists.at(-1)?.file ?? '');
  return { reason: `there is no file ${file}, but this folder had open work: ${seen}`, lastList: lists[0], plan: plan?.path, highest };
};

// Why no plan can come from the open work, or undefined.
export const itemsFaultAt = async (places: Places): Promise<string | undefined> => {
  const book = await readItemBook(places.files, places.home);
  if (!book.ok) return book.error.message;
  const lost = await lostItemsAt(places);
  return lost?.reason;
};

// The first number over each item that the last plan and the lists of the runs show.
export const numberAfterTraces = async (places: Places): Promise<number> => {
  const { highest } = await tracesAt(places);
  return highest + 1;
};

// The first number that is free after the open work was damaged or lost, as far as the file, the lists and the last plan show it.
export const freeNumberAt = async (places: Places): Promise<number> => {
  const text = await places.files.readText(itemsPath(places.home));
  return rescueItems(text.ok ? text.value : '', await numberAfterTraces(places)).nextId;
};

// For each command that reads the items or writes them: a missing file must not count as a list with no item.
export const missingFaultAt = async (places: Places): Promise<StepError | undefined> => {
  const lost = await lostItemsAt(places);
  if (lost === undefined) return undefined;
  return { step: 'items', cause: 'items-missing', message: `${lost.reason}. Nothing is changed. The way on: \`references/start-check.md\`, "The open work is damaged"` };
};

export const createItemsGuarded = (places: Places, items: Items): Items => {
  const unlessMissing = async <T>(work: () => Promise<Result<T, StepError>>): Promise<Result<T, StepError>> => {
    const missing = await missingFaultAt(places);
    return missing === undefined ? work() : err(missing);
  };
  return { apply: async (inputFile) => unlessMissing(async () => items.apply(inputFile)), open: async () => unlessMissing(async () => items.open()) };
};
