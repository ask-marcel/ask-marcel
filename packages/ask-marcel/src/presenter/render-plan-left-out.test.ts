import { describe, expect, it } from 'bun:test';
import { renderPlan } from './render-plan.ts';

describe('printing the sections that a new plan does not have', () => {
  it('the summary gives their titles in leftOut, and has no such field when there is none', () => {
    const summary = {
      file: 'work/plan.md',
      zone: 'Asia/Singapore',
      zoneSource: 'store',
      before: 'work/plan-before.md',
      previous: null,
      open: 0,
      agendaRows: 0,
      agendaBadLines: 0,
      cleanUp: 'done',
      inboxThreads: 0,
    };

    expect(JSON.parse(renderPlan({ ...summary, leftOut: ['Trip to Lyon'] }))).toEqual({ ...summary, leftOut: ['Trip to Lyon'] });
    expect(JSON.parse(renderPlan(summary))).not.toHaveProperty('leftOut');
  });
});
