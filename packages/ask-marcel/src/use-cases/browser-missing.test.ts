import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { renderCollect } from '../presenter/render-collect.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollectToFile } from './collect-file.ts';
import type { CollectSummary } from './collect.ts';
import { createSignedInCollect } from './keep-signed-in.ts';
import { createPlan } from './plan.ts';

const CHECK = 'ask-marcel-office-auth login --keep-alive --output=json';
// Tuesday 2026-12-08, 10:00 in Asia/Singapore (UTC+8).
const NOW = '2026-12-08T02:00:00.000Z';
const STARTED = '2026-12-08T01:55:00.000Z';
const COLLECT = 'work/.marcel/runs/2026-12-08T01-55-00Z/collect.json';
const TEXT = 'work/.marcel/runs/2026-12-08T01-55-00Z/plan-text.json';
const PLAN = 'work/ask-marcel-plan-2026-12-07.md';
const CALL = '"/home/new user/bin/ask-marcel" tool ask-marcel-office-auth install-browser';
const POWERSHELL = String.raw`& "C:\New Skills\bin\ask-marcel.exe" tool ask-marcel-office-auth install-browser`;
const ENDED = 'exit code 1: error: Not signed in. Run `"/home/new user/bin/ask-marcel" tool ask-marcel-office-auth login` first.';
const REQUEST = `**Ask Marcel finds no browser to sign in:** install Edge or Chrome, or run \`${CALL}\` in a terminal (it downloads about 300 MB).`;

const missing = (command: string): string => `The sign-in did not renew itself. The sign-in could not open: no browser is installed. Run \`${command}\` in a terminal.`;

type Sources = CollectSummary['sources'];
type Row = { readonly source: string; readonly reason: string };
type Given = { readonly errorCode?: string; readonly sources?: Sources; readonly failed?: ReadonlyArray<Row>; readonly isAll?: boolean };

// One run: `collect` with an auth tool that gives this error, then `plan` with the file of that collect.
const planAfter = async (error: string, { errorCode = 'browser_missing', sources = [], failed = [], isAll = false }: Given = {}): Promise<ReadonlyArray<string>> => {
  const rows = failed.map((one) => ({ ...one, kind: 'site', since: STARTED, exact: true, readTo: STARTED }));
  const state = JSON.stringify({ at: STARTED, sources: rows, told: null, chatGap: null, ...(isAll && { isAll }) });
  const texts = { [TEXT]: '{}', 'store/.sync-settings.json': JSON.stringify({ timezone: 'Asia/Singapore' }), 'work/.marcel/failed-sources.json': state };
  const files = createFilesFake({ folders: { work: [] }, texts });
  const processes = createProcessesFake({ [CHECK]: ok({ exitCode: 1, output: JSON.stringify({ ok: false, error, errorCode }) }) });
  const summary: CollectSummary = { ok: false, startedAt: STARTED, endedAt: NOW, storeBusy: false, sources, agentPlugins: [] };
  const logger = createLoggerFake();
  const collect = createSignedInCollect({ processes, logger, workspace: 'work', collect: async () => ok(summary), isStoreBusy: async () => false });
  await createCollectToFile({ files, outFile: COLLECT, render: renderCollect, collect })([]);
  const places = { workspace: 'work', home: 'work/.marcel', store: 'store', version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger, ...places });
  expect(await plan(COLLECT, TEXT)).toMatchObject({ ok: true });
  // Only the sign-in is checked: no step of the program downloads a browser.
  expect(processes.started.map(({ command }) => command.join(' '))).toEqual([CHECK]);
  return (files.written[PLAN] ?? '').split('\n## ', 1)[0]?.split('\n') ?? [];
};

// The first line under the title.
const requestAfter = async (error: string): Promise<string | undefined> => {
  const header = await planAfter(error);
  return header[2];
};

const linesWith = (header: ReadonlyArray<string>, text: string): ReadonlyArray<string> => header.filter((line) => line.includes(text));

