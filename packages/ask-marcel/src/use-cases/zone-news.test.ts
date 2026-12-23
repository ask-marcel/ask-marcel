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
const [PROFILE, SETTINGS] = [`${HOME}/memory/profile.md`, `${STORE}/.sync-settings.json`];
const [TEXT, PLAN, PENDING] = [`${HOME}/plan-text.json`, 'work/ask-marcel-plan-2026-12-21.md', `${HOME}/pending-run.json`];
const CHANGED = 'the zone of the store changes from UTC to Asia/Singapore: in this run or a later one, some evening chat messages can stand in the notes of two days';
const KEPT = 'the store keeps the zone UTC, not America/New_York of the profile: a move to the west can lose chat messages from the notes';

const seedOf = (zone: string): FilesFakeSeed => ({
  texts: { [PROFILE]: `- Time zone: ${zone}\n`, [SETTINGS]: JSON.stringify({ timezone: 'UTC' }), [TEXT]: '{}', [`${STORE}/Mailbox/_meta/messages.jsonl`]: '' },
  folders: { [WORKSPACE]: [] },
  entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: '2026-12-23T00:00:00.000Z' }] },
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
