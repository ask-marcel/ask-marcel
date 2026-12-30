import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { askedOf, badOrders, commandsOf, faultsOfEach, inTime } from './mutate-lines.ts';
import { SCRATCH_REPO_MS, inScratchRepo } from './scratch-repo.ts';
import type { Place } from './stryker-changed-lines.mjs';
import { ASKED, FOUND, TIMEOUT_FACTOR, changedLinesReporter, inTurn } from './stryker-changed-lines.mjs';

// The owner wants one result for one commit (2026-12-30): the faults that are tried may not depend on the time or on chance.

const numbered = (file: string, count: number): ReadonlyArray<string> => Array.from({ length: count }, (_, at) => `${file}${at}`);

const ofLarge = (files: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> => inTurn(files, 30).filter((fault) => fault.startsWith('large'));

describe('the number of the faults', () => {
  it('is 30 for each file, fewer only when so many files changed that the time could end, and never under ten', () => {
    expect([1, 45, 50].map((files) => faultsOfEach(files))).toStrictEqual([30, 30, 30]);
    expect([51, 75, 150, 1000].map((files) => faultsOfEach(files))).toStrictEqual([29, 20, 10, 10]);
  });

  it('holds for each file by itself, and a file with fewer has all of its faults tried', () => {
    const [large, small] = [numbered('large', 1000), numbered('small', 7)];
    const order = inTurn([large, small], 30);

    expect(order.filter((fault) => fault.startsWith('large'))).toHaveLength(30);
    expect(order.filter((fault) => fault.startsWith('small')).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([...small]);
  });

  it('takes the same faults in the same order each time, whichever other files changed too', () => {
    const large = numbered('large', 1000);

    expect(ofLarge([large])).toStrictEqual(ofLarge([numbered('small', 7), large, numbered('other', 400)]));
  });
});

describe('the plan that Stryker runs', () => {
  it('has so many faults of each file and no more, and the file with the results names just these', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'changed-lines-'));
    try {
      const [asked, found] = [path.join(dir, 'asked.json'), path.join(dir, 'found.jsonl')];
      writeFileSync(asked, JSON.stringify({ files: [{ path: 'src/a.ts', spans: [[1, 100]], gaps: [] }], until: 0, most: 3 }));
      const location: Place = { start: { line: 4 }, end: { line: 4 } };
      const mutantPlans = numbered('', 50).map((id) => ({ mutant: { id, fileName: path.join(process.cwd(), 'src/a.ts'), mutatorName: 'BooleanLiteral', location } }));
      changedLinesReporter(asked, found).onMutationTestingPlanReady({ mutantPlans });

      const { faults } = JSON.parse(readFileSync(found, 'utf8')) as { readonly faults: ReadonlyArray<{ readonly id: string }> };
      expect(mutantPlans).toHaveLength(3);
      expect(faults.map(({ id }) => id)).toStrictEqual(mutantPlans.map(({ mutant }) => mutant.id));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the end of the time', () => {
  const faults = ['1', '2', '3'].map((id) => ({ id, path: 'a.ts', line: 1, what: 'x' }));
  const results = new Map([['1', 'Killed']]);

  it('is red with a clear word when a fault was not tried, also beside a file under the break', () => {
    const verdict = { red: ['a.ts is under 90'], lines: [], notMeasured: ['a.ts: 2 of 3 faults, on the lines 1'] };
    const late = 'the 25 minutes ended with 2 of 3 faults not tried: run the check again, and when it ends so again, divide the change into two';

    expect(inTime(verdict, { faults, results }, 25).red).toStrictEqual([late, 'a.ts is under 90']);
  });

  it('changes nothing when each fault was tried', () => {
    const verdict = { red: [], lines: ['a.ts  100.00% (3 of 3 caught)'], notMeasured: [] };

    expect(inTime(verdict, { faults, results }, 25)).toBe(verdict);
  });
});

describe('the commands of the tests', () => {
  const order = new Map([['src/domain/a.ts', ['src/use-cases/b.test.ts', 'src/domain/a.test.ts']]]);

  it('are the one of stryker.conf.json without its chance, sign-in guard included, and for a file the same with its own order', async () => {
    const { commandRunner } = (await Bun.file(path.join(import.meta.dir, '..', 'stryker.conf.json')).json()) as { readonly commandRunner: { readonly command: string } };
    const { whole, ordered } = commandsOf(commandRunner.command, order);
    const start = 'bun test --preload ./src/test-helpers/no-token-preload.ts --bail --timeout 600000';

    expect(whole).toContain(`${start} src/domain src/use-cases 2>&1`);
    expect(whole).not.toContain('random');
    expect(ordered).toStrictEqual({ 'src/domain/a.ts': whole.replace('src/domain src/use-cases', './src/use-cases/b.test.ts ./src/domain/a.test.ts') });
  });

  it('are the usual one alone when it does not name the core as stryker.conf.json does', () => {
    expect(commandsOf('bun test', order)).toStrictEqual({ whole: 'bun test', ordered: {} });
  });

  it('run the files of the tests in the order they are given', () => {
    inScratchRepo((repo) => {
      const names = ['m', 'c', 'z', 'a', 'x', 'b', 'y', 'k', 'd', 'w'];
      const files = names.map((name) => `./src/${name === 'z' ? 'use-cases' : 'domain'}/${name}.test.ts`);
      for (const file of files) repo.write(file, `import { it } from 'bun:test';\nit('runs', () => { console.log('at ${file}'); });\n`);

      expect(
        repo
          .run(['bun', 'test', ...files])
          .out.split('\n')
          .filter((line) => line.startsWith('at '))
      ).toStrictEqual(files.map((file) => `at ${file}`));
    });
  });
});

describe('what Stryker is given', () => {
  const files = [{ path: 'src/domain/a.ts', spans: [[1, 9]], gaps: [] }] as const;
  const commands = { whole: 'true', ordered: {} };

  it('names the number of the faults, so that not the time decides it', () => {
    expect(askedOf(files, 5, commands)).toStrictEqual({ files, until: 5, most: 30, commands });
    expect(
      askedOf(
        Array.from({ length: 100 }, () => files[0]),
        5,
        undefined
      )
    ).toMatchObject({ most: 15 });
  });

  it('is the command that runs one fault, with more time for each than Stryker gives by itself', () => {
    inScratchRepo((repo) => {
      repo.write('stryker.conf.json', JSON.stringify({ commandRunner: { command: 'the usual one' }, timeoutFactor: 1 }));
      repo.write(ASKED, JSON.stringify(askedOf(files, 5, commands)));
      const conf = path.join(import.meta.dir, 'stryker-changed-lines.conf.mjs');
      const { out } = repo.run(['bun', '-e', `console.log(JSON.stringify((await import(${JSON.stringify(conf)})).default))`]);
      const given = JSON.parse(out) as { readonly commandRunner: { readonly command: string } };

      expect(given).toMatchObject({ timeoutFactor: TIMEOUT_FACTOR, mutate: ['src/domain/a.ts'] });
      expect(given.commandRunner.command).toMatch(/^"bun" ".*\/scripts\/run-fault\.ts" "/);
      expect(given.commandRunner.command.endsWith(`/${ASKED}" "${path.join(repo.dir, FOUND)}"`)).toBe(true);
    });
  });
});

describe('the check itself', () => {
  it(
    'tries 30 faults of a file that has more, by the real Stryker',
    () => {
      inScratchRepo((repo) => {
        const conf = {
          packageManager: 'npm',
          testRunner: 'command',
          commandRunner: { command: 'test -z "$__STRYKER_ACTIVE_MUTANT__"' },
          thresholds: { break: 90 },
          concurrency: 2,
        };
        repo.write('stryker.conf.json', JSON.stringify(conf));
        repo.write(
          'src/domain/a.ts',
          `${numbered('export const a', 40)
            .map((name) => `${name} = true;`)
            .join('\n')}\n`
        );
        repo.write('words', 'src/domain/a.ts:1-40\n');
        symlinkSync(path.join(import.meta.dir, '..', 'node_modules'), path.join(repo.dir, 'node_modules'));
        const { code, out } = repo.run(['bash', '-c', `bun run "${path.join(import.meta.dir, 'mutate-lines.ts')}" < words`], { GITHUB_STEP_SUMMARY: '', GITHUB_ACTIONS: '' });

        expect(out).toContain('with 40 mutant(s)');
        expect(out).toContain('src/domain/a.ts  100.00% (30 of 30 caught)');
        expect(code).toBe(0);
      });
    },
    SCRATCH_REPO_MS
  );
});

describe('an order of the tests that fails with no fault in the code', () => {
  it('is named by its file, and one that fails only by chance is not', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'orders-'));
    try {
      const once = `[ -e ${dir}/ran ] || { touch ${dir}/ran; exit 1; }`;
      const ordered = { 'src/domain/z.ts': 'exit 1', 'src/domain/a.ts': 'no-such-program', 'src/domain/good.ts': 'true', 'src/domain/chance.ts': once };

      expect(await badOrders({ whole: 'true', ordered })).toStrictEqual(['src/domain/a.ts', 'src/domain/z.ts']);
      expect(await badOrders({ whole: 'exit 1', ordered: {} })).toStrictEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('makes the check red before it tries a fault', () => {
    inScratchRepo((repo) => {
      const command = 'bash all.sh src/domain src/use-cases';
      repo.write('stryker.conf.json', JSON.stringify({ commandRunner: { command }, thresholds: { break: 90 } }));
      // Passes for the whole core, and fails for files that are named one by one.
      repo.write('all.sh', '[ "$1" = src/domain ]\n');
      repo.write('src/domain/a.ts', 'export const a = 1;\n');
      repo.write('src/domain/a.test.ts', "import { a } from './a.ts';\n");
      repo.write('words', 'src/domain/a.ts:1-1\n');
      const { code, out } = repo.run(['bash', '-c', `bun run "${path.join(import.meta.dir, 'mutate-lines.ts')}" < words`], { GITHUB_STEP_SUMMARY: '', GITHUB_ACTIONS: '' });

      expect(code).toBe(1);
      expect(out).toContain('red: the tests fail with no fault in the code, in the order for src/domain/a.ts');
      expect(out).not.toContain('Instrumented');
    });
  });
});
