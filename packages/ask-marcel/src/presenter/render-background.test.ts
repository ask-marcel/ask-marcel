import { expect, it } from 'bun:test';
import { renderBackground, renderTick } from './render-background.ts';

it('prints the state of the background update, and the answer of one start, as one JSON document', () => {
  const status = { state: 'off', hours: null, zone: 'UTC', pausedUntil: null, lastGood: null, last: null, stopped: null, job: 'not-needed' };

  expect(JSON.parse(renderBackground(status))).toEqual(status);
  expect(JSON.parse(renderTick({ result: 'done', kind: 'small' }))).toEqual({ result: 'done', kind: 'small' });
});
