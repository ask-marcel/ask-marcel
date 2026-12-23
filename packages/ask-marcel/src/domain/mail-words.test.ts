import { describe, expect, it } from 'bun:test';
import { lineDiff } from './learn-diff.ts';

const SIGNATURE = 'Owner Name';
const TEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].map((name) => `Point ${name}`);
// Links in mails can have the old protocol.
const PLAIN_HTTP = 'https://example.com'.replace('https', 'http');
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
    ['a bare link', ['See https://example.com/a_b/ or www.example.com.'], ['See <https://example.com/a_b/> or [www.example.com](https://www.example.com/).']],
    ['a link with no protocol', ['See example.com.'], [`See [example.com](${PLAIN_HTTP}).`]],
    ['a link with the old protocol', [`See ${PLAIN_HTTP}.`], [`See <${PLAIN_HTTP}>.`]],
    ['a link with an escaped sign', ['https://example.com/a_b'], [String.raw`[https://example.com/a\_b](https://example.com/a_b)`]],
    ['a link that has "mailto:" in it', ['https://example.com/mailto:ann'], ['<https://example.com/mailto:ann>']],
    ['a mail address in angle brackets', ['Write to ann@example.com.'], ['Write to <mailto:ann@example.com>.']],
    ['italic text in italic text', ['Read this now.'], ['*Read _this_ now.*']],
    ['a mark with no partner after bold text', ['Rates and dates** now.'], ['**Rates** and dates** now.']],
    ['a mark with no partner before bold text', ['Read **this now.'], ['Read **this **now.**']],
    ['a link in bold', ['https://example.com/rates'], ['**[https://example.com/rates](https://example.com/rates)**']],
    ['a mail address', ['Write to ann@example.com.'], ['Write to [ann@example.com](mailto:ann@example.com).']],
    ['a table with an empty head', ['| Rate | Day |', '| 5 | Monday |'], ['|  |  |', '| --- | :---: |', '| **Rate** | Day |', '| 5 | Monday |']],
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
    ['a power', 'Take 2 ** 3** now.', 'Take 2 3 now.'],
    ['a power at the start', 'Take **2 ** 3.', 'Take 2 3.'],
    ['a product', 'Take 2 * 3* now.', 'Take 2 3 now.'],
    ['a product at the start', 'Take *2 * 3.', 'Take 2 3.'],
    ['two escaped signs at the start', String.raw`Write \**net** here.`, String.raw`Write \net here.`],
    ['two escaped signs at the end', String.raw`Write **net\** here.`, String.raw`Write net\ here.`],
    ['an escaped sign at the start', String.raw`Write \*net* here.`, String.raw`Write \net here.`],
    ['an escaped sign at the end', String.raw`Write *net\* here.`, String.raw`Write net\ here.`],
    ['a folder with one sign', String.raw`Look in C:\rates.`, 'Look in C:rates.'],
    ['a part of a link', '[https://example.com/mailto:ann](https://example.com/ann)', 'https://example.com/mailto:ann'],
    ['a file name', 'See rate_2027_v1.', 'See rate2027v1.'],
    ['a file name with a sign at its end', 'See rate_2027_.', 'See rate2027.'],
    ['a footnote mark', 'The price* is net.', 'The price is net.'],
    ['a text that the owner crossed out', 'The offer is open.', 'The offer is ~~open~~.'],
    ['the address of a link', 'See [the form](https://example.com/a).', 'See [the form](https://example.com/b).'],
    ['a link that goes to another place', 'See https://example.com/a.', 'See [https://example.com/a](https://example.com/b).'],
    ['the protocol of a link', `[${PLAIN_HTTP}](${PLAIN_HTTP})`, `[${PLAIN_HTTP}](https://example.com)`],
    ['a row of a table', '| 5 | Monday |', '| 5 | Tuesday |'],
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

const signed = (lines: ReadonlyArray<string>): string => [...lines, '**Alex Martin** | Head of IT', '+00 000'].join('\n');

