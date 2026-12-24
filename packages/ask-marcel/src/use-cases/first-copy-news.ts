import type { FirstCopy } from '../domain/first-copy.ts';
import type { CopyNews, ToldCopy } from '../domain/first-copy-view.ts';
import { closedCopy, copyNewsOf, isCopyBehind, parseToldCopy, shownCopy, toldCopyText } from '../domain/first-copy-view.ts';
import { firstCopyAt, hasCalendar, noMailNow } from './first-copy.ts';
import type { Files } from './ports/files.ts';

type Places = { readonly files: Files; readonly store: string; readonly home: string };

const toldPath = (home: string): string => `${home}/first-copy-told.json`;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

type Read = { readonly copy: FirstCopy; readonly told: ToldCopy; readonly news: CopyNews; readonly run: { readonly startedAt: string; readonly pending: string } };

const readNews = async (places: Places, startedAt: string): Promise<Read> => {
  const copy = await firstCopyAt(places);
  const told = parseToldCopy(await textAt(places.files, toldPath(places.home)));
  const run = { startedAt, pending: await textAt(places.files, `${places.home}/pending-run.json`) };
  const noMail = await noMailNow(places);
  return { copy, told, run, news: { ...copyNewsOf(copy, told, run, await hasCalendar(places)), ...(noMail !== undefined && { noMail }) } };
};

// For `changes`: what is missing, and if the last plan does not say it.
export const firstCopyNews = async (
  places: Places,
  startedAt: string
): Promise<{ readonly names: { readonly notCopied?: ReadonlyArray<string> }; readonly news: CopyNews; readonly isBehind: boolean }> => {
  const { news, told } = await readNews(places, startedAt);
  const names = news.awaited.length === 0 ? {} : { notCopied: news.awaited.map(({ name }) => name) };
  return { names, news, isBehind: isCopyBehind(news, told) };
};

// For `plan`: the same, and what to keep after the plan is written.
export const firstCopyForPlan = async (places: Places, startedAt: string): Promise<{ readonly news: CopyNews; readonly keepShown: () => Promise<void> }> => {
  const { copy, told, news, run } = await readNews(places, startedAt);
  const after = toldCopyText(shownCopy(copy, news, told, run));
  const keepShown = async (): Promise<void> => {
    if (after !== toldCopyText(told)) await places.files.writeText(toldPath(places.home), after);
  };
  return { news, keepShown };
};

// After the close of a run: the owner heard of the refused sources that its plan named.
export const closeFirstCopy = async (files: Files, home: string, startedAt: string): Promise<void> => {
  const before = await textAt(files, toldPath(home));
  if (before === '') return;
  const told = closedCopy(parseToldCopy(before), startedAt);
  await files.writeText(toldPath(home), toldCopyText(told));
};
