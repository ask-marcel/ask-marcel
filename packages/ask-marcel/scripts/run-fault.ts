// The test command of Stryker in scripts/mutate-lines.ts. Stryker starts it one time without a fault and then for each
// fault, in its copy of the code. It runs every test of the core, for a fault in the order of its file
// (scripts/test-order.ts). A failure counts when it comes two times: a test that fails by chance must not make a
// fault look caught. Stryker reads each exit code but 0 as a caught fault, so an error of this script ends with 0 when a
// fault is in: then the fault is one that no test catches, and people see it.
//
//   bun run-fault.ts <what mutate-lines.ts asks> <what the reporter wrote>

import type { Fault } from './mutate-lines.ts';
import type { Asked } from './stryker-changed-lines.mjs';

// Bun ends with 1 when a test failed. Any other end, as a stop from outside or a program that is not there, says nothing of a test.
const fails = (command: string): boolean => {
  const { exitCode } = Bun.spawnSync(['bash', '-c', command], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (exitCode !== 0 && exitCode !== 1) throw new Error(`the tests ended with exit ${exitCode}`);
  return exitCode === 1;
};

const main = async (fault: string | undefined, asked: string, found: string): Promise<number> => {
  const { commands } = (await Bun.file(asked).json()) as Asked;
  if (commands === undefined) throw new Error('no command of the tests');
  const command = (fault === undefined ? undefined : commands.ordered[await fileOf(fault, found)]) ?? commands.whole;
  return [1, 2].every(() => fails(command)) ? 1 : 0;
};

const fileOf = async (fault: string, found: string): Promise<string> => {
  try {
    const text = await Bun.file(found).text();
    const [first = ''] = text.split('\n', 1);
    const { faults } = JSON.parse(first) as { readonly faults: ReadonlyArray<Fault> };
    return faults.find(({ id }) => id === fault)?.path ?? '';
  } catch {
    // The usual order does without it.
    return '';
  }
};

const run = async (): Promise<void> => {
  const fault = process.env['__STRYKER_ACTIVE_MUTANT__'];
  try {
    process.exitCode = await main(fault, process.argv[2] ?? '', process.argv[3] ?? '');
  } catch (error) {
    console.error(`run-fault: ${String(error)}`);
    process.exitCode = fault === undefined ? 1 : 0;
  }
};

if (import.meta.main) await run();
