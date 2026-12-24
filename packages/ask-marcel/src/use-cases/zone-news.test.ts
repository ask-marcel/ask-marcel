import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { Processes } from './ports/processes.ts';
import { ok } from '../domain/result.ts';
import { createCollect } from './collect.ts';
import { createDone } from './done.ts';
import { createPlan } from './plan.ts';

// The owner reads the plan. A line on the zone of the store waits until a run that updated the store wrote it there and
// closed, and then it comes no more.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [PROFILE, SETTINGS, NEWS] = [`${HOME}/memory/profile.md`, `${STORE}/.sync-settings.json`, `${HOME}/zone-news.json`];
const [TEXT, PLAN, PENDING] = [`${HOME}/plan-text.json`, 'work/ask-marcel-plan-2026-12-21.md', `${HOME}/pending-run.json`];
const CHANGED = 'the zone of the store changes from UTC to Asia/Singapore: notes that are there already can keep the day of the old zone';
const KEPT = 'the store does not say yet which zone it keeps, so America/New_York of the profile waits for a later update';

// The store names its zone, UTC, but not in the tests with America/New_York: such a store keeps its zone.
const seedOf = (zone: string, more: FilesFakeSeed = {}): FilesFakeSeed => ({
  texts: {
    [PROFILE]: `- Time zone: ${zone}\n`,
    [SETTINGS]: zone === 'America/New_York' ? '{}' : JSON.stringify({ timezone: 'UTC' }),
    [TEXT]: '{}',
    [`${STORE}/Mailbox/_meta/messages.jsonl`]: '',
  },
  folders: { [WORKSPACE]: [] },
  entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-12-23T00:00:00.000Z' }] },
  ...more,
});

type Steps = {
  readonly collect: (update?: 'done' | 'failed' | 'zone only') => Promise<void>;
  readonly plan: () => Promise<ReadonlyArray<string>>;
  readonly done: () => Promise<void>;
};

// The steps of a run at an hour of 23 December 2026. The update keeps its zone in the settings, as the sync tool does;
// `zone only`: it kept the zone, and failed after that.
const runAt = (files: FilesFake, hour: number): Steps => {
  const at = `2026-12-23T${String(hour).padStart(2, '0')}:00:00.000Z`;
  const collectFile = `${HOME}/collect-${hour}.json`;
  const [places, logger, clock] = [{ workspace: WORKSPACE, home: HOME, store: STORE }, createLoggerFake(), createClockFake(at, 0)];
  return {
    collect: async (update = 'done') => {
      const processes = createProcessesFake();
      const failing: Processes = {
        ...processes,
        run: async (command, options) => {
          await processes.run(command, options);
          return ok({ exitCode: 1, output: 'not signed in' });
        },
      };
      const summary = await createCollect({ files, processes: update === 'done' ? processes : failing, clock, logger, marker: `${HOME}/store-sync.json`, ...places })([]);
      expect(summary).toMatchObject({ ok: true, value: { ok: update === 'done' } });
      const command = processes.started[0]?.command ?? [];
      const zone = command.includes('--timezone') ? command[command.indexOf('--timezone') + 1] : undefined;
      if (zone !== undefined && update !== 'failed') await files.writeText(SETTINGS, JSON.stringify({ timezone: zone }));
      await files.writeText(collectFile, JSON.stringify(summary.ok ? summary.value : {}));
    },
    // The lines on the zone in the header of the plan that the owner gets.
    plan: async () => {
      const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock, logger, ...places, version: '0.1.0', computerZone: 'UTC' });
      expect(await plan(collectFile, TEXT)).toMatchObject({ ok: true });
      return (files.written[PLAN] ?? '').split('\n').filter((line) => line.startsWith('- Time zone of your copy: '));
    },
    done: async () => {
      const done = createDone({ files, logger, home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [], agentPlugins: [] });
      expect(await done(collectFile)).toMatchObject({ ok: true });
    },
  };
};

const fullRun = async (files: FilesFake, hour: number): Promise<ReadonlyArray<string>> => {
  const run = runAt(files, hour);
  await run.collect();
  const lines = await run.plan();
  await run.done();
  return lines;
};

