import { describe, expect, it } from 'bun:test';
import { earliestLocal } from '../domain/zone-time.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';

// The owner adds the chats to the store. Their first copy brings weeks of notes: a baseline. But the messages after the start
// of the last closed collect (2026-12-01 07:00 UTC, 08:00 in Paris) are news.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [INDEX, COLLECT] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect.json`];
const SNAPSHOT = 'state/messages-2026-12-01T07-00-00Z.jsonl';
const AT = '2026-12-01T10:01:00.000Z';
const [TODAY, YESTERDAY, OLD] = ['Chats/Garden/2026-12-01.md', 'Chats/Garden/2026-11-30.md', 'Chats/Garden/2026-11-20.md'];

const noteOf = (...messages: ReadonlyArray<readonly [string, string]>): string =>
  messages.map(([id, time]) => `### ${time} · Sam Lee\n\nmessage_id \`${id}\`\n\nText\n`).join('\n');

type Case = {
  readonly firstDay?: string;
  readonly notes: Readonly<Record<string, string>>;
  readonly sources?: ReadonlyArray<string>;
  readonly zones?: Readonly<Record<string, string>>;
  readonly seed?: FilesFakeSeed;
};
const PARIS = { [`${STORE}/Chats/.sync-state.json`]: '{"zone":"Europe/Paris"}' };

