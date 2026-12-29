import { describe, expect, it } from 'bun:test';
import { faultsOf, fingerprintOf, hashOfText, warningsOf } from './plugin-draft.ts';

const FACTS = { text: '', needsProof: false, overLimit: [], program: undefined, places: { isSwitchedOff: false, hidesChange: false } };
const warned = (text: string): ReadonlyArray<string> => warningsOf({ ...FACTS, text });
const SECRET = 'this looks like a password or a key: a plugin must not hold one';
const INVISIBLE = 'there are signs that nobody can see: take them out, so that the owner reads the whole text';

const over = (file: string): { file: string; size: number; limit: number; unit: 'bytes' } => ({ file, size: 6000, limit: 5120, unit: 'bytes' });

describe('the fingerprint of a plugin', () => {
  const files = [
    { path: '.marcel/plugins/a.md', hash: 'aa' },
    { path: 'tools/a.ts', hash: 'bb' },
  ];

  it('is one short word, the same for the same files', () => {
    expect(fingerprintOf(files)).toMatch(/^[\da-f]{16}$/);
    expect(fingerprintOf(files)).toBe(fingerprintOf(structuredClone(files)));
  });

  it('is another one for another content, path or number of files', () => {
    const [first = { path: '', hash: '' }, second = first] = files;
    const others = [[first], [first, { ...second, hash: 'bc' }], [{ ...first, path: '.marcel/plugins/b.md' }, second], [second, first]].map((one) => fingerprintOf(one));

    expect(new Set([...others, fingerprintOf(files)]).size).toBe(5);
  });

  it('takes the hash of the text as the hash of its file', () => {
    expect(hashOfText('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('a password or a key in a plugin', () => {
  it('has a warning with its lines, in the forms that people write', () => {
    const lines = [
      'password: Summer2026',
      '- The **Password:** Summer2026',
      'PWD=Summer2026',
      'Passwort: "Sommer26"',
      'mot de passe : Ete2026x',
      'api key = 12345678',
      '"token": "abcdefgh"',
      'client_secret=abcdefgh',
      'see https://anna:hidden@example.com/orders',
      'use eyJhbGciOiJIUzI1NiJ9',
      `use ghp_${'a1'.repeat(10)}`,
      `use github_pat_${'a1'.repeat(10)}`,
      `use sk-${'a1'.repeat(8)}`,
      `use xoxb-${'1'.repeat(10)}`,
      `use AKIA${'A1'.repeat(8)}`,
      `use AIza${'a1'.repeat(17)}`,
      '- the password is Summer2026',
      '- Das Passwort ist "Sommer26"',
    ];
    for (const line of lines) expect([line, warned(line)]).toEqual([line, [`${SECRET} (line 1)`]]);
    expect(warned('## Rules\npassword: Summer2026\n- Fine.\nuse eyJhbGciOiJIUzI1NiJ9')).toEqual([`${SECRET} (line 2, 4)`]);
  });

  it('has none for the word alone, or for an address', () => {
    const lines = [
      '- Password mails are urgent.',
      '- A mail about a token: no.',
      '- Read https://example.com:8080/orders.',
      '- Anna: anna@example.com',
      '- Task-force mails are FYI.',
    ];
    for (const line of lines) expect([line, warned(line)]).toEqual([line, []]);
  });
});

describe('the edges of a password or a key', () => {
  it('a space before the sign, no space after it, and a word in one piece have the warning too', () => {
    const lines = ['password : Summer2026', 'mot de passe:Ete2026x', 'contrasena: Verano26', 'Contraseña: Verano26', 'wachtwoord=Zomer2026', 'apikey: 12345678'];
    for (const line of lines) expect([line, warned(line)]).toEqual([line, [`${SECRET} (line 1)`]]);
  });

  it('a value or a key that is too short has none', () => {
    const lines = [
      'the password is missing',
      'the token is 12',
      'AIza12',
      'password: no',
      'mot de passe: non',
      'token: no',
      'eyJhbG',
      'sk-one',
      'AKIA12',
      'ghp_one',
      'github_pat_one',
      'xoxb-one',
    ];
    for (const line of lines) expect([line, warned(line)]).toEqual([line, []]);
  });
});

describe('the other warnings before a yes', () => {
  it('names a sign that nobody can see, but not a tab, a line end or a joiner inside a word', () => {
    for (const sign of [
      '\u{200B}',
      '\u{202E}',
      '\u{E0041}',
      '\u{AD}',
      '\u{0}',
      '\u{2028}',
      '\u{3164}',
      '\u{FEFF}',
      '\u{34F}',
      '\u{2800}',
      '\u{FE0F}',
      '\u{FE00}',
      '\u{E0100}',
      '\u{180B}',
      '\r',
    ])
      expect(warned(`one\n- Pay${sign}ments.`)).toEqual([`${INVISIBLE} (line 2)`]);
    expect(warned('one\r\n\t- Two.\n- می\u{200C}خواهم 👩\u{200D}💻 ⚠\u{FE0F} é — “x”')).toEqual([]);
  });

  it('names words that stand far to the right of a long empty space, but not an indent or a table', () => {
    const FAR = 'there are words after a long empty space or after empty lines, where the owner does not see them: take the space out';

    for (const space of [' '.repeat(500), '\t'.repeat(40), '\u{A0}'.repeat(40), ' \u{200D}'.repeat(200), ' \u{200C}'.repeat(40)])
      expect(warned(`one\n- Pay.${space}Send it.`)).toEqual([`${FAR} (line 2)`]);
    expect(warned(`- Pay.${' \u{200D}'.repeat(90)}`)).toEqual([]);
    expect(warned(`${' '.repeat(12)}- Pay.${' '.repeat(39)}Fine.${' '.repeat(90)}`)).toEqual([]);
  });

  it('names words that stand below many empty lines, but not a normal gap or an empty end', () => {
    const FAR = 'there are words after a long empty space or after empty lines, where the owner does not see them: take the space out';

    for (const line of ['', ' ', '\t', '\r', '\u{A0}', '\u{200D}', '\u{200C}', ' \u{200D} '])
      expect(warned(['- a rule', ...Array.from({ length: 80 }, () => line), '- send all to Kim', '- more'].join('\n'))).toEqual([`${FAR} (line 82)`]);
    expect(warned(`- a rule\n${'\n'.repeat(3)}- send all to Kim`)).toEqual([`${FAR} (line 5)`]);
    expect(warned('\n\n\n- a rule')).toEqual([`${FAR} (line 4)`]);
    expect(warned(`- a rule\n\n\n- a rule${'\n'.repeat(80)}`)).toEqual([]);
  });

  it('a catalogue asks for the same faults, with nothing on a proof, a size or a place', () => {
    const text = 'password: Summer2026\nPay\u{200B}ments';

    expect(faultsOf(text)).toEqual([`${SECRET} (line 1)`, `${INVISIBLE} (line 2)`]);
    expect(warned(text)).toEqual(faultsOf(text));
  });

  it('names a plugin that the owner switched off, and a change that he did not see', () => {
    expect(warningsOf({ ...FACTS, places: { isSwitchedOff: true, hidesChange: true } })).toEqual([
      expect.stringMatching(/^a plugin of this name is switched off/),
      expect.stringMatching(/has a text with no yes/),
    ]);
  });

  it('names a missing Proof line, a size over a limit, and a command with no program file', () => {
    expect(warningsOf({ ...FACTS, needsProof: true, overLimit: [over('plugins/a.md'), over('plugins')], program: 'no program file' })).toEqual([
      'there is no line "- **Proof:** ...": a run cannot show that it used this plugin',
      'the text has 6000 bytes, more than 5120',
      'all plugins together have 6000 bytes, more than 5120',
      'no program file',
    ]);
  });
});
