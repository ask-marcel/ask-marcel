import type { WaitingMail } from '../domain/waiting-mail.ts';
import { closedWaitingMail, hasWaitingMail, notReadLines, waitingMailAfter, waitingMailLines, waitingNow, withWaitingMail } from '../domain/waiting-mail.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';
import { problemsAfter } from './small-fetch.ts';

type Places = { readonly files: Files; readonly store: string; readonly home: string };

const pathOf = (home: string): string => `${home}/waiting-mail.json`;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const ALL_GOOD = 0;

type MailNews = { readonly isTold: boolean; readonly inDigest: (digest: string) => string };
const NO_NEWS: MailNews = { isTold: false, inDigest: (digest) => digest };

// What the updates of the run left. Undefined: the last update is not known.
const waitingAfter = async (places: Pick<Places, 'files' | 'store'>, startedAt: string, restAsOf: string | undefined): Promise<ReadonlyArray<WaitingMail> | undefined> => {
  const last = await lastUpdateOf(places.files, places.store);
  if (last === undefined) return undefined;
  const small = restAsOf === undefined ? undefined : await problemsAfter(places, new Date(startedAt), ALL_GOOD);
  return waitingNow(last.text, small);
};

// For the row of the store in `collect`: the update ended well, and still some mail is not in the copy.
export type NotComplete = { readonly notComplete?: string };
export const notCompleteOf = async (places: Pick<Places, 'files' | 'store'>, startedAt: string, restAsOf: string | undefined): Promise<NotComplete> => {
  const waiting = await waitingAfter(places, startedAt, restAsOf);
  return waiting === undefined || waiting.length === 0 ? {} : { notComplete: 'some mail waits for the next update: `changes` names it' };
};

// For `changes`: must the run tell of mail that waits for a later update? The mark is on the disk before the digest. `restAsOf`: only
// after a small update.
export const waitingMailNews = async ({ files, store, home }: Places, startedAt: string, restAsOf: string | undefined): Promise<MailNews> => {
  const now = await waitingAfter({ files, store }, startedAt, restAsOf);
  if (now === undefined) return NO_NEWS;
  const before = await textAt(files, pathOf(home));
  if (before === '' && now.length === 0) return NO_NEWS;
  const after = waitingMailAfter(before, now, { startedAt, pending: await textAt(files, `${home}/pending-run.json`) });
  await files.writeText(pathOf(home), after);
  const lines = waitingMailLines(after, { startedAt });
  return { isTold: lines.length > 0, inDigest: (digest) => withWaitingMail(digest, lines, notReadLines(after, { startedAt }).length > 0) };
};

type MailForPlan = { readonly waitingMail: ReadonlyArray<string>; readonly notReadMail: ReadonlyArray<string>; readonly hasWaitingMail: boolean };
export const waitingMailForPlan = async (files: Files, home: string, startedAt: string): Promise<MailForPlan> => {
  const text = await textAt(files, pathOf(home));
  return { waitingMail: waitingMailLines(text, { startedAt }), notReadMail: notReadLines(text, { startedAt }), hasWaitingMail: hasWaitingMail(text) };
};

// After the close of a run: the owner heard it.
export const closeWaitingMail = async (files: Files, home: string, startedAt: string): Promise<void> => {
  const before = await textAt(files, pathOf(home));
  if (before !== '') await files.writeText(pathOf(home), closedWaitingMail(before, startedAt));
};
