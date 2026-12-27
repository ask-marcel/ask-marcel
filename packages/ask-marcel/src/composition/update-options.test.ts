import { describe, expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

const read = (...flags: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(['update', ...flags], 'C:/here');
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};

describe('the command line of update', () => {
  it('one answer of the owner at a time', () => {
    expect(read()).toEqual({ command: 'update', act: { kind: 'tell' } });
    expect(['--off', '--on', '--check'].map((flag) => read(flag))).toEqual(['off', 'on', 'check'].map((kind) => ({ command: 'update', act: { kind } })));
    expect(read('--skip', 'test-3')).toEqual({ command: 'update', act: { kind: 'skip', release: 'test-3' } });
    expect(read('--skip=0.1.0')).toEqual({ command: 'update', act: { kind: 'skip', release: '0.1.0' } });
    expect(USAGE).toContain('ask-marcel update [--skip <version> | --off | --on]');
  });

  it('two answers, or a text that is no version, are refused', () => {
    const two = 'update takes one of --skip, --off and --on, not two';
    const none = 'update --skip needs a version, for example test-2 or 0.1.0';

    expect([read('--on', '--off'), read('--skip', 'test-3', '--off')]).toEqual([two, two]);
    expect([read('--skip'), read('--skip', 'this one'), read('--skip', '--off')]).toEqual([none, none, two]);
  });
});
