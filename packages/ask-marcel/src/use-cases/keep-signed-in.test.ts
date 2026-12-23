import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { Result } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { renderCollect } from '../presenter/render-collect.ts';
import { createCollectToFile } from './collect-file.ts';
import type { Collect, CollectSummary } from './collect.ts';
import { createSignedInCollect } from './keep-signed-in.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';

const CHECK = 'ask-marcel-office-auth login --keep-alive --output=json';
const THIRTEEN_MINUTES = 780_000;
const ENDS_AT = '2026-12-23T08:00:00.000Z';
const SUMMARY: CollectSummary = { ok: true, startedAt: '2026-12-22T08:00:00.000Z', endedAt: '2026-12-22T08:01:00.000Z', storeBusy: false, sources: [], agentPlugins: [] };

const printed = (exitCode: number, document: unknown): Result<ProcessRun, ProcessError> => ok({ exitCode, output: JSON.stringify(document) });

type Ran = { readonly answer: unknown; readonly processes: ProcessesFake; readonly startedAtCollect: ReadonlyArray<number>; readonly logger: ReturnType<typeof createLoggerFake> };

// A collect after the check of the sign-in, where the auth tool gives `outcome`.
const collectAfter = async (outcome: Result<ProcessRun, ProcessError>, collected: Awaited<ReturnType<Collect>> = ok(SUMMARY), busy = false): Promise<Ran> => {
  const processes = createProcessesFake({ [CHECK]: outcome });
  const logger = createLoggerFake();
  const startedAtCollect: number[] = [];
  const collect: Collect = async () => {
    startedAtCollect.push(processes.started.length);
    return collected;
  };
  const answer = await createSignedInCollect({ processes, logger, workspace: 'work', collect, isStoreBusy: async () => busy })([]);
  return { answer, processes, startedAtCollect, logger };
};

describe('a collect that looks at the sign-in first', () => {
  it('checks the sign-in one time before the sources, and gives its end in the collect summary', async () => {
    const ran = await collectAfter(printed(0, { ok: true, data: { status: 'authenticated', renewed: true, session: { endsAt: ENDS_AT, endsInSeconds: 86_400 } } }));

    expect(ran.answer).toEqual(ok({ ...SUMMARY, signIn: { status: 'ok', renewed: true, endsAt: ENDS_AT } }));
    expect(ran.processes.started).toEqual([{ command: CHECK.split(' '), cwd: 'work', timeoutMs: THIRTEEN_MINUTES, wholeStdout: true }]);
    expect(ran.startedAtCollect).toEqual([1]);
    expect(ran.logger.calls).toEqual([{ level: 'info', event: 'signIn.checked', meta: { status: 'ok' } }]);
  });

  it('gives no end when the auth tool does not know it', async () => {
    const ran = await collectAfter(printed(0, { ok: true, data: { status: 'authenticated', renewed: false, session: { reason: 'not known' } } }));

    expect(ran.answer).toEqual(ok({ ...SUMMARY, signIn: { status: 'ok', renewed: false, endsAt: null } }));
  });

  it('says that the owner is needed when Microsoft asks for a person, and still collects with what works', async () => {
    const ran = await collectAfter(printed(1, { ok: false, error: 'Microsoft asks for your password.', errorCode: 'sign_in_needs_person' }));

    expect(ran.answer).toEqual(ok({ ...SUMMARY, signIn: { status: 'needs-owner', reason: 'Microsoft asks for your password.' } }));
    expect(ran.startedAtCollect).toEqual([1]);
  });

  it.each([
    ['has no network', printed(1, { ok: false, error: 'No network.', errorCode: 'sign_in_not_renewed' }), 'No network.'],
    [
      'is an older version with no such option',
      printed(1, { ok: false, error: "unknown option '--keep-alive'", errorCode: 'cli_unknown_option' }),
      "unknown option '--keep-alive'",
    ],
    ['prints no document', ok({ exitCode: 1, output: 'a crash' }), 'exit code 1, with no answer that the program can read'],
    ['says done with no data', printed(0, { ok: true }), 'exit code 0, with no answer that the program can read'],
    ['does not start', err({ kind: 'not-started' as const, message: 'not found' }), 'not found'],
    ['does not end', err({ kind: 'timed-out' as const, message: 'stopped after 600 seconds' }), 'stopped after 600 seconds'],
  ])('asks nothing of the owner and collects when the auth tool %s', async (_name, outcome, reason) => {
    const ran = await collectAfter(outcome);

    expect(ran.answer).toEqual(ok({ ...SUMMARY, signIn: { status: 'not-checked', reason } }));
    expect(ran.startedAtCollect).toEqual([1]);
  });

  it('does not touch the sign-in while a store sync runs: that sync uses it', async () => {
    const ran = await collectAfter(printed(0, {}), ok(SUMMARY), true);

    expect(ran.answer).toEqual(ok({ ...SUMMARY, signIn: { status: 'not-checked', reason: 'a store sync runs and uses the sign-in' } }));
    expect(ran.processes.started).toEqual([]);
    expect(ran.startedAtCollect).toEqual([0]);
  });

  it('the collect file that the next steps read holds the check too', async () => {
    const files = createFilesFake();
    const processes = createProcessesFake({ [CHECK]: printed(1, { ok: false, error: 'Microsoft asks.', errorCode: 'sign_in_needs_person' }) });
    const signedIn = createSignedInCollect({ processes, logger: createLoggerFake(), workspace: 'work', collect: async () => ok(SUMMARY), isStoreBusy: async () => false });

    await createCollectToFile({ files, outFile: 'work/collect.json', render: renderCollect, collect: signedIn })([]);

    const written = await files.readText('work/collect.json');
    expect(written.ok ? JSON.parse(written.value) : written).toEqual({ ...SUMMARY, signIn: { status: 'needs-owner', reason: 'Microsoft asks.' } });
  });

  it('a collect that stops keeps its own error', async () => {
    const stopped = err({ step: 'collect', cause: 'no-store', message: 'no store' });
    const ran = await collectAfter(printed(0, {}), stopped);

    expect(ran.answer).toEqual(stopped);
  });
});
