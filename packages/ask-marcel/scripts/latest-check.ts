import type { Release } from '../src/domain/release-name.ts';
import { isNewer, releaseOf } from '../src/domain/release-name.ts';
import { releaseInFile, tagOf } from '../src/domain/release-file.ts';

// Installed programs hear about a new version only by `latest.json`. A pull request changes the file after a release is public, and
// nothing else fails when nobody makes it. So this look compares the file with the public releases one time a day.
const DAY_MS = 86_400_000;

type Public = { readonly release: Release; readonly at: number };
type Entry = { readonly tag_name?: unknown; readonly draft?: unknown; readonly published_at?: unknown };

// The answer of GitHub on `/releases`: a draft is not public, and a tag of another form is no version of Ask Marcel.
const publicOf = (releases: ReadonlyArray<Entry>): ReadonlyArray<Public> =>
  releases.flatMap(({ tag_name: tag, draft, published_at: at }) => {
    const release = releaseOf(String(tag).replace(/^v/, ''));
    return draft !== false || release === undefined || tagOf(release) !== tag ? [] : { release, at: Date.parse(String(at)) };
  });

// What is wrong, or nothing.
export const latestProblem = (file: string, releases: ReadonlyArray<Entry>, now: number): string | undefined => {
  const announced = releaseInFile(file);
  if (announced === undefined) return 'latest.json does not have the form that the installed programs read.';
  const all = publicOf(releases);
  if (all.every(({ release }) => release !== announced))
    return `latest.json names ${announced}, and there is no public release with this name. Its users would open a page that is not there.`;
  const missed = all.filter(({ release, at }) => isNewer(release, announced) && now - at > DAY_MS).map(({ release }) => release);
  if (missed.length === 0) return undefined;
  return `${missed.join(', ')} is public for more than a day, and latest.json still names ${announced}: nobody hears about it. Change latest.json, and "release" in package.json to the name of the next build. When the release was a mistake, delete it.`;
};
