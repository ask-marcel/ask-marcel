import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createToolsFake, packagedTool, toolOnPath } from '../test-helpers/tools-fake.ts';
import type { Tools } from '../use-cases/ports/tools.ts';
import { setUpCommandOf, shellOf } from './set-up-command.ts';

const SYNC = 'ask-marcel-office-sync';
const withSync = (version: string): Tools => ({ find: async (tool) => ok(tool === SYNC ? { ...packagedTool(tool), version } : undefined) });
const places = { workspace: 'work', store: 'work/.marcel/store' };

describe('the command that reads the lists of an older copy again', () => {
  it('names the workspace with its full path, and the store only when it is not the one of the workspace', async () => {
    const [tools, folder] = [withSync('0.4.0 (abc1234)'), path.resolve('work')];

    expect(await setUpCommandOf(tools, ['/tools/ask-marcel'], places)).toEqual({
      words: ['/tools/ask-marcel', 'store-setup', '--workspace', folder],
      shell: shellOf(process.platform),
    });
    expect(await setUpCommandOf(tools, ['ask-marcel'], { ...places, store: 'copy' })).toMatchObject({
      words: ['ask-marcel', 'store-setup', '--workspace', folder, '--store', path.resolve('copy')],
    });
  });

  it('is for PowerShell on Windows, and for sh on Linux and on Mac', () => {
    expect(['win32', 'linux', 'darwin'].map((platform) => shellOf(platform))).toEqual(['powershell', 'sh', 'sh']);
  });

  it.each(['0.4.0 (abc1234)', '0.4.1', '0.10.0 (abc1234)', '1.0.0'])('is there with the sync tool %s', async (version) => {
    expect(await setUpCommandOf(withSync(version), ['ask-marcel'], places)).not.toBeNull();
  });

  it.each(['0.3.0 (abc1234)', '0.3.9', 'unknown', 'unknown (abc1234)', ''])('is not there with the sync tool %s', async (version) => {
    expect(await setUpCommandOf(withSync(version), ['ask-marcel'], places)).toBeNull();
  });

  it('is not there when no version of the sync tool is known', async () => {
    const machines = [createToolsFake([]), createToolsFake([], [], [SYNC]), createToolsFake([], [toolOnPath(SYNC).tool])];

    expect(await Promise.all(machines.map(async (tools) => setUpCommandOf(tools, ['ask-marcel'], places)))).toEqual([null, null, null]);
  });
});