const lineOf = (text: string): string => `- Time zone of your copy: ${text}`;

describe.each([
  ['the store gets another zone', 'Asia/Singapore', CHANGED],
  ['the store keeps its zone', 'America/New_York', KEPT],
])('the line that %s', (_, zone, text) => {
  it('stands in the plan of one run, each time that this run writes it, and in no later one', async () => {
    const files = createFilesFake(seedOf(zone));
    const run = runAt(files, 1);
    await run.collect();

    expect([await run.plan(), await run.plan()]).toEqual([[lineOf(text)], [lineOf(text)]]);
    await run.done();
    expect(await run.plan()).toEqual([lineOf(text)]);
    await run.done();

    expect([await fullRun(files, 2), await fullRun(files, 3)]).toEqual([[], []]);
  });

  it.each(['failed', 'zone only'] as const)('waits when the update of the store fails (%s): that plan does not say it, the next one does', async (update) => {
    const files = createFilesFake(seedOf(zone));
    const run = runAt(files, 1);
    await run.collect(update);

    expect(await run.plan()).toEqual([]);
    expect([await fullRun(files, 2), await fullRun(files, 3)]).toEqual([[lineOf(text)], []]);
  });

  it('waits when a run ends with nothing new, and so makes no plan', async () => {
    const files = createFilesFake(seedOf(zone));
    const run = runAt(files, 1);
    await run.collect();
    await run.done();

    expect([await fullRun(files, 2), await fullRun(files, 3)]).toEqual([[lineOf(text)], []]);
  });

  it('waits when a run stops after the update of the store, or after the plan and before its close', async () => {
    const files = createFilesFake(seedOf(zone));
    await runAt(files, 1).collect();
    const second = runAt(files, 2);
    await second.collect();
    await second.plan();

    expect([await fullRun(files, 3), await fullRun(files, 4)]).toEqual([[lineOf(text)], []]);
  });

  it('comes again after a scheduled run that the owner did not continue yet, and not after the owner did', async () => {
    const files = createFilesFake(seedOf(zone));
    expect(await fullRun(files, 1)).toEqual([lineOf(text)]);
    await files.writeText(PENDING, JSON.stringify({ run: `${HOME}/runs/2026-12-23T01-00-00Z`, questions: 0 }));

    // The owner continues the run, with a new collect. The file of the first part goes at the end only.
    expect(await fullRun(files, 6)).toEqual([lineOf(text)]);
    expect(await fullRun(files, 7)).toEqual([]);
  });
});

