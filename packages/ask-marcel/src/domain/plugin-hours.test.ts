import { describe, expect, it } from 'bun:test';
import { parsePlugin } from './plugin.ts';

const fileWith = (...lines: ReadonlyArray<string>): string => ['---', 'kind: script', 'run: bun sales.ts', ...lines, '---', '## Read'].join('\n');
const REASON = 'every_hours must be a whole number from 1 to 168, not';

describe('the every_hours line of a script plugin', () => {
  it('takes a whole number from one hour to a week', () => {
    expect(parsePlugin('sales.md', fileWith('every_hours: 1'))).toMatchObject({ ok: true, value: { everyHours: 1 } });
    expect(parsePlugin('sales.md', fileWith('every_hours: 168   # once a week'))).toMatchObject({ ok: true, value: { everyHours: 168 } });
  });

  it('refuses each other value with its reason, so that a typing error is not a plugin that rests for ever', () => {
    for (const value of ['0', '169', '2.5', 'daily', '']) {
      expect(parsePlugin('sales.md', fileWith(`every_hours: ${value}`))).toEqual({ ok: false, error: { message: `${REASON} "${value}"` } });
    }
  });

  it('leaves the other lines of the file as they are', () => {
    const plugin = parsePlugin('sales.md', fileWith('output: out/sales', 'timeout_minutes: 30', 'every_hours: 6'));
    expect(plugin).toMatchObject({ ok: true, value: { run: 'bun sales.ts', output: 'out/sales', timeoutMinutes: 30, everyHours: 6 } });
  });

  it('leaves the plugin due in each run when it is not there', () => {
    const plugin = parsePlugin('sales.md', fileWith());
    expect(plugin.ok && plugin.value.kind === 'script' && plugin.value.everyHours).toBeUndefined();
  });

  it('is refused in a rule plugin, which starts no program', () => {
    const rule = ['---', 'kind: rule', 'steps: plan', 'every_hours: 6', '---', '## Rules', '- A rule.'].join('\n');
    expect(parsePlugin('rule.md', rule)).toEqual({ ok: false, error: { message: 'a rule plugin cannot start a program: remove every_hours' } });
  });
});
