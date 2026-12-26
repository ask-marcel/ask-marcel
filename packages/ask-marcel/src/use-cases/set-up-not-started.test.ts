import { describe, expect, it } from 'bun:test';
import { err } from '../domain/result.ts';
import { ASKED, chosenText, deps, diskOf, first } from '../test-helpers/first-copy-world.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createStoreSetup } from './store-setup.ts';

describe('a set-up in the background that cannot start', () => {
  it('leaves the reason that an earlier run gave for a source: nobody asked for it again', async () => {
    const why = { '--team Nroth': 'no team is named Nroth' };
    const files = diskOf({
      folders: ['Mailbox'],
      chosen: chosenText({}),
      sync: first,
      texts: { [ASKED]: `${JSON.stringify({ waiting: [['--team', 'Nroth']], settled: first.startedAt, why })}\n` },
    });
    const processes = createProcessesFake({}, { startWith: err({ kind: 'not-started', message: 'no such program' }) });
    const started = await createStoreSetup({ ...deps(files, processes), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] }).background({ sinceDays: 3 }, [
      '--team',
      'Nroth',
    ]);

    expect(started.ok).toBe(false);
    expect(JSON.parse(files.written[ASKED] ?? '')).toMatchObject({ waiting: [['--team', 'Nroth']], why });
  });
});
