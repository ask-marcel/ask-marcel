import { describe, expect, it } from 'bun:test';
import { createToolsFake, packagedTool, toolOnPath } from '../test-helpers/tools-fake.ts';
import { createPaths } from './paths.ts';

const ALL_TOOLS = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];

describe('naming where the tools of the package are', () => {
  it('paths names the version of ask-marcel and the command of each tool of the package, so that an agent starts ask-marcel-office-read and -write without the PATH', async () => {
    const paths = createPaths({ tools: createToolsFake(ALL_TOOLS), version: '0.1.0' });

    expect(await paths()).toEqual({ ok: true, value: { version: '0.1.0', tools: ALL_TOOLS.map((tool) => packagedTool(tool)), missing: [] } });
  });

  it('a tool that is in no place, or whose lookup fails, is named as missing, and a tool that only the PATH has is named with that place', async () => {
    const paths = createPaths({ tools: createToolsFake(['ask-marcel-office-sync'], ['ask-marcel-office-read'], ['ask-marcel-office-auth']), version: '0.1.0' });

    expect(await paths()).toEqual({
      ok: true,
      value: {
        version: '0.1.0',
        tools: [packagedTool('ask-marcel-office-sync'), toolOnPath('ask-marcel-office-read')],
        missing: ['ask-marcel-office-auth', 'ask-marcel-office-write'],
      },
    });
  });
});
