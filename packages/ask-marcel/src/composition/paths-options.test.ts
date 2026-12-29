import { describe, expect, it } from 'bun:test';
import { parseOptions } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/here');
  return parsed.ok ? parsed.value : (parsed.error.message.split('\n', 1)[0] ?? '');
};

describe('the zone of paths', () => {
  it('is a name that the clock knows', () => {
    expect(read('paths', '--tz', 'Asia/Shanghai')).toEqual({ command: 'paths', zone: 'Asia/Shanghai' });
    expect(read('paths', '--tz=UTC')).toEqual({ command: 'paths', zone: 'UTC' });
  });

  it('and another one is refused: a wrong zone gives a wrong day', () => {
    const reason = 'paths --tz needs a zone name such as Asia/Shanghai';

    for (const zone of ['China Standard Time', 'UTC+8', 'Asia/Nowhere']) expect(read('paths', '--tz', zone)).toBe(reason);
  });
});
