import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkOfficePair, officeCopiesOf } from './office-pair.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-pair-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const DOCS = ['CHANGELOG.md', 'COMMANDS.md', 'README.md', 'USAGE.md'];

const writePackage = (folder: string, version: string, docs: Readonly<Record<string, string>>): void => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ version }));
  for (const [name, text] of Object.entries(docs)) writeFileSync(path.join(folder, name), text);
};

const sameDocs = Object.fromEntries(DOCS.map((name) => [name, `text of ${name}`]));

// An ask-marcel-office-sync clone with its installed read and write packages, and an office clone. `write` gives what differs in the
// write package of ask-marcel-office-sync.
const clones = (name: string, write: { readonly version?: string; readonly docs?: Readonly<Record<string, string>> } = {}): { readonly sync: string; readonly office: string } => {
  const [sync, office] = [path.join(root, name, 'ask-marcel-office-sync'), path.join(root, name, 'office')];
  for (const tool of ['read', 'write']) writePackage(path.join(office, tool), '3.0.0', sameDocs);
  const installed = path.join(sync, 'node_modules', '@ask-marcel');
  writePackage(path.join(installed, 'office-read'), '3.0.0', sameDocs);
  writePackage(path.join(installed, 'office-write'), write.version ?? '3.0.0', write.docs ?? sameDocs);
  return { sync, office };
};

describe('the read and write packages inside ask-marcel-office-sync, against the office tools of the package', () => {
  it('are the same when the version and each document of the package are the same', () => {
    const { sync, office } = clones('same');

    expect(officeCopiesOf(sync, office)).toEqual([
      { name: '@ask-marcel/office-read', version: '3.0.0', differs: [] },
      { name: '@ask-marcel/office-write', version: '3.0.0', differs: [] },
    ]);
    expect(checkOfficePair(officeCopiesOf(sync, office), true)).toBeUndefined();
  });

  it('name a different version, and each document that differs or is not there', () => {
    const docs = Object.fromEntries(Object.entries(sameDocs).filter(([name]) => name !== 'USAGE.md'));
    const { sync, office } = clones('other', { version: '1.0.0', docs: { ...docs, 'COMMANDS.md': 'an older list' } });

    expect(officeCopiesOf(sync, office)[1]).toEqual({ name: '@ask-marcel/office-write', version: '1.0.0', differs: ['version', 'COMMANDS.md', 'USAGE.md'] });
  });

  it.each(DOCS)('name %s when it is the only document that differs', (name) => {
    const { sync, office } = clones(`only-${name}`, { docs: { ...sameDocs, [name]: 'another text' } });

    expect(officeCopiesOf(sync, office).map((copy) => copy.differs)).toEqual([[], [name]]);
  });

  it('are named as not installed, with a stop in a release and a warning in another build', () => {
    const { sync, office } = clones('absent');
    rmSync(path.join(sync, 'node_modules'), { recursive: true });
    const copies = officeCopiesOf(sync, office);
    const message =
      'the office pin: @ask-marcel/office-read (not installed); @ask-marcel/office-write (not installed). Install the locked packages of ask-marcel-office-sync first (bun install --frozen-lockfile).';

    expect(copies.map((copy) => [copy.version, copy.differs])).toEqual([
      ['not installed', ['not installed']],
      ['not installed', ['not installed']],
    ]);
    expect(() => checkOfficePair(copies, true)).toThrow(message);
    expect(checkOfficePair(copies, false)).toContain(message);
  });

  it('stop the build script itself in a release run, before it builds', () => {
    const { sync, office } = clones('script', { version: '1.0.0' });
    // No git hook of this repository, and no git folder of a hook that runs this test.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_') && name !== 'ASK_MARCEL_SIGN_THUMBPRINT'));
    for (const folder of [sync, office]) Bun.spawnSync(['git', 'init', '-q', folder], { env });
    const build = Bun.spawnSync(['bun', 'run', 'scripts/build-package.ts', '--dirty', '--for-signing', '--release-run', 'https://example.com/run/1'], {
      cwd: path.join(import.meta.dir, '..', '..'),
      env: { ...env, OFFICE_SYNC_REPO: sync, OFFICE_CLI_REPO: office },
    });

    expect(build.exitCode).not.toBe(0);
    expect(build.stderr.toString()).toContain('error: ask-marcel-office-sync holds other office packages than the office pin: @ask-marcel/office-write 1.0.0 (version)');
  });

  it('stop a release when they differ, and give a warning in another build', () => {
    const { sync, office } = clones('stop', { version: '1.0.0' });
    const message =
      'ask-marcel-office-sync holds other office packages than the office pin: @ask-marcel/office-write 1.0.0 (version). Raise the pins together: ask-marcel-office-sync takes the packages of the office tag first.';

    expect(() => checkOfficePair(officeCopiesOf(sync, office), true)).toThrow(message);
    expect(checkOfficePair(officeCopiesOf(sync, office), false)).toBe(message);
  });
});
