import type { Result } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files, FilesError } from './ports/files.ts';

// What the owner must hear about the move: the page with the way back, and the files to look at. The command that moves can
// be any one, and a scheduled run has nobody to tell. So the news stays in a file of the workspace, and `check` gives it
// until the skill showed it to the owner and deleted the file.
export type MoveNews = { readonly page: string; readonly look: ReadonlyArray<string> };

export const moveNewsPath = (home: string): string => `${home}/moved.json`;

// The page is kept from the workspace folder: a work folder can get another place on the disk.
export const keepMoveNews = async (files: Files, home: string, news: MoveNews): Promise<Result<true, FilesError>> =>
  files.writeText(moveNewsPath(home), `${JSON.stringify(news, undefined, 2)}\n`);

const namesOf = (value: unknown): ReadonlyArray<string> => (Array.isArray(value) ? value.filter((name) => typeof name === 'string') : []);

export const readMoveNews = async (files: Files, home: string): Promise<MoveNews | undefined> => {
  const text = await files.readText(moveNewsPath(home));
  const { page, look } = jsonFieldsOf(text.ok ? text.value : '');
  return typeof page === 'string' ? { page: `${home}/${page}`, look: namesOf(look) } : undefined;
};
