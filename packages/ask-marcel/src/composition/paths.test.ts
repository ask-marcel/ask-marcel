import { expect, it } from 'bun:test';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import type { ToolPaths } from '../use-cases/paths.ts';
import { pathsFor } from './paths.ts';

const OFF = { isOn: false, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const answerWith = async (
  setting: object,
  job?: { readonly correct: () => Promise<void>; readonly noteUse: (folder: string) => Promise<void> }
): Promise<ToolPaths | undefined> => {
  const { files } = createDiskFake({ texts: { 'C:/work/.marcel/background.json': JSON.stringify(setting) } });
  const answer = await pathsFor({ files, workspace: 'C:/work', zone: 'Asia/Shanghai', job, tools: createToolsFake([]), version: '1.4.0' })();
  return answer.ok ? answer.value : undefined;
};

it('says that the background update switched itself off, with the day in the zone of the owner', async () => {
  const rested = await answerWith({ ...OFF, restedAt: '2026-12-15T23:30:00.000Z' });
  expect(rested?.background).toContain('switched itself off on 2026-12-16');
  expect(await answerWith(OFF)).not.toHaveProperty('background');
});

it('lets the job start the new program after an update, and notes the use', async () => {
  const told: string[] = [];
  const correct = async (): Promise<void> => {
    told.push('correct');
  };
  const noteUse = async (folder: string): Promise<void> => {
    told.push(folder);
  };
  await answerWith(OFF, { correct, noteUse });
  expect(told).toEqual(['correct', 'C:/work']);
});
