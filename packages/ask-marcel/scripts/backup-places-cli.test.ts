import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on a real disk with invented data: a "no" to a new place is still a "no" on a new computer.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-places-cli-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const DAY = '2026-12-02T08:00:00.000Z';
const groupOf = (id: string, name: string): object => ({ kind: 'group', id, name, firstSeen: DAY, copy: ['--group-id', id] });
const workFolder = (name: string): string => {
  const work = path.join(root, name, 'work');
  const texts = {
    '.marcel/store/.new-sources.json': { version: 1, firstLook: { at: DAY, notCopied: 0 }, new: [groupOf('g1', 'Travel'), groupOf('g2', 'Garden')] },
    '.marcel/store/Teams/.sync-state.json': { source: { kind: 'team', name: 'Sales' } },
  };
  for (const [file, value] of Object.entries(texts)) {
    mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    writeFileSync(path.join(work, file), JSON.stringify(value));
  }
  return work;
};
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH' && !name.startsWith('OneDrive'));
const start = async (work: string, ...args: ReadonlyArray<string>): Promise<Readonly<Record<string, unknown>>> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: path.dirname(work), USERPROFILE: path.dirname(work), ASKMARCEL_TOKEN_COMMAND: '/bin/false' };
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', work], { env, stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' });
  const out = await new Response(child.stdout).text();
  return JSON.parse(out) as Readonly<Record<string, unknown>>;
};

it('a place with a "no" is not asked again after a backup is put back, on a new computer or here', async () => {
  const [old, fresh] = [workFolder('old'), workFolder('fresh')];

  expect(await start(old, 'new-places')).toMatchObject({ ask: [{ id: 'g1' }, { id: 'g2' }] });
  await start(old, 'new-places', '--no', 'g1');
  const { file } = await start(old, 'backup');
  expect(await start(fresh, 'backup', 'restore', String(file), '--apply')).toMatchObject({ applied: true });
  expect(await start(fresh, 'new-places')).toMatchObject({ ask: [{ id: 'g2' }] });

  // A "no" after the backup stays too.
  await start(old, 'new-places', '--no', 'g2');
  expect(await start(old, 'backup', 'restore', String(file), '--apply')).toMatchObject({ applied: true });
  expect(await start(old, 'new-places')).toMatchObject({ ask: [] });
}, 60_000);
