import { expect, it } from 'bun:test';
import { renderJob } from './render-job.ts';

it('prints how one start of the job, or a hold, ended', () => {
  expect(JSON.parse(renderJob({ folders: 2 }))).toEqual({ folders: 2 });
  expect(JSON.parse(renderJob({ result: 'held' }))).toEqual({ result: 'held' });
});