describe('a run on a computer with no browser for the sign-in', () => {
  it('says it in the first line of the plan, in one sentence with the command and the size', async () => {
    const header = await planAfter(missing(CALL));

    expect(header.slice(0, 4)).toEqual(['# Plan, week of 2026-12-07', '', REQUEST, '']);
    expect(header[4]).toStartWith('- Made: ');
    expect(linesWith(header, 'Sign-in:')).toEqual([]);
  });

  it('names PowerShell for the command of Windows', async () => {
    expect(await requestAfter(missing(POWERSHELL))).toContain(`or run \`${POWERSHELL}\` in PowerShell (it downloads`);
  });

  it('offers no other browser when only parts of the system are missing', async () => {
    expect(await requestAfter(missing(`${CALL} --with-deps`))).toBe(
      `**Ask Marcel cannot open its browser to sign in:** run \`${CALL} --with-deps\` in a terminal, to install the missing parts of the system.`
    );
  });

  it('gives the short command when the auth tool names none', async () => {
    expect(await requestAfter('No browser.')).toContain('or run `ask-marcel-office-auth install-browser` in a terminal');
  });

  it('gives the whole command when the path of the program has a backtick', async () => {
    const powershell = String.raw`& 'C:\a${'`'}b''s\ask-marcel.exe' tool ask-marcel-office-auth install-browser`;

    expect(await requestAfter(missing(powershell))).toContain(`or run \`\`${powershell}\`\` in PowerShell (it downloads`);
  });

  // The check renews the sign-in in its last 2 hours, so the update can run well with no browser.
  it('names a source that failed for its own reason while the sign-in still works', async () => {
    const sources: Sources = [{ source: 'ask-marcel-office-sync', status: 'done', seconds: 1 }];
    const header = await planAfter(`${missing(CALL)} The present sign-in works until ${NOW} at the latest.`, {
      sources,
      failed: [{ source: 'Garden', reason: 'HTTP 401 with no error body' }],
    });

    expect(header[2]).toBe(REQUEST);
    expect(linesWith(header, '- Sources:')).toEqual(['- Sources: ask-marcel-office-sync done']);
    expect(linesWith(header, '**Not updated: Garden**')).toHaveLength(1);
  });

  it('still says that nothing was updated, and since when, when the sign-in is gone', async () => {
    const sources: Sources = [{ source: 'ask-marcel-office-sync', status: 'failed', seconds: 1, reason: ENDED }];
    const failed = ['Garden', 'Kitchen'].map((source) => ({ source, reason: 'HTTP 401 with no error body' }));
    const header = await planAfter(missing(CALL), { sources, failed, isAll: true });

    expect(header[2]).toBe(REQUEST);
    expect(linesWith(header, '- Sources:')).toEqual([`- Sources: ask-marcel-office-sync failed (${ENDED})`]);
    expect(linesWith(header, 'Nothing was updated')).toEqual([expect.stringContaining('since 2026-12-08 09:55')]);
  });

  it('gives a source that found no browser its reason in plain words', async () => {
    const header = await planAfter(missing(CALL), { failed: [{ source: 'Garden', reason: missing(CALL) }] });

    expect(linesWith(header, '**Not updated: Garden**')).toEqual([expect.stringContaining('Ask Marcel has no browser that it can open to sign in.')]);
  });

  it('a run with another problem of the sign-in names each source that failed, as before', async () => {
    const sources: Sources = [{ source: 'ask-marcel-office-sync', status: 'failed', seconds: 1, reason: ENDED }];
    const header = await planAfter('No network.', { errorCode: 'sign_in_not_renewed', sources, failed: [{ source: 'Garden', reason: 'HTTP 401 with no error body' }] });

    expect(linesWith(header, '- Sources:')).toEqual([`- Sources: ask-marcel-office-sync failed (${ENDED})`]);
    expect(linesWith(header, '**Not updated: Garden**')).toHaveLength(1);
    expect(linesWith(header, 'Sign-in:')).toEqual(['- Sign-in: not checked in this run']);
  });
});
