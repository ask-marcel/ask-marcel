import { describe, expect, it } from 'bun:test';
import { glossaryKeysOf } from './glossary-table.ts';
import { peopleKeysOf } from './people-table.ts';

describe('what makes two rows one person', () => {
  it.each([
    [
      'each address, in small letters',
      { Name: 'Kim', Addresses: 'Kim@Contoso.example;  kim@home.example, k@x.example' },
      ['kim@contoso.example', 'kim@home.example', 'k@x.example'],
    ],
    ['only words with @ are addresses', { Name: 'Kim', Addresses: '(home) kim@home.example' }, ['kim@home.example']],
    ['the name, when there is no address', { Name: 'Kim SAMPLE', Addresses: 'none' }, ['name:kim sample']],
    ['nothing, when there is neither', { Addresses: '', Name: '' }, []],
    ['nothing, in a row with no such cells', {}, []],
  ])('%s', (_name, cells, keys) => {
    expect(peopleKeysOf(cells)).toEqual(keys);
  });

  it('a word is known in small letters, and an empty row has no word', () => {
    expect([glossaryKeysOf({ Word: 'TFR' }), glossaryKeysOf({ Word: '' }), glossaryKeysOf({})]).toEqual([['tfr'], [], []]);
  });
});
