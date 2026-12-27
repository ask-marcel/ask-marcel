import { expect, it } from 'bun:test';
import { ASKED, askOf, chosenText, collectOn, deps, diskOf, first, markOf, UPDATE } from '../test-helpers/first-copy-world.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createCollect } from './collect.ts';

// A source with a wrong name is asked for one last time, and only the summary of that collect names it. Nobody reads the summary of
// a background update.
it('a background update leaves the last try for a source of the first copy to the next plan, which can tell the owner', async () => {
  const files = diskOf({ folders: ['Mailbox'], chosen: chosenText({}), sync: first, texts: { [ASKED]: markOf(['--team', 'Nroth']) } });
  const processes = createProcessesFake();

  const collected = await createCollect({ ...deps(files, processes), isBackground: true })([]);

  expect(processes.started.map(({ command }) => command.join(' '))).toEqual([UPDATE]);
  expect(collected).toMatchObject({ ok: true, value: { ok: true, sources: [{ status: 'done' }] } });
  expect(await collectOn(files)).toEqual([UPDATE, askOf('--team Nroth')]);
});
