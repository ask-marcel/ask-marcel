import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { Collect, CollectSummary } from './collect.ts';
import { createCollectToFile } from './collect-file.ts';
import type { StepError } from './ports/step-error.ts';
import { readCollect } from './read-collect.ts';

const OUT = 'C:/work/.auto-chef/collect-last.json';
const SUMMARY: CollectSummary = {
  ok: true,
  startedAt: '2026-12-22T08:00:00.000Z',
  endedAt: '2026-12-22T08:01:00.000Z',
  storeBusy: false,
  sources: [{ source: 'décomptes', status: 'done', seconds: 60 }],
  agentPlugins: [],
};
const OLD = JSON.stringify({ ...SUMMARY, startedAt: '2026-12-21T08:00:00.000Z' });
const render = (summary: CollectSummary): string => JSON.stringify(summary);

// Runs a collect that writes to OUT. `during` is what a command that reads OUT gets while the collect runs.
const run = async (seed: FilesFakeSeed = {}, stop?: StepError): Promise<{ readonly answer: unknown; readonly during: ReadonlyArray<unknown>; readonly after: unknown }> => {
  const files = createFilesFake({ texts: { [OUT]: OLD }, ...seed });
  const during: unknown[] = [];
  const collectNow: Collect = async () => {
    during.push(await readCollect(files, OUT));
    return stop === undefined ? ok(SUMMARY) : { ok: false, error: stop };
  };
  const collect = createCollectToFile({ files, outFile: OUT, render, collect: collectNow });
  const answer = await collect([]);
  return { answer, during, after: await readCollect(files, OUT) };
};

const REFUSED = { ok: false, error: { step: 'readCollect', cause: 'invalid-collect', message: `${OUT} is not a collect summary: no ok field` } };

describe('the summary of a collect in a file', () => {
  it('the summary is in the file when the collect ends, with each letter as it is, and the answer is the summary', async () => {
    const { answer, after } = await run();

    expect(answer).toEqual({ ok: true, value: SUMMARY });
    expect(after).toMatchObject({ ok: true, value: { record: { startedAt: SUMMARY.startedAt }, text: `${render(SUMMARY)}\n` } });
  });

  it('while the collect runs, and after a collect that stops, the file is not a collect summary: the old summary is gone', async () => {
    const stop: StepError = { step: 'collect', cause: 'read-failed', message: 'no disk' };

    const { during } = await run();
    expect(during).toEqual([REFUSED]);
    const stopped = await run({}, stop);
    expect(stopped.answer).toEqual({ ok: false, error: stop });
    expect(stopped.after).toEqual(REFUSED as never);
  });

  it('a file that cannot be written stops the command: before the collect starts, or after it', async () => {
    const failed = { ok: false, error: { step: 'writeCollect', cause: 'write-failed', message: `cannot write ${OUT}` } };
    const before = await run({ failWriteAt: [OUT] });

    expect([before.answer, before.during]).toEqual([failed, []] as never);
    const after = await run({ failWriteAfter: { [OUT]: 1 } });
    expect([after.answer, after.after]).toEqual([failed, REFUSED] as never);
  });
});
