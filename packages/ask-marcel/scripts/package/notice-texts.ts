/*
 * Finds the text of each library in the program: in its package, in notice-pins.json, or in the lists of the two tool
 * repositories (see notices.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { missingHolders } from './copyright-lines.ts';
import type { BuildReport, Notice } from './notices.ts';
import { cleanText, packedLibraries, publishedText } from './notices.ts';

export type Pin = { readonly name: string; readonly license: string; readonly url: string; readonly sha256: string; readonly note?: string; readonly code?: string };
// A holder in the spelling of the message of the build, and why it is a holder that the texts name. The key is the library.
type Spelling = { readonly holder: string; readonly reason: string };
type Spellings = Readonly<Record<string, ReadonlyArray<Spelling>>>;

export type Pins = {
  readonly bun: string;
  readonly runtime: ReadonlyArray<Pin>;
  readonly libraries: Readonly<Record<string, Pin>>;
  readonly inside: Readonly<Record<string, ReadonlyArray<Pin>>>;
  readonly spellings?: Spellings;
};

// `prebuilt`: a library folder, and the way through the dependencies to each library inside its bundled file.
export type Sources = {
  readonly pins: Pins;
  readonly bun: string;
  readonly prebuilt: Readonly<Record<string, ReadonlyArray<ReadonlyArray<string>>>>;
  readonly syncTexts: string;
  readonly download: (pin: Pin) => Promise<string>;
};

type Library = { readonly folder: string; readonly name: string; readonly version: string; readonly license: string; readonly files: ReadonlyArray<string> };

const NO_NAME = 'no license name';

const libraryAt = (folder: string, files: ReadonlyArray<string>): Library => {
  type Manifest = { readonly name: string; readonly version: string; readonly license?: unknown };
  const { name, version, license } = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as Manifest;
  return { folder, name, version, license: typeof license === 'string' ? license : NO_NAME, files };
};

// Where Node finds `name` for the code of `from`: in its own node_modules, or in one above it.
const resolveFrom = (from: string, name: string): string => {
  const own = path.join(from, 'node_modules', name);
  if (existsSync(own)) return own;
  const above = path.dirname(from);
  if (above === from) throw new Error(`${name} is in a file of another library, and it is not installed`);
  return resolveFrom(above, name);
};

const pinned = async (pin: Pin, download: Sources['download'], name = pin.name): Promise<Notice> => {
  const text = cleanText(await download(pin));
  return { name, license: pin.license, text: pin.note === undefined ? text : `${pin.note}\n\n${text}` };
};

// A pin for another version is a list that nobody looked at for this one.
const pinFor = <T>(pins: Readonly<Record<string, T>>, { name, version }: Library): T | undefined => {
  const other = Object.keys(pins).find((id) => id.startsWith(`${name}@`) && id !== `${name}@${version}`);
  const pin = pins[`${name}@${version}`];
  if (pin === undefined && other !== undefined) throw new Error(`notice-pins.json has ${other}, and the program holds ${version}: look at the new version, then change the pin`);
  return pin;
};

// A helper that rollup or webpack writes in a file with the code of others.
const BUNDLER_HELPER = /getDefaultExportFromCjs|__webpack_(?:require|modules)__/;
const holdsOthers = ({ files }: Library): boolean => files.some((file) => BUNDLER_HELPER.test(readFileSync(file, 'utf8')));

const libraryNotices = async (library: Library, sources: Sources): Promise<ReadonlyArray<Notice>> => {
  const { pins, prebuilt, download } = sources;
  const name = `${library.name} ${library.version}`;
  const text = publishedText(library.folder);
  const pin = text === '' ? pinFor(pins.libraries, library) : undefined;
  const own = pin === undefined ? { name, license: library.license, text } : await pinned(pin, download, name);
  const inside = pinFor(pins.inside, library);
  const known = Object.entries(prebuilt).find(([folder]) => library.folder.endsWith(`/${folder}`))?.[1];
  if (inside === undefined && known === undefined && holdsOthers(library))
    throw new Error(`${name} has a file with the code of others: look which libraries are in it, and add them to "inside" of notice-pins.json`);
  const reached = (known ?? []).map((names) =>
    libraryAt(
      names.reduce((from, next) => resolveFrom(from, next), library.folder),
      []
    )
  );
  const fromPackages = await Promise.all(reached.map((one) => libraryNotices(one, sources)));
  const fromPins = await Promise.all((inside ?? []).map(async (one) => ({ ...(await pinned(one, download)), inside: library.name })));
  return [own, ...fromPackages.flat(), ...fromPins];
};

const OFFICE_PACKAGE = /^@ask-marcel\//;
// The comment that Bun writes above the code of each module of a bundle.
const MODULE_LINE = /^[ \t]*\/\/ \S*node_modules\/((?:@[^/\s]+\/)?[^/\s]+)\//gm;
const LICENSE_TITLES = [
  { title: 'BSD 3-Clause License', license: 'BSD-3-Clause' },
  { title: 'BSD 2-Clause License', license: 'BSD-2-Clause' },
  { title: 'MIT License', license: 'MIT' },
  { title: 'ISC License', license: 'ISC' },
];

const licenseOf = (text: string): string => {
  const known = LICENSE_TITLES.find(({ title }) =>
    text.startsWith(`${title}
`)
  );
  return known === undefined ? NO_NAME : known.license;
};

// The office packages inside ask-marcel-office-sync are bundles, and that repository has the texts for them.
const officeNotices = (library: Library, syncTexts: string): ReadonlyArray<Notice> => {
  const code = library.files.map((file) => readFileSync(file, 'utf8')).join('\n');
  const names = new Set(Array.from(code.matchAll(MODULE_LINE), ([, name = '']) => name));
  const inside = [...names].map((name) => {
    const file = path.join(syncTexts, `${name.replace('/', '-')}.txt`);
    if (!existsSync(file)) throw new Error(`${library.name} holds ${name}, and there is no ${file}`);
    const text = cleanText(readFileSync(file, 'utf8'));
    return { name: `${name}, in ${library.name}`, license: licenseOf(text), text };
  });
  return [{ name: `${library.name} ${library.version}`, license: library.license, text: publishedText(library.folder) }, ...inside];
};

// A holder that the texts of the library do not name stops the build: the code of others needs its text, and another
// spelling of a known holder needs an entry for this library, with a reason. A library with no text at all is left to noticesText.
const checkHolders = ({ name, version, files }: Library, notices: ReadonlyArray<Notice>, spellings: ReadonlyArray<Spelling>): void => {
  if (notices[0]?.text === '') return;
  const code = files.map((file) => readFileSync(file, 'utf8')).join('\n');
  const texts = notices.map(({ text }) => text).join('\n');
  const missing = missingHolders(code, texts).filter((holder) => spellings.every((one) => one.holder !== holder));
  if (missing.length > 0)
    throw new Error(
      `${name} ${version} holds code of ${missing.join(', ')}, and no text names them. Is it code of another library? Add its text to "inside" of notice-pins.json. Is it a holder of the texts in another spelling? Add the spelling to "spellings", with the reason`
    );
};

const checkReasons = (spellings: Spellings): void => {
  const silent = Object.entries(spellings).flatMap(([name, list]) => list.filter(({ reason }) => reason.trim() === '').map(({ holder }) => `${holder} of ${name}`));
  if (silent.length > 0) throw new Error(`"spellings" of notice-pins.json gives no reason for ${silent.join(', ')}`);
};

// Where the code of a part of Bun is: the repository, and the commit or the tag.
const codeOf = ({ url, code }: Pin): string => code ?? url.replace(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/.*$/, 'https://github.com/$1/tree/$2');

export type Found = { readonly libraries: ReadonlyArray<Notice>; readonly runtime: ReadonlyArray<Notice> };

export const findNotices = async (report: BuildReport, from: string, sources: Sources): Promise<Found> => {
  const { pins, bun, syncTexts, download } = sources;
  if (pins.bun !== bun) throw new Error(`notice-pins.json has the texts for Bun ${pins.bun}, and this is Bun ${bun}: look at its LICENSE.md, then change the pins`);
  checkReasons(pins.spellings ?? {});
  const packed = [...packedLibraries(report, from)].map(([folder, files]) => libraryAt(folder, files));
  const found = await Promise.all(
    packed.map(async (library) => {
      const notices = OFFICE_PACKAGE.test(library.name) ? officeNotices(library, syncTexts) : await libraryNotices(library, sources);
      checkHolders(library, notices, pins.spellings?.[library.name] ?? []);
      return notices;
    })
  );
  return {
    libraries: found.flat(),
    runtime: await Promise.all(pins.runtime.map(async (pin) => ({ ...(await pinned(pin, download, pin.name === 'Bun' ? `Bun ${bun}` : pin.name)), code: codeOf(pin) }))),
  };
};
