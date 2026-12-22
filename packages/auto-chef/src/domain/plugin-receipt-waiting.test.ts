import { describe, expect, it } from 'bun:test';
import { checkReceipt } from './plugin-receipt.ts';

const entry = { name: 'delegate', hash: 'aa', result: 'applied', proof: 'one line', why: null };
const PLUGINS = [{ name: 'other', hash: 'bb', always: false }];
const other = { ...entry, name: 'other', hash: 'bb' };

describe('an entry of a plugin that waits for the yes of the owner', () => {
  it('is refused with that reason, not as a wrong name', () => {
    const checked = checkReceipt([other, entry, { ...entry, name: 'second' }], PLUGINS, false, ['second', 'delegate', 'third']);

    expect(checked).toEqual({ ok: false, error: { message: 'the plugin file changed, and it waits for the yes of the owner: delegate, second (`plugins approve`)' } });
  });

  it('a waiting plugin with no entry does not stop the close, and an unknown name keeps its own reason', () => {
    expect(checkReceipt([other], PLUGINS, false, ['delegate'])).toMatchObject({ ok: true });
    expect(checkReceipt([other, { ...entry, name: 'typo' }], PLUGINS, false, ['delegate'])).toEqual({ ok: false, error: { message: 'no rule or agent plugin named: typo' } });
  });
});
