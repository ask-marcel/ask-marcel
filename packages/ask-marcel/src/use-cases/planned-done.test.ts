import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { CloseOptions, Done } from './done.ts';
import { createPlannedDone } from './plan-before-close.ts';

// The step before `done` alone: what it refuses, and what it hands on to `done`.
const [HOME, COLLECT, HOUR] = ['work/.marcel', 'work/collect.json', '2026-12-01T09-00-00Z'];
const RECORD = { ok: true, startedAt: '2026-12-01T09:00:00.000Z', endedAt: '2026-12-01T09:05:00.000Z' };
const CLOSE: CloseOptions = { pluginsFile: 'work/receipt.json', noReceipt: 'by hand', noPlan: 'I am on holiday' };

type World = { readonly needsPlan: boolean; readonly other?: boolean };
type Ran = { readonly result: Awaited<ReturnType<Done>>; readonly handed: ReadonlyArray<unknown> };

const closeIn = async ({ needsPlan, other = false }: World, ...options: ReadonlyArray<CloseOptions>): Promise<Ran> => {
  const handed: unknown[] = [];
  const done: Done = async (...given) => {
    handed.push(given);
    return ok({} as never);
  };
  const names = other ? [HOUR, '2026-12-01T08-00-00Z'] : [HOUR];
  const texts = {
    [COLLECT]: JSON.stringify(RECORD),
    ...Object.fromEntries(names.map((name) => [`${HOME}/runs/${name}/changes-summary.json`, JSON.stringify({ nothingNew: false, needsPlan })])),
    ...(other && { [`${HOME}/runs/2026-12-01T08-00-00Z/collect.json`]: JSON.stringify({ ...RECORD, startedAt: '2026-12-01T08:00:00.000Z', endedAt: '2026-12-01T08:05:00.000Z' }) }),
  };
  const entries = { [`${HOME}/runs`]: names.map((name) => ({ name, isFolder: true, modifiedAt: RECORD.endedAt })) };
  const files = createFilesFake({ texts, entries, missing: [`${HOME}/state.json`] });
  return { result: await createPlannedDone({ files, home: HOME }, done)(COLLECT, options[0]), handed };
};

describe('the close of a run, before `done`', () => {
  it('on the very first run, with news, no plan and no option: it is refused', async () => {
    const { result, handed } = await closeIn({ needsPlan: true });

    expect(result).toMatchObject({ ok: false, error: { cause: 'no-plan' } });
    expect(handed).toEqual([]);
  });

  it('beside another open run, the message says what to do', async () => {
    const { result, handed } = await closeIn({ needsPlan: true, other: true }, CLOSE);

    expect(result.ok ? '' : result.error.message).toMatch(/another run is open.*run `plan` with this collect, then `done`/);
    expect(handed).toEqual([]);
  });

  it('hands on each option, and the reason for no plan only when the run needs a plan', async () => {
    const { pluginsFile, noReceipt } = CLOSE;
    const wanted = await closeIn({ needsPlan: true }, CLOSE);
    const notNeeded = await closeIn({ needsPlan: false }, CLOSE);
    const bare = await closeIn({ needsPlan: false });

    expect(wanted.handed).toEqual([[COLLECT, CLOSE]]);
    expect(notNeeded.handed).toEqual([[COLLECT, { pluginsFile, noReceipt }]]);
    expect(bare.handed).toEqual([[COLLECT, undefined]]);
  });
});