describe('the lines on the zone of the store', () => {
  it('a reason that is no longer true does not come any more, and comes when it is true again', async () => {
    const files = createFilesFake(seedOf('America/New_York'));
    await runAt(files, 1).collect();
    await files.writeText(SETTINGS, JSON.stringify({ timezone: 'America/New_York' }));
    expect(await fullRun(files, 2)).toEqual([]);

    await files.writeText(SETTINGS, '{}');
    expect([await fullRun(files, 3), await fullRun(files, 4)]).toEqual([[lineOf(KEPT)], []]);
  });

  it('of two changes of the zone before a plan, the plan gives the last one', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore'));
    await runAt(files, 1).collect();
    await files.writeText(PROFILE, '- Time zone: Europe/Paris\n');

    const last = 'the zone of the store changes from Asia/Singapore to Europe/Paris: notes that are there already can keep the day of the old zone';
    expect([await fullRun(files, 2), await fullRun(files, 3)]).toEqual([[lineOf(last)], []]);
  });

  it.each(['- Name: Test Owner\n', '- Time zone: Singapore Standard Time\n'])('a reason that waits goes when the profile names no zone any more (%j)', async (profile) => {
    const files = createFilesFake(seedOf('America/New_York'));
    await runAt(files, 1).collect();
    await files.writeText(PROFILE, profile);
    expect(await fullRun(files, 2)).toEqual([]);

    await files.writeText(PROFILE, '- Time zone: America/New_York\n');
    expect([await fullRun(files, 3), await fullRun(files, 4)]).toEqual([[lineOf(KEPT)], []]);
  });

  it('a change that never happened does not come, and comes when the store gets that zone', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore'));
    await runAt(files, 1).collect('failed');
    await files.writeText(PROFILE, '- Time zone: UTC\n');
    expect([await fullRun(files, 2), await fullRun(files, 3)]).toEqual([[], []]);

    await files.writeText(PROFILE, '- Time zone: Asia/Singapore\n');
    expect([await fullRun(files, 4), await fullRun(files, 5)]).toEqual([[lineOf(CHANGED)], []]);
  });

  it('a store with no zone in its settings has no change to tell', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore'));
    const run = runAt(files, 1);
    await run.collect();
    await files.writeText(SETTINGS, '{}');

    expect(await run.plan()).toEqual([]);
  });

  it('a change comes when another system then keeps the zone by its other name', async () => {
    const files = createFilesFake(seedOf('Asia/Kolkata'));
    await runAt(files, 1).collect();
    await files.writeText(SETTINGS, JSON.stringify({ timezone: 'Asia/Calcutta' }));

    expect(await runAt(files, 1).plan()).toEqual([lineOf(CHANGED.replace('Asia/Singapore', 'Asia/Kolkata'))]);
  });

  it('a line with a damaged date is read as one that no plan has', async () => {
    const seed = seedOf('UTC');
    const zoneKept = { line: KEPT, shownIn: 'yesterday', closed: true };
    const files = createFilesFake({ ...seed, texts: { ...seed.texts, [NEWS]: JSON.stringify({ zoneKept }), [PENDING]: '{}' } });

    expect(await fullRun(files, 1)).toEqual([]);
  });

  it('a reason that the owner knows does not come again after a time when it was not true', async () => {
    const files = createFilesFake(seedOf('America/New_York'));
    expect(await fullRun(files, 1)).toEqual([lineOf(KEPT)]);
    await files.writeText(SETTINGS, JSON.stringify({ timezone: 'America/New_York' }));
    await fullRun(files, 2);
    await files.writeText(SETTINGS, '{}');

    expect(await fullRun(files, 3)).toEqual([]);
  });

  it('the same change of the zone comes again when it happens again', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore'));
    expect([await fullRun(files, 1), await fullRun(files, 2)]).toEqual([[lineOf(CHANGED)], []]);
    await files.writeText(SETTINGS, JSON.stringify({ timezone: 'UTC' }));

    expect([await fullRun(files, 3), await fullRun(files, 4)]).toEqual([[lineOf(CHANGED)], []]);
  });

  it('a run that closed with nothing new and then makes a plan of the same collect tells the owner', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore'));
    const run = runAt(files, 1);
    await run.collect();
    await run.done();
    expect(await run.plan()).toEqual([lineOf(CHANGED)]);
    await run.done();

    expect(await fullRun(files, 2)).toEqual([]);
  });

  it('a reason that cannot be written down for the plan is new again in the next update', async () => {
    const files = createFilesFake(seedOf('America/New_York', { failWriteAt: [NEWS] }));
    await runAt(files, 1).collect();
    await runAt(files, 2).collect();

    expect(JSON.parse(files.written[`${HOME}/collect-2.json`] ?? '{}')).toMatchObject({ zoneKept: KEPT });
  });

  it('a store does not get another zone while the line for the owner cannot be written down', async () => {
    const files = createFilesFake(seedOf('Asia/Singapore', { failWriteAt: [NEWS] }));
    await runAt(files, 1).collect();

    expect(files.written[SETTINGS]).toBeUndefined();
    const zoneKept = 'the store keeps the zone UTC, not Asia/Singapore of the profile: the file .marcel/zone-news.json cannot be written';
    expect(JSON.parse(files.written[`${HOME}/collect-1.json`] ?? '{}')).toMatchObject({ zoneKept });
  });

  it('a file of the lines that is damaged gives none', async () => {
    const seed = seedOf('UTC');
    const files = createFilesFake({ ...seed, texts: { ...seed.texts, [NEWS]: '{ "zoneKept": 8, "zoneChanged": { "line": 1 } }' } });

    expect(await fullRun(files, 1)).toEqual([]);
  });
});
