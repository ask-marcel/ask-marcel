import { describe, expect, it } from 'bun:test';
import path from 'node:path';
import type { Commands } from './stryker-changed-lines.mjs';
import { SCRATCH_REPO_MS, inScratchRepo } from './scratch-repo.ts';

// Each stand-in for a test run writes its name and ends as it is told.
const says = (name: string, exit: number): string => `echo ${name}; exit ${exit}`;

// Fails the first time and passes the next.
const once = (name: string): string => `echo ${name}; [ -e ${name} ] || { touch ${name}; exit 1; }`;

const FOUND = `${JSON.stringify({ at: 5, faults: [{ id: '7', path: 'src/domain/a.ts', line: 1, what: 'x' }] })}\n`;

// The exit code of the script, and the test runs that it started.
const ran = (commands: Commands | undefined, fault: string | undefined, found = FOUND): readonly [number, string] => {
  const seen: Array<readonly [number, string]> = [];
  inScratchRepo((repo) => {
    repo.write('asked.json', JSON.stringify({ files: [], until: 0, commands }));
    repo.write('found.jsonl', found);
    const script = path.join(import.meta.dir, 'run-fault.ts');
    const { code, out } = repo.run(['bun', script, 'asked.json', 'found.jsonl'], fault === undefined ? {} : { __STRYKER_ACTIVE_MUTANT__: fault });
    seen.push([code, out]);
  });
  return seen[0] ?? [-1, ''];
};

const withOrdered = (command: string): Commands => ({ whole: says('whole', 0), ordered: { 'src/domain/a.ts': command, 'src/domain/b.ts': says('other', 1) } });

describe('the tests of one fault', () => {
  it(
    'run in the order of its file, and catch it only when they fail two times, so not by a test that fails by chance',
    () => {
      const [red, green, chance] = [says('ordered', 1), says('ordered', 0), once('ordered')].map((command) => withOrdered(command));

      expect(red && ran(red, '7')).toEqual([1, 'ordered\nordered\n']);
      expect(green && ran(green, '7')).toEqual([0, 'ordered\n']);
      expect(chance && ran(chance, '7')).toEqual([0, 'ordered\nordered\n']);
    },
    SCRATCH_REPO_MS
  );

  it(
    'catch nothing when they could not run or were stopped, because Stryker reads each exit code but 0 as a caught fault',
    () => {
      const [stopped, notThere, tooLong] = [says('ordered', 137), 'no-such-program', `echo ${'x'.repeat(300_000)}`].map((command) => withOrdered(command));

      expect(stopped && ran(stopped, '7')).toEqual([0, 'ordered\n']);
      expect(notThere && ran(notThere, '7')).toEqual([0, '']);
      // No command can be this long, so it does not start at all.
      expect(tooLong && ran(tooLong, '7')).toEqual([0, '']);
      expect(ran(undefined, '7')).toEqual([0, '']);
    },
    SCRATCH_REPO_MS
  );

  it(
    'fail without a fault when they fail or cannot run, so Stryker does not begin',
    () => {
      expect(ran({ whole: says('whole', 1), ordered: {} }, undefined)).toEqual([1, 'whole\nwhole\n']);
      expect(ran({ whole: says('whole', 137), ordered: {} }, undefined)).toEqual([1, 'whole\n']);
      expect(ran(undefined, undefined)).toEqual([1, '']);
    },
    SCRATCH_REPO_MS
  );

  it(
    'run in the usual order without a fault, and when the file of the fault cannot be known: an error here would count as a caught fault',
    () => {
      const commands = withOrdered(says('ordered', 1));

      expect(ran(commands, undefined)).toEqual([0, 'whole\n']);
      expect(ran({ ...commands, ordered: {} }, '7')).toEqual([0, 'whole\n']);
      expect(ran(commands, '8')).toEqual([0, 'whole\n']);
      expect(ran(commands, '7', '{"at":5,"fau')).toEqual([0, 'whole\n']);
      expect(ran(commands, '7', '')).toEqual([0, 'whole\n']);
    },
    SCRATCH_REPO_MS
  );
});
