import { describe, expect, it } from 'bun:test';
import type { Background } from '../domain/background.ts';
import type { BackgroundRun } from '../domain/background-log.ts';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createBackgroundTick } from './background-tick.ts';

// Two work folders of one user, with one sign-in: a window that opened for the one counts for the other.
const [NORTH, SOUTH] = ['C:/north/.marcel', 'C:/south/.marcel'];
const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const at = (time: string): string => `2026-12-07T${time}:00.000Z`;
const run = (time: string, hadWindow?: true): BackgroundRun => ({ at: at(time), result: 'done', kind: 'small', ...(hadWindow && { hadWindow }) });

type Logs = { readonly north?: ReadonlyArray<BackgroundRun>; readonly south?: ReadonlyArray<BackgroundRun> };
// May the update of the north folder open a window at this time?
const mayOpenAt = async (time: string, { north = [], south = [] }: Logs, homes: ReadonlyArray<string> = [NORTH, SOUTH]): Promise<boolean | undefined> => {
  const logOf = (runs: ReadonlyArray<BackgroundRun>): string => JSON.stringify({ lastGood: null, runs });
  const texts = { [`${NORTH}/background.json`]: JSON.stringify(ON), [`${NORTH}/background-log.json`]: logOf(north), [`${SOUTH}/background-log.json`]: logOf(south) };
  const answers: boolean[] = [];
  await createBackgroundTick({
    files: createDiskFake({ texts }).files,
    clock: createClockFake(at(time), 0),
    logger: createLoggerFake(),
    home: NORTH,
    store: `${NORTH}/store`,
    computerZone: 'UTC',
    homes: async () => homes,
    alone: async (work) => work(),
    collect: async (_isComplete, mayOpenWindow) => {
      answers.push(mayOpenWindow);
      return ok({ ok: true, startedAt: at(time), endedAt: at(time), storeBusy: false, sources: [], agentPlugins: [], signIn: { status: 'ok', renewed: false, endsAt: null } });
    },
  })();
  return answers[0];
};

describe('the windows of the sign-in in two work folders', () => {
  it('count together: after two that brought nothing, no folder opens one for 8 hours', async () => {
    const logs = { north: [run('07:00', true)], south: [run('07:30', true)] };
    expect(await mayOpenAt('08:00', logs)).toBe(false);
    expect(await mayOpenAt('15:29', logs)).toBe(false);
    expect(await mayOpenAt('15:30', logs)).toBe(true);
  });

  it('of the other folder alone hold this one back too', async () => {
    expect(await mayOpenAt('08:00', { south: [run('07:00', true), run('07:30', true)] })).toBe(false);
  });

  it('count one time each, also when the list names this folder in another spelling', async () => {
    expect(await mayOpenAt('08:00', { north: [run('07:00', true)] }, [NORTH, NORTH, SOUTH])).toBe(true);
  });

  it('are put in the order of their times, whatever folder comes first', async () => {
    const logs = { north: [run('07:30', true)], south: [run('07:00', true), run('09:00')] };
    expect(await mayOpenAt('15:15', logs)).toBe(false);
    expect(await mayOpenAt('15:45', logs)).toBe(true);
  });

  it('of a folder that is not in the list of the job do not count', async () => {
    expect(await mayOpenAt('08:00', { south: [run('07:00', true), run('07:30', true)] }, [])).toBe(true);
  });
});
