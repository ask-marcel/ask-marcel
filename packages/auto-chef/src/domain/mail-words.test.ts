import { describe, expect, it } from 'bun:test';
import { lineDiff } from './learn-diff.ts';

const SIGNATURE = 'Owner Name';
const TEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].map((name) => `Point ${name}`);
const NO_CHANGE = { removed: [], added: [] };
const diffOf = (before: ReadonlyArray<string>, after: ReadonlyArray<string>): ReturnType<typeof lineDiff> => lineDiff(before.join('\n'), after.join('\n'), SIGNATURE);

describe('a draft whose words are the same and whose form is not', () => {
  it.each([
    ['bold text', ['The booking works since 10:00.'], ['The booking **works** since **10:00.**']],
    ['bold in a word', ['The booking works.'], ['The **book**ing works.']],
    ['italic text', ['Please *read* this __first__.'], ['Please read _this_ first.']],
    ['bold and italic text', ['Read this now.'], ['***Read*** **_this_** now.']],
    ['the mark of a list', ['- One pallet', '* Two pallets', '• Three pallets'], ['*   One pallet', String.raw`\- Two pallets`, 'Three pallets']],
    ['a numbered list with no numbers', ['1. Check the rate', '2. Send the form'], ['-   Check the rate', '-   Send the form']],
    ['a list of ten points', TEN.map((point, index) => `${index + 1}. ${point}`), TEN],
    ['another form of the numbers', ['1) Check the rate', '2) Send the form'], [String.raw`1\. Check the rate`, '2.  **Send** the form']],
    ['a heading', ['Next steps', 'Call me.'], ['## Next steps', 'Call me.']],
    ['escaped signs', ['The file rate_2027 costs 5 * 3 [net].'], [String.raw`The file rate\_2027 costs 5 \* 3 \[net\].`]],
    ['spaces and empty lines', ['Hello Sam,', 'Thanks for\u{A0}the  call.'], ['Hello Sam,\\', '', '  Thanks for the call.  \\', '* * *', '**', '---', '-']],
  ])('has no change: %s', (_name, one, other) => {
    expect(diffOf(one, other)).toEqual(NO_CHANGE);
    expect(diffOf(other, one)).toEqual(NO_CHANGE);
  });
});

describe('a real change of a word, a number, a date or a name', () => {
  it.each([
    ['a word in bold text', 'The booking **works** again.', 'The booking **fails** again.'],
    ['a number in bold text', 'It costs **1,250** EUR.', 'It costs **1,520** EUR.'],
    ['a date in a list', '- Send it on 12 December', '- Send it on 13 December'],
    ['a name in the greeting', 'Hello **Sam**,', 'Hello **Robin**,'],
    ['a word and its form', 'The booking works.', '- The booking **never** works.'],
    ['a day at the start of a line', '10. December is fine.', '11. December is fine.'],
    ['a day that is gone', '10. December is fine.', 'December is fine.'],
    ['a first day that is gone', '1. December is fine.', 'December is fine.'],
    ['a multiplication', 'The box is 5*3*2 cm.', 'The box is 532 cm.'],
    ['a file name', 'See rate_2027_v1.', 'See rate2027v1.'],
    ['a file name with a sign at its end', 'See rate_2027_.', 'See rate2027.'],
    ['a footnote mark', 'The price* is net.', 'The price is net.'],
    ['a text that the owner crossed out', 'The offer is open.', 'The offer is ~~open~~.'],
    ['the address of a link', 'See [the form](https://example.com/a).', 'See [the form](https://example.com/b).'],
    ['a sign of a number', 'The balance is -5.', 'The balance is 5.'],
    ['a dash in the text', 'Route A - B.', 'Route A B.'],
    ['a number sign in the text', 'See # 5.', 'See 5.'],
    ['a sign after a number in the text', 'Room 12) is free.', 'Room 12. is free.'],
    ['a word before a line of dashes', 'Yes --', 'No --'],
    ['a word after dashes', '-- Yes', '-- No'],
    ['a folder on a server', String.raw`Look in \\server\rates.`, 'Look in serverrates.'],
    ['a minus at the start', '-5 degrees', '5 degrees'],
  ])('is found, with the lines as they are: %s', (_name, before, after) => {
    expect(diffOf(['Hello,', before], ['Hello,', after])).toEqual({ removed: [before], added: [after] });
  });

  it('is found when two points of a numbered list change places, a point goes, or a date stands below the list', () => {
    expect(diffOf(['1. Rates', '2. Dates'], ['1. Dates', '2. Rates'])).toEqual({ removed: ['1. Rates', '2. Dates'], added: ['1. Dates', '2. Rates'] });
    expect(diffOf(['1. Rates', '2. Dates', '10. December'], ['Rates', 'Dates', 'December'])).toEqual({ removed: ['10. December'], added: ['December'] });
    expect(diffOf(['- Rates', '- Dates'], ['- Rates'])).toEqual({ removed: ['- Dates'], added: [] });
  });
});

describe('the signature of the owner', () => {
  it.each([
    ['plain', 'Owner Name'],
    ['plain, with the function', 'Owner Name | Head of IT'],
    ['plain, with the function after a space', 'Owner Name Head of IT'],
    ['bold', '**Owner Name**'],
    ['bold, with the function', '**Owner Name** | Head of IT'],
    ['bold as a whole', '**Owner Name, Head of IT**'],
    ['bold in two parts', '**Owner** **Name** (Head of IT)'],
  ])('ends the text of the mail: %s', (_name, line) => {
    const signed = ['Hello Sam,', 'Thanks', line, 'Head of IT', '+00 000'];

    expect(diffOf(['Hello Sam,', 'Thanks'], signed)).toEqual(NO_CHANGE);
    expect(diffOf(signed, ['Hello Sam,', 'Thanks'])).toEqual(NO_CHANGE);
  });

  it('is also found when its first line is given in bold, and no signature ends nothing', () => {
    expect(lineDiff('Hello', 'Hello\nOwner Name\nHead of IT', '**Owner Name**')).toEqual(NO_CHANGE);
    expect(lineDiff('Hello', 'Hello\n(a note)', '')).toEqual({ removed: [], added: ['(a note)'] });
    expect(lineDiff('Hello', 'Hello\n**\nBye', '')).toEqual({ removed: [], added: ['Bye'] });
    expect(lineDiff('Hello', 'Hello\nBye', '**')).toEqual({ removed: [], added: ['Bye'] });
  });

  it.each(['**Owner Name** sends the offer', '**Owner Name**: the offer', '**Owner Name** - the offer', '- **Owner Name** - the offer', '- Owner Name'])(
    'is not a task of the owner in the text: a change after it is still found (%s)',
    (task) => {
      expect(diffOf([task, 'Due on 12 December'], [task, 'Due on 13 December'])).toEqual({ removed: ['Due on 12 December'], added: ['Due on 13 December'] });
    }
  );
});
