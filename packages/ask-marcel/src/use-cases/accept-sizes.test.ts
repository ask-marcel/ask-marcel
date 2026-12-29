import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createAcceptSizes } from './accept-sizes.ts';
import { createCheckWorkspace } from './check-workspace.ts';

const KB = 1024;
const HOME = '/work/.marcel';
const PLACES = { home: HOME, memoryFolder: `${HOME}/memory`, pluginsFolder: `${HOME}/plugins` };
const [FEEDBACK, PEOPLE, SAVED] = [`${HOME}/memory/feedback.md`, `${HOME}/memory/people.md`, `${HOME}/accepted-sizes.json`];
const clock = createClockFake('2026-12-29T08:00:00.000Z', 0);
type Texts = Readonly<Record<string, string>>;

const worldOf = (texts: Texts, plugins: ReadonlyArray<string> = []): FilesFake => createFilesFake({ texts, folders: { [PLACES.pluginsFolder]: plugins } });
const listed = async (texts: Texts, plugins: ReadonlyArray<string> = []): Promise<unknown> => {
  const check = createCheckWorkspace({
    files: worldOf(texts, plugins),
    clock,
    ...PLACES,
    tools: createToolsFake([]),
    logger: createLoggerFake(),
    processes: createProcessesFake(),
    storeFolder: `${HOME}/store`,
    marker: `${HOME}/store-sync.json`,
    oldHome: '/work/.auto-chef',
  });
  const readiness = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  return readiness.ok && readiness.value.overLimit.map(({ file, unit }) => `${file} ${unit}`);
};
// What the yes writes, or the reason of the refusal.
const accept = async (texts: Texts, names: ReadonlyArray<string>, plugins: ReadonlyArray<string> = []): Promise<string> => {
  const files = worldOf(texts, plugins);
  const done = await createAcceptSizes({ files, clock, ...PLACES })(names);
  return done.ok ? (files.written[SAVED] ?? '') : done.error.message;
};
const bytes = (size: number): string => 'x'.repeat(size);

const rowsOf = (count: number, cell: string): string => ['| A |', '|---|', ...Array.from({ length: count }, () => `| ${cell} |`)].join('\n');

