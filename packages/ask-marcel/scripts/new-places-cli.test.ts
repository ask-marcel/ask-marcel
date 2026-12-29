import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: `new-places` reads what the sync tool found, and keeps the answer of the owner.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-new-places-cli-'));
const STORE = path.join(root, '.marcel', 'store');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const newPlaces = async (...flags: ReadonlyArray<string>): Promise<{ readonly code: number; readonly out: string }> => {
  const child = Bun.spawn([process.execPath, MAIN, 'new-places', '--workspace', root, ...flags], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, out };
};

describe('the command new-places', () => {
  it(
    'gives a new team, keeps a no, and refuses an id that nobody asked about',
    async () => {
      mkdirSync(path.join(STORE, 'Teams', 'Sales'), { recursive: true });
      writeFileSync(path.join(STORE, 'Teams', 'Sales', '.sync-state.json'), JSON.stringify({ source: { kind: 'team', id: 't0', name: 'Sales' } }));
      const found = { version: 1, firstLook: { at: '2026-12-01T08:00:00.000Z', notCopied: 3 }, new: [{ kind: 'team', id: 't1', name: 'Budget', copy: ['--team', 't1'] }] };
      writeFileSync(path.join(STORE, '.new-sources.json'), JSON.stringify(found));

      const first = await newPlaces();
      expect(JSON.parse(first.out)).toEqual({ firstLook: 3, ask: [{ id: 't1', kind: 'team', name: 'Budget', with: [] }], sitesToTell: 0, sites: [], parts: [] });
      const wrong = await newPlaces('--no', 't9');
      expect(wrong.code).toBe(1);
      expect(wrong.out).toStartWith('failed at newPlaces: no new place');
      const no = await newPlaces('--no', 't1');
      expect(JSON.parse(no.out)).toEqual({ copying: [], never: ['Budget'] });
      const later = await newPlaces();
      expect(JSON.parse(later.out)).toMatchObject({ ask: [] });
      const kept = readFileSync(path.join(root, '.marcel', 'new-places.json'), 'utf8');
      expect(JSON.parse(kept)).toMatchObject({ version: 1, answers: { 'team:t1': 'no' } });
    },
    TEST_LIMIT
  );
});
