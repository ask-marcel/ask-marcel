import { describe, expect, it } from 'bun:test';
import { exitCodeOfCollect, exitCodeOfWriteApply, exitCodeOfWritePlan, exitCodeOfWriteUndo } from './exit-code.ts';

const source = (status: 'done' | 'failed' | 'busy'): { status: 'done' | 'failed' | 'busy' } => ({ status });

describe('telling the caller how a collect ended', () => {
  it('a clean collect is done, a failed plugin is done with failures, and a store that was not updated stops the run', () => {
    expect(exitCodeOfCollect({ ok: true, storeBusy: false, sources: [source('done'), source('done')] })).toBe(0);
    expect(exitCodeOfCollect({ ok: true, storeBusy: false, sources: [source('done'), source('failed')] })).toBe(3);
    expect(exitCodeOfCollect({ ok: false, storeBusy: false, sources: [source('failed'), source('done')] })).toBe(1);
  });

  it('a busy store is done with failures: the run goes on with the store as it is', () => {
    expect(exitCodeOfCollect({ ok: false, storeBusy: true, sources: [source('busy'), source('done')] })).toBe(3);
  });

  it('a write plan with a refused line is done with failures', () => {
    expect(exitCodeOfWritePlan({ refused: [] })).toBe(0);
    expect(exitCodeOfWritePlan({ refused: [{ n: 1 }] })).toBe(3);
  });

  it('a write apply with a line that is not done is done with failures', () => {
    expect(exitCodeOfWriteApply({ notDone: [] })).toBe(0);
    expect(exitCodeOfWriteApply({ notDone: [{ n: 1 }] })).toBe(3);
  });

  it('a write undo with a line that is not back, or with no undo, is done with failures', () => {
    expect(exitCodeOfWriteUndo({ lines: [{ complete: true }], noUndo: [] })).toBe(0);
    expect(exitCodeOfWriteUndo({ lines: [{ complete: true }, { complete: false }], noUndo: [] })).toBe(3);
    expect(exitCodeOfWriteUndo({ lines: [], noUndo: [{ n: 1 }] })).toBe(3);
  });
});
