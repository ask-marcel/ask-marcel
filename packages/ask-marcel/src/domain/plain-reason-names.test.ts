import { describe, expect, it } from 'bun:test';
import { plainReason } from './plain-reason.ts';

// The owner can give a file or a source any name, also one with the first words of a message of the sync tool.
describe('the reason of a source whose name has the words of another message', () => {
  it.each(['nothing is asked for by Sam', 'You have not chosen the channels of Sales', 'no chat in the list that Teams gave is named Sam'])(
    '"%s" is only a name when it does not stand first: the cause counts',
    (name) => {
      expect(plainReason(`cannot write the note "${name}": ENOSPC`)).toBe('your disk is full. Make some space.');
    }
  );
});