// The lines on chats in the digest, and the count of the baseline.
const changesOf = async ({
  notes,
  sources = ['Mailbox'],
  zones = PARIS,
  seed = {},
  firstDay = '2026-11-01',
}: Case): Promise<{ readonly lines: ReadonlyArray<string>; readonly baseline: number }> => {
  const sync = {
    pid: 4242,
    startedAt: '2026-12-01T09:00:00.000Z',
    window: { since: '2026-11-01' },
    sources: ['--chats', 'all'],
    background: true,
    earlier: { firstDay, sources },
    end: { endedAt: '2026-12-01T09:30:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
  };
  const texts = {
    [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T07:10:00.000Z', snapshot: SNAPSHOT }),
    [`${HOME}/store-sync.json`]: JSON.stringify(sync),
    [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-01T10:00:00.000Z', endedAt: AT, sources: [], agentPlugins: [] }),
    ...zones,
    ...Object.fromEntries(Object.entries(notes).map(([path, text]) => [`${STORE}/${path}`, text])),
  };
  const files = createFilesFake({ ...seed, texts });
  const store = createStoreFake({ indexes: { [INDEX]: [], [`${HOME}/${SNAPSHOT}`]: [] }, files: Object.keys(notes).map((path) => ({ path, modifiedAt: AT })) });
  const places = { files, store, home: HOME, workspace: 'work', storeFolder: STORE, marker: `${HOME}/store-sync.json` };
  const result = await createChanges({ ...places, logger: createLoggerFake(), clock: createClockFake(AT, 0), plugins: [], accounted: [] })(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  const digest = files.written[result.value.digestFile] ?? '';
  expect(result.value.news).toBe(digest.split('\n').filter((line) => line.includes('changed file')).length);
  return { lines: digest.split('\n').filter((line) => line.includes('Chats/')), baseline: result.value.extensionBaseline };
};
const lineOf = (path: string, words: string): string => `- ${AT} changed file: ${path}. Messages: ${words}`;

describe('the first copy of the chats', () => {
  it('gives the messages after the last closed run as news, and the older ones as a baseline', async () => {
    const notes = { [TODAY]: noteOf(['m1', '07:59'], ['m2', '08:00'], ['m3', '09:00']), [YESTERDAY]: noteOf(['y1', '23:00']), [OLD]: noteOf(['o1', '09:00']) };

    expect(await changesOf({ notes })).toEqual({ lines: [lineOf(TODAY, 'from 08:00 on, first message_id `m2`')], baseline: 2 });
  });

  it('gives no news when no message came after that run', async () => {
    expect(await changesOf({ notes: { [TODAY]: noteOf(['m1', '07:59']) } })).toEqual({ lines: [], baseline: 1 });
  });

  it('takes the day of a message that the heading gives', async () => {
    const notes = { [TODAY]: noteOf(['m0', '2026-11-30 23:50'], ['m1', '07:59']), [YESTERDAY]: noteOf(['y1', '2026-12-01 08:10']) };

    expect(await changesOf({ notes })).toEqual({ lines: [], baseline: 2 });
  });

  it.each([
    ['of the store when the chats have none', { [`${STORE}/.sync-settings.json`]: '{"timezone":"UTC"}' }, 'from 07:00 on, first message_id `m1`'],
    ['of the chats before the one of the store', { ...PARIS, [`${STORE}/.sync-settings.json`]: '{"timezone":"UTC"}' }, 'from 08:00 on, first message_id `m2`'],
  ])('counts in the zone %s', async (_, zones, words) => {
    const notes = { [TODAY]: noteOf(['m0', '06:59'], ['m1', '07:00'], ['m2', '08:00']) };

    expect(await changesOf({ notes, zones })).toMatchObject({ lines: [lineOf(TODAY, words)] });
  });

  it.each([[{}], [{ [`${STORE}/Chats/.sync-state.json`]: '{"zone":"Nowhere/Town"}' }]])(
    'gives the messages from the day before on when the zone is not known: %p',
    async (zones) => {
      const notes = { [TODAY]: noteOf(['m1', '00:10']), [YESTERDAY]: noteOf(['y1', '00:10']), 'Chats/Garden/2026-11-29.md': noteOf(['x1', '23:50']) };

      expect(await changesOf({ notes, zones })).toEqual({
        lines: [lineOf(TODAY, 'from 00:10 on, first message_id `m1`'), lineOf(YESTERDAY, 'from 00:10 on, first message_id `y1`')],
        baseline: 1,
      });
    }
  );

  it('gives a note that cannot be read as news, whole', async () => {
    const notes = { [TODAY]: noteOf(['m1', '09:00']) };

    expect(await changesOf({ notes, seed: { failReadAt: [`${STORE}/${TODAY}`] } })).toEqual({ lines: [lineOf(TODAY, 'all, the store does not say which are new')], baseline: 0 });
  });

  it('gives the messages after that run also when the store had the chats, but not yet those days', async () => {
    const notes = { [TODAY]: noteOf(['m1', '07:59'], ['m2', '09:00']) };

    expect(await changesOf({ notes, sources: ['Chats'], firstDay: '2026-12-02' })).toEqual({ lines: [lineOf(TODAY, 'from 09:00 on, first message_id `m2`')], baseline: 0 });
  });

  it('leaves an old note in the baseline without a read of it', async () => {
    const old = 'Chats/Old garden/2026-11-20.md';

    expect(await changesOf({ notes: { [old]: noteOf(['o1', '09:00']) }, seed: { failReadAt: [`${STORE}/${old}`] } })).toEqual({ lines: [], baseline: 1 });
  });

  it('is not the copy of a store that has the chats already, and a card of a shared file stays in the baseline', async () => {
    const card = 'Chats/Garden/2026-12-01/_linked/Budget.docx.md';

    expect(await changesOf({ notes: { [card]: noteOf(['m1', '09:00']) } })).toEqual({ lines: [], baseline: 1 });
    const known = await changesOf({ notes: { [TODAY]: noteOf(['m1', '09:00']) }, sources: ['Chats'] });
    expect(known).toEqual({ lines: [lineOf(TODAY, 'all, the store does not say which are new')], baseline: 0 });
  });
});

describe('the earliest local time from a moment on', () => {
  it('is the local time of that moment, or earlier when the clock goes back soon after it', () => {
    expect(earliestLocal('2026-12-01T07:00:00Z', 'Europe/Paris')).toBe('2026-12-01 08:00');
    expect(earliestLocal('2026-10-25T00:30:00Z', 'Europe/Paris')).toBe('2026-10-25 02:00');
    expect(earliestLocal('2026-10-24T21:00:00Z', 'Europe/Paris')).toBe('2026-10-24 23:00');
  });
});
