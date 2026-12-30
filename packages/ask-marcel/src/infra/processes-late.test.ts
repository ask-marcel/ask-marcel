import { expect, it } from 'bun:test';
import { createBunProcesses } from './processes-bun.ts';

it('a program that is stopped at its limit leaves the end of what it printed', async () => {
  const code = "process.stderr.write('x'.repeat(5000) + 'the end'); console.log('a line'); await Bun.sleep(120000);";

  const stopped = await createBunProcesses().run([process.execPath, '-e', code], { cwd: process.cwd(), timeoutMs: 2000 });

  expect(stopped).toMatchObject({ ok: false, error: { kind: 'timed-out', message: 'stopped after 2 seconds' } });
  const output = stopped.ok ? '' : (stopped.error.output ?? '');
  expect(output).toEndWith('the end');
  expect(output).toHaveLength(4000);
}, 60_000);