describe('the yes of the owner to the size of a file', () => {
  it('holds until the file is a quarter larger than at the yes', async () => {
    const saved = await accept({ [FEEDBACK]: bytes(16 * KB) }, ['feedback.md']);
    const after = async (size: number): Promise<unknown> => listed({ [FEEDBACK]: bytes(size), [SAVED]: saved });

    expect(JSON.parse(saved)).toEqual({ version: 1, files: [{ file: 'feedback.md', unit: 'bytes', size: 16 * KB, at: '2026-12-29T08:00:00.000Z' }] });
    expect([await after(16 * KB), await after(20 * KB), await after(20 * KB + 1)]).toEqual([[], [], ['feedback.md bytes']]);
  });

  it('is only for the file that he named, and covers its rows and its bytes', async () => {
    const people = ['| A |', '|---|', ...Array.from({ length: 200 }, () => `| ${bytes(150)} |`)].join('\n');
    const texts = { [FEEDBACK]: bytes(13 * KB), [PEOPLE]: people };

    expect(await listed(texts)).toEqual(['feedback.md bytes', 'people.md rows', 'people.md bytes']);
    expect(await listed({ ...texts, [SAVED]: await accept(texts, ['people.md']) })).toEqual(['feedback.md bytes']);
  });

  it('keeps the yes to another file, and a second yes to the same file takes its new size', async () => {
    const texts = { [FEEDBACK]: bytes(13 * KB), [PEOPLE]: bytes(25 * KB) };
    const first = await accept(texts, ['feedback.md', 'people.md']);
    const second = await accept({ ...texts, [FEEDBACK]: bytes(20 * KB), [SAVED]: first }, ['feedback.md']);

    const { files } = JSON.parse(second) as { readonly files: ReadonlyArray<{ readonly file: string; readonly size: number }> };

    expect(files.map(({ file, size }) => [file, size])).toEqual([
      ['feedback.md', 20 * KB],
      ['people.md', 25 * KB],
    ]);
  });

  it('never counts for one file over 48 KB: an agent can miss its end', async () => {
    const saved = await accept({ [FEEDBACK]: bytes(48 * KB) }, ['feedback.md']);

    expect(await listed({ [FEEDBACK]: bytes(48 * KB), [SAVED]: saved })).toEqual([]);
    expect(await listed({ [FEEDBACK]: bytes(48 * KB + 1), [SAVED]: saved })).toEqual(['feedback.md bytes']);
    expect(await accept({ [FEEDBACK]: bytes(48 * KB + 1) }, ['feedback.md'])).toBe('larger than 48 KB: feedback.md. An agent can miss the end of such a file, so make it smaller');
  });

  it('never counts over 48 KB for a file whose limit is in lines, or for a plugin', async () => {
    const [rules, plugin] = [`${HOME}/memory/folder-rules.md`, `${PLACES.pluginsFolder}/tickets.md`];
    const lines = (length: number): string => Array.from({ length: 60 }, () => bytes(length)).join('\n');
    const saved = await accept({ [rules]: lines(100), [plugin]: bytes(48 * KB) }, ['folder-rules.md', 'plugins/tickets.md'], ['tickets.md']);
    const after = async (rulesText: string, pluginText: string): Promise<unknown> => listed({ [rules]: rulesText, [plugin]: pluginText, [SAVED]: saved }, ['tickets.md']);

    expect(await after(lines(100), bytes(48 * KB))).toEqual([]);
    expect(await after(lines(900), bytes(48 * KB + 1))).toEqual(['folder-rules.md lines', 'plugins/tickets.md bytes']);
    expect(await accept({ [rules]: lines(900) }, ['folder-rules.md'])).toStartWith('larger than 48 KB: folder-rules.md.');
    expect(await accept({ [rules]: lines(900), [FEEDBACK]: bytes(49 * KB) }, ['folder-rules.md', 'feedback.md'])).toStartWith('larger than 48 KB: folder-rules.md, feedback.md.');
  });

  it('for the bytes says nothing on the rows', async () => {
    const long = rowsOf(100, bytes(300));
    const short = rowsOf(151, 'x');
    const saved = await accept({ [PEOPLE]: long }, ['people.md']);

    expect(await listed({ [PEOPLE]: long, [SAVED]: saved })).toEqual([]);
    expect(await listed({ [PEOPLE]: short, [SAVED]: saved })).toEqual(['people.md rows']);
  });

  it('counts for the total of the plugins, which is many files', async () => {
    const names = Array.from({ length: 12 }, (_, at) => `p${at}.md`);
    const texts = Object.fromEntries(names.map((name) => [`${PLACES.pluginsFolder}/${name}`, bytes(5 * KB)]));

    expect(await listed(texts, names)).toEqual(['plugins bytes']);
    expect(await listed({ ...texts, [SAVED]: await accept(texts, ['plugins'], names) }, names)).toEqual([]);
  });

  it('refuses a name that is not over a limit, and names the ones that are', async () => {
    expect(await accept({ [FEEDBACK]: bytes(13 * KB) }, ['profile.md', 'feedback.md'])).toBe('not over a limit: profile.md. Over a limit: feedback.md');
    expect(await accept({ [FEEDBACK]: bytes(13 * KB), [PEOPLE]: bytes(25 * KB) }, ['a.md', 'b.md'])).toBe('not over a limit: a.md, b.md. Over a limit: feedback.md, people.md');
    expect(await createAcceptSizes({ files: worldOf({}), clock, ...PLACES })(['a.md'])).toMatchObject({ ok: false, error: { step: 'acceptSizes', cause: 'not-possible' } });
    expect(await accept({}, ['profile.md'])).toBe('not over a limit: profile.md. Over a limit: no file');
  });

  it('is lost with a damaged list, and one damaged line loses only itself', async () => {
    const good = { file: 'feedback.md', unit: 'bytes', size: 13 * KB, at: 'x' };
    const withFiles = async (files: unknown): Promise<unknown> => listed({ [FEEDBACK]: bytes(13 * KB), [SAVED]: JSON.stringify({ files }) });

    expect(await listed({ [FEEDBACK]: bytes(13 * KB), [SAVED]: '{"files":[' })).toEqual(['feedback.md bytes']);
    for (const bad of [null, { ...good, file: 1 }, { ...good, unit: 1 }, { ...good, size: String(13 * KB) }, { ...good, at: undefined }])
      expect(await withFiles([bad])).toEqual(['feedback.md bytes']);
    expect(await withFiles([null, good])).toEqual([]);
  });

  it('leaves each damaged line out of the list that it writes', async () => {
    const good = { file: 'people.md', unit: 'bytes', size: 25 * KB, at: 'x' };
    const files = [{ ...good, file: 1 }, { ...good, unit: 1 }, { ...good, size: '1' }, { ...good, at: 1 }, good];
    const saved = await accept({ [FEEDBACK]: bytes(13 * KB), [SAVED]: JSON.stringify({ files }) }, ['feedback.md']);

    expect(JSON.parse(saved)).toMatchObject({ files: [{ file: 'feedback.md' }, good] });
  });

  it('says so when it cannot be written', async () => {
    const files = createFilesFake({ texts: { [FEEDBACK]: bytes(13 * KB) }, failWriteAt: [SAVED] });

    expect(await createAcceptSizes({ files, clock, ...PLACES })(['feedback.md'])).toMatchObject({ ok: false, error: { step: 'acceptSizes', cause: 'write-failed' } });
  });
});
