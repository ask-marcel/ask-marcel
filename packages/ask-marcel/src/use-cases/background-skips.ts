import type { Skip } from '../domain/background-skips.ts';
import { isSkip, parseSkips, skipsText } from '../domain/background-skips.ts';
import type { Files } from './ports/files.ts';

type Places = { readonly files: Files; readonly home: string };
const skipsPath = (home: string): string => `${home}/background-skips.json`;

export const skipsAt = async ({ files, home }: Places, now: Date): Promise<ReadonlyArray<Skip>> => {
  const text = await files.readText(skipsPath(home));
  return text.ok ? parseSkips(text.value, now) : [];
};

// A file that cannot be written costs only the reason in the answer.
export const keepSkipped = async (places: Places, result: string, now: Date): Promise<void> => {
  if (!isSkip(result)) return;
  const skips = [...(await skipsAt(places, now)), { at: now.toISOString(), result }];
  await places.files.writeText(skipsPath(places.home), skipsText(skips));
};