describe('the signature of the owner', () => {
  const TEXT = ['Hello Sam,', 'Thanks'];
  const BLOCK = ['Head of IT', '+00 000'];

  it.each([
    ['plain', 'Owner Name'],
    ['plain, with the function', 'Owner Name | Head of IT'],
    ['plain, with the function after a space', 'Owner Name Head of IT'],
    ['bold', '**Owner Name**'],
    ['bold, with the function', '**Owner Name** | Head of IT'],
    ['bold as a whole', '**Owner Name, Head of IT**'],
    ['bold in two parts', '**Owner** **Name** (Head of IT)'],
  ])('ends the text of the mail: %s', (_name, line) => {
    expect(diffOf(TEXT, [...TEXT, line, ...BLOCK])).toEqual(NO_CHANGE);
  });

  it('is no change when the draft holds it too, in another form', () => {
    expect(diffOf([...TEXT, 'Owner Name', ...BLOCK], [...TEXT, '**Owner Name**', '**Head of IT**', '+00 000'])).toEqual(NO_CHANGE);
  });

  it('is also found when its first line is given in bold, and no signature ends nothing', () => {
    expect(lineDiff('Hello', 'Hello\nOwner Name\nHead of IT', '**Owner Name**')).toEqual(NO_CHANGE);
    expect(lineDiff('Hello', 'Hello\n(a note)', '')).toEqual({ removed: [], added: ['(a note)'] });
    expect(lineDiff('Hello', 'Hello\n**\nBye', '')).toEqual({ removed: [], added: ['Bye'] });
  });

  const LOOKS_SIGNED = [
    'Alex Martin (IT): send the form',
    '**Alex Martin** (IT): send the form',
    'Alex Martin, Marie and I meet.',
    '**Alex Martin**, Marie and I meet.',
    'Alex Martin | 5 May | rates',
    '**Alex Martin** | 5 May | rates',
    '- **Alex Martin** / Marie',
    '**Alex Martin** sends the offer',
    '**Alex Martin**: the offer',
    'Alex Martin',
  ];

  it.each(LOOKS_SIGNED)('is not a line of the text that starts with the name: a change below it is found (%s)', (line) => {
    const change = { removed: ['Pay 100 EUR'], added: ['Pay 900 EUR'] };

    expect(lineDiff(`${line}\nPay 100 EUR`, signed([line, 'Pay 900 EUR']), 'Alex Martin')).toEqual(change);
    expect(lineDiff(`${line}\nPay 100 EUR`, `${line}\nPay 900 EUR`, 'Alex Martin')).toEqual(change);
    expect(lineDiff(`${line}\nPay 100 EUR\nThanks`, signed([line, 'Pay 900 EUR', 'Thanks']), 'Alex Martin')).toEqual(change);
  });

  it.each(LOOKS_SIGNED)('is not a line that the owner added or changed (%s)', (line) => {
    expect(lineDiff('Pay 100 EUR', signed(['Pay 100 EUR', line, 'Call me']), 'Alex Martin')).toEqual({ removed: [], added: [line, 'Call me'] });
    expect(lineDiff(`${line} today\nPay 100 EUR`, signed([line, 'Pay 900 EUR']), 'Alex Martin')).toEqual({
      removed: [`${line} today`, 'Pay 100 EUR'],
      added: [line, 'Pay 900 EUR'],
    });
  });

  it.each([
    ['English', ['**From:** Marie Example', '**Sent:** Monday', '**To:** Alex Martin']],
    ['French', ['De : Marie Example', 'Envoyé : lundi', 'À : Alex Martin']],
    ['German', ['Von: Marie Example', '', 'Gesendet: Montag', 'An: Alex Martin']],
    ['a divider', ['-----Original Message-----']],
    ['one line', ['On Monday, Marie Example wrote:']],
    ['one line in German', ['Am Montag schrieb Marie Example:']],
  ])('is the one above a quoted mail that holds an older signature: %s', (_name, head) => {
    const now = `${signed(['Hello', 'Bye'])}\n${signed([...head, 'Hello Alex', 'An older text'])}`;

    expect(lineDiff('Hello\nBye', now, 'Alex Martin')).toEqual(NO_CHANGE);
    expect(lineDiff('Hello\nBye', now.replace('Bye', 'Good bye'), 'Alex Martin')).toEqual({ removed: ['Bye'], added: ['Good bye'] });
  });

  it('is found when a journey in the text looks like the head of a quoted mail, also when the owner changed it', () => {
    const [before, after] = [
      ['From: Paris', 'To: Lyon', 'Day: Monday'],
      ['From: Nice', 'To: Lyon', 'Day: Monday'],
    ];

    expect(lineDiff(before.join('\n'), signed(before), 'Alex Martin')).toEqual(NO_CHANGE);
    expect(lineDiff(before.join('\n'), signed(after), 'Alex Martin')).toEqual({ removed: ['From: Paris'], added: ['From: Nice'] });
    expect(lineDiff(`Alex Martin\n${before.join('\n')}\nBye`, signed(['Alex Martin', ...before, 'Good bye']), 'Alex Martin')).toEqual({ removed: ['Bye'], added: ['Good bye'] });
  });

  it.each([
    ['a line with "from:" in it', ['Prices from: Monday', 'Room: 5', 'Day: Tuesday']],
    ['"From:" above a list', ['From: Monday', '- Room: 5', 'Day: Tuesday']],
    ['three labels with no "From:"', ['Day: Monday', 'Room: 5', 'Time: 6']],
    ['"wrote:" with text after it', ['As Ann wrote: pay 5 EUR.']],
    ['dashes before the text', ['--- Rates']],
    ['dashes after the text', ['Rates ---']],
  ])('is not a new line above a text that is no quoted mail: %s', (_name, lines) => {
    const added = ['Alex Martin, Marie and I meet.', ...lines];

    expect(lineDiff('Hello', signed(['Hello', ...added]), 'Alex Martin')).toEqual({ removed: [], added });
  });

  it('is only the last line when a new line above it starts with the name too', () => {
    expect(lineDiff('Bye', 'Bye\nAlex Martin, Marie and I meet.\nAlex Martin', 'Alex Martin')).toEqual({ removed: [], added: ['Alex Martin, Marie and I meet.'] });
  });

  it('is not a line with the name in bold and a sentence after it, or a point of a list that lost its number', () => {
    const line = '**Alex Martin** sends the offer (net).';

    expect(lineDiff('Hello', `Hello\n${line}`, 'Alex Martin')).toEqual({ removed: [], added: [line] });
    expect(lineDiff('1. Rates\n2. Alex Martin, dates', 'Rates\nAlex Martin, dates', 'Alex Martin')).toEqual(NO_CHANGE);
  });

  it('is not a new line above a journey of the draft, or above one line that starts with "From:"', () => {
    const added = 'Alex Martin, Marie and I meet.';
    const journey = ['From: Paris', 'To: Lyon', 'Day: Monday'];

    expect(lineDiff(journey.join('\n'), signed([added, ...journey]), 'Alex Martin')).toEqual({ removed: [], added: [added] });
    expect(lineDiff('Bye', signed([added, 'From: Monday', 'Bye']), 'Alex Martin')).toEqual({ removed: [], added: [added, 'From: Monday'] });
    expect(lineDiff('Bye', signed([added, 'From: Monday', 'Room: 5', 'Bye']), 'Alex Martin')).toEqual({ removed: [], added: [added, 'From: Monday', 'Room: 5'] });
  });

  it('is found when an appointment in the text looks like the head of a quoted mail, or when text stands below it', () => {
    expect(lineDiff('From: Monday', signed(['From: Monday', 'Room: 5']), 'Alex Martin')).toEqual({ removed: [], added: ['Room: 5'] });
    expect(lineDiff('Hello', `${signed(['Hello'])}\nThis mail is confidential.`, 'Alex Martin')).toEqual(NO_CHANGE);
  });
});
