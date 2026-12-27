import { describe, expect, it } from 'bun:test';
import { data, lineOf, NO_SIGN_IN, OWNER_LINE, runWith, user } from '../test-helpers/directory-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { INDEX, KIM, mail, NOW, OWNER, runsOf } from '../test-helpers/mail-lines.ts';
import { cellsAt, listWith, ROBIN } from '../test-helpers/people-ops-world.ts';
import { STATE, textIn } from '../test-helpers/table-world.ts';

// What a run leaves for the next one, and for the log.
const LINES = mail({ day: '2026-12-02', from: OWNER, to: [KIM] });

describe('the log of a count', () => {
  it('says that the look-ups were stopped, and not why', async () => {
    const files = createFilesFake({ texts: { [INDEX]: LINES } });
    const { processes, result } = await runWith(files, { [OWNER_LINE]: NO_SIGN_IN });
    expect(result).toMatchObject({ value: { stopped: 'The token helper gave no token' } });
    const logger = createLoggerFake();
    await runsOf(files, NOW, logger, processes);

    expect(logger.calls).toMatchObject([{ meta: { stopped: true, sameName: 0 } }]);
  });

  it('says that they were not stopped, and how many names are on two lines', async () => {
    const files = createFilesFake({ texts: { [INDEX]: [LINES, mail({ day: '2026-12-02', from: OWNER, to: [[KIM[0], 'kim@home.example']] })].join('\n') } });
    const { processes, result } = await runWith(files, { [lineOf(KIM[1])]: data(user('k', KIM[0], { mail: KIM[1] })) });
    expect(result).toMatchObject({ value: { stopped: null } });
    const logger = createLoggerFake();
    await runsOf(files, NOW, logger, processes);

    expect(logger.calls).toMatchObject([{ meta: { stopped: false, sameName: 1 } }]);
  });

  it('with no index of the mails, no line has the name of another', async () => {
    expect(await runsOf(createFilesFake({}))).toMatchObject({ value: { counted: false, sameName: [] } });
  });
});

it('a word that the owner says in the run is kept as a word of the owner', async () => {
  const { files, input } = await listWith();
  await input({ op: 'confirm', address: ROBIN, role: 'client' });

  expect(cellsAt(files, ROBIN)[3]).toBe('client');
  const { book } = JSON.parse(textIn(files, STATE)) as { readonly book: { readonly rows: ReadonlyArray<unknown> } };
  expect(book.rows).toMatchObject([{}, { cells: { Role: 'client' }, wrote: { Role: '' } }, {}]);
});
