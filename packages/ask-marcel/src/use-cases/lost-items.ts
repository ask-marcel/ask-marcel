import { isPlanName, latestPlanName } from '../domain/plan-file.ts';
import { rescueItems } from '../domain/rescued-items.ts';
import { timeOfStamp } from '../domain/run-stamp.ts';
import { itemsPath, readItemBook } from './items.ts';
import type { Files } from './ports/files.ts';

// `items.json` is not there, but this folder had open work. In a new work folder it is not there too, and that is no fault. What tells
// them apart: a list of a run (`items-open.json`, the output of `items`), or a row with a number in the last plan.

type Places = { readonly files: Files; readonly home: string; readonly workspace?: string };
// The newest list of a run with an item in it. `run`: the name of its folder.
export type LastList = { readonly run: string; readonly file: string; readonly at: string; readonly text: string };
export type LostItems = { readonly reason: string; readonly lastList: LastList | undefined; readonly plan: string | undefined; readonly highest: number };

const ROW = /^(?:\| |- )#(\d{1,9}) /gm;

export const lastListAt = async (files: Files, home: string): Promise<LastList | undefined> => {
  const runs = await files.listEntries(`${home}/runs`);
  if (!runs.ok) return undefined;
  const names = runs.value.map(({ name }) => name).toSorted((one, other) => other.localeCompare(one));
  for (const run of names) {
    const file = `${home}/runs/${run}/items-open.json`;
    const text = await files.readText(file);
    if (text.ok && rescueItems(text.value).items.length > 0) return { run, file, at: timeOfStamp(run), text: text.value };
  }
  return undefined;
};

const lastPlanAt = async ({ files, workspace }: Places): Promise<{ readonly path: string; readonly highest: number } | undefined> => {
  if (workspace === undefined) return undefined;
  const names = await files.listFileNames(workspace);
  if (!names.ok) return undefined;
  const name = latestPlanName(names.value.filter((one) => isPlanName(one)));
  if (name === undefined) return undefined;
  const text = await files.readText(`${workspace}/${name}`);
  const numbers = text.ok ? Array.from(text.value.matchAll(ROW), ([, digits]) => Number(digits)) : [];
  return numbers.length === 0 ? undefined : { path: `${workspace}/${name}`, highest: Math.max(...numbers) };
};

// Undefined: the file is there, or this folder had no open work.
export const lostItemsAt = async (places: Places): Promise<LostItems | undefined> => {
  const { files, home } = places;
  const file = itemsPath(home);
  const text = await files.readText(file);
  if (text.ok || text.error.kind !== 'not-found') return undefined;
  const [lastList, plan] = [await lastListAt(files, home), await lastPlanAt(places)];
  const seen = plan?.path ?? lastList?.file;
  if (seen === undefined) return undefined;
  return { reason: `there is no file ${file}, but this folder had open work: ${seen}`, lastList, plan: plan?.path, highest: plan?.highest ?? 0 };
};

// Why no plan can come from the open work, or undefined.
export const itemsFaultAt = async (places: Places): Promise<string | undefined> => {
  const book = await readItemBook(places.files, places.home);
  if (!book.ok) return book.error.message;
  const lost = await lostItemsAt(places);
  return lost?.reason;
};
