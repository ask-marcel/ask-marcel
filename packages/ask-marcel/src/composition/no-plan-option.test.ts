import { describe, expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

describe('done --no-plan', () => {
  it('takes the reason of the owner, beside the receipt', () => {
    const parsed = parseOptions(['done', '--collect', 'c.json', '--plugins', 'p.json', '--no-plan', 'on holiday'], 'C:/work');
    expect(parsed).toMatchObject({ ok: true, value: { noPlan: 'on holiday', pluginsFile: 'p.json' } });
    expect(USAGE).toContain('[--no-plan <reason>]');
  });

  it('is no reason when it is empty', () => {
    expect(parseOptions(['done', '--collect', 'c.json', '--no-plan', ' '], 'C:/work')).not.toHaveProperty('value.noPlan');
  });
});
