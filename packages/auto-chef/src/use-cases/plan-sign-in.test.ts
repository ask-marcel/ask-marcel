import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// Tuesday 2026-12-08, 10:00 in Asia/Singapore (UTC+8).
const NOW = '2026-12-08T02:00:00.000Z';
const PLAN = 'work/auto-chef-plan-2026-12-07.md';
const COLLECT = 'work/.auto-chef/runs/2026-12-08T01-55-00Z/collect.json';
const TEXT = 'work/.auto-chef/runs/2026-12-08T01-55-00Z/plan-text.json';
const NEEDS_OWNER =
  '**Ask Marcel needs you to sign in.** Microsoft can ask for your password or your second factor. Start a run with Ask Marcel, and sign in when the window opens.';

// The lines of the plan above the first day, for a collect summary with this check of the sign-in.
const headerWith = async (signIn: unknown): Promise<ReadonlyArray<string>> => {
  const collect = JSON.stringify({ ok: true, startedAt: '2026-12-08T01:55:00.000Z', sources: [], signIn });
  const texts = { [COLLECT]: collect, [TEXT]: '{}', 'store/.decant.json': JSON.stringify({ timezone: 'Asia/Singapore' }) };
  const files = createFilesFake({ folders: { work: [] }, texts });
  const places = { workspace: 'work', home: 'work/.auto-chef', store: 'store', version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places });
  expect(await plan(COLLECT, TEXT)).toMatchObject({ ok: true });
  return (files.written[PLAN] ?? '').split('\n## ', 1)[0]?.split('\n') ?? [];
};

const signInLines = (header: ReadonlyArray<string>): ReadonlyArray<string> => header.filter((line) => /sign.?in/iu.test(line));

describe('the plan command: the sign-in to Microsoft', () => {
  it('the header gives the end of the sign-in in the zone of the plan: 01:30 UTC is 09:30', async () => {
    const header = await headerWith({ status: 'ok', renewed: true, endsAt: '2026-12-09T01:30:00.000Z' });

    expect(signInLines(header)).toEqual(['- Sign-in: ends 2026-12-09 09:30 at the latest; a run in its last 2 hours renews it']);
    expect(header[2]).toStartWith('- Made: ');
  });

  it.each([null, 'soon', 12])('a good sign-in with the end %p says that the end is not known', async (endsAt) => {
    expect(signInLines(await headerWith({ status: 'ok', renewed: false, endsAt }))).toEqual(['- Sign-in: good, end not known']);
  });

  it('when only the owner can sign in, the plan says so in its first line under the title', async () => {
    const header = await headerWith({ status: 'needs-owner', reason: 'Microsoft waits for a person.' });

    expect(header.slice(0, 4)).toEqual(['# Plan, week of 2026-12-07', '', NEEDS_OWNER, '']);
    expect(header[4]).toStartWith('- Made: ');
    expect(signInLines(header)).toEqual([NEEDS_OWNER]);
  });

  it('a check that did not work is named, with no request to the owner', async () => {
    expect(signInLines(await headerWith({ status: 'not-checked', reason: 'no network' }))).toEqual(['- Sign-in: not checked in this run']);
  });

  it.each([undefined, null, 'ok', { status: 'other' }])('a collect with the sign-in field %p gives no line: an older collect has none', async (signIn) => {
    const header = await headerWith(signIn);

    expect(signInLines(header)).toEqual([]);
    expect(header[2]).toStartWith('- Made: ');
  });
});
