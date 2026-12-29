import type { Release } from './release-name.ts';
import { isTest, releaseOf } from './release-name.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The file `latest.json` in the root of our public repository: the newest version that people can download.
// Installed programs read it for years, so its form never changes. A new form gets a new file name.
export const RELEASE_FILE_LIMIT = 200;

const PAGES = 'https://github.com/ask-marcel/ask-marcel/releases';

// Exactly the two keys, and a version of the right form. A file with one more key counts as no news.
export const releaseInFile = (text: string): Release | undefined => {
  if (text.length > RELEASE_FILE_LIMIT) return undefined;
  const fields = jsonFieldsOf(text);
  // Two keys, with both of ours there (`version` gives no release when it is not).
  return Object.keys(fields).length === 2 && fields['format'] === 1 ? releaseOf(fields['version']) : undefined;
};

// A normal version has a tag with a "v".
export const tagOf = (release: Release): string => `${isTest(release) ? '' : 'v'}${release}`;

// The page with the zips. The address comes from here and never from the file.
export const pageOf = (release: Release | null): string => {
  if (release === null) return PAGES;
  return `${PAGES}/tag/${tagOf(release)}`;
};

// `isBun`: Ask Marcel came from the zip for Bun, which is one for all computers.
export type Computer = { readonly platform: string; readonly arch: string; readonly isBun?: boolean };

const ZIPS: Readonly<Record<string, string>> = {
  'win32 x64': 'ask-marcel-win-x64.zip',
  'darwin arm64': 'ask-marcel-macos-arm64.zip',
  'linux x64': 'ask-marcel-linux-x64.zip',
};

const BUN_ZIP = 'ask-marcel-bun.zip';

// The zip for a computer, or null when there is none for it.
export const zipOf = ({ platform, arch, isBun }: Computer): string | null => (isBun === true ? BUN_ZIP : (ZIPS[`${platform} ${arch}`] ?? null));

// What the user does to get a version. This program cannot know if a later version has a signature: the agent reads that in the zip.
export const stepsFor = (release: Release, computer: Computer): ReadonlyArray<string> => {
  const zip = zipOf(computer);
  const open = `Open ${pageOf(release)}`;
  if (zip === null) return [open, 'There is no zip for this computer.'];
  const browser = computer.platform === 'darwin' ? ' Use Chrome or Edge: Safari can unzip the file by itself.' : '';
  const words = isTest(release) ? 'Install this skill. It is a test zip with no signature.' : 'Install this skill. If it has no signature, tell me before you go on.';
  return [open, `Download ${zip}, and do not unzip it.${browser}`, `Drop the zip into a new message here, and write: "${words}"`];
};
