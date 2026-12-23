import { describe, expect, it } from 'bun:test';
import { renderPlan } from './render-plan.ts';

describe('printing the plan summary', () => {
  it('the summary of the plan command prints as one JSON document', () => {
    const summary = {
      file: 'work/ask-marcel-plan-2026-12-07.md',
      zone: 'Asia/Singapore',
      zoneSource: 'store',
      before: null,
      previous: null,
      open: 1,
      agendaRows: 2,
      agendaBadLines: 0,
      cleanUp: 'not checked: no Inbox list of changes',
      inboxThreads: null,
    };

    expect(JSON.parse(renderPlan(summary))).toEqual(summary);
    expect(renderPlan(summary).startsWith('{\n  "file": ')).toBe(true);
  });
});
