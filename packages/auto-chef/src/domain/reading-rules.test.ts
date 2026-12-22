import { describe, expect, it } from 'bun:test';
import type { ReadingKind } from './reading-kinds.ts';
import type { RuleFacts } from './reading-rules.ts';
import { parseReadingRules, ruleFor, ruleName } from './reading-rules.ts';

const tableOf = (rows: ReadonlyArray<string>): string =>
  ['# Reading rules', '', '| Kind | Match | Value | Why |', '|:---|:---|:---|:---|', ...rows, '', 'Text after the table.'].join('\n');

const FACTS: RuleFacts = { kind: 'mail', from: '', subject: '', folder: '', path: '', chat: '', file: '', plugin: '' };

const RULES = tableOf([
  '| mail | from | `noreply@example.com` | notifications of the ticket tool |',
  '| mail | from domain | news.example.com | newsletters |',
  '| mail | subject starts | Automatic reply: | auto-replies |',
  '| mail | folder | Newsletters | a folder of a mailbox rule |',
  '| chat | chat | Bot channel | a bot |',
  '| document | path starts | OneDrive/Archive/ | old files |',
  '| document | file type | .csv | exports |',
  '| plugin | plugin | weather | not news |',
]);

describe('the skip rules of the owner', () => {
  it('reads each row of the table, with no Markdown marks', () => {
    const rules = parseReadingRules(RULES);

    expect(rules.ok ? rules.value.map((rule) => ruleName(rule)) : rules.error.message).toEqual([
      'mail | from | noreply@example.com',
      'mail | from domain | news.example.com',
      'mail | subject starts | Automatic reply:',
      'mail | folder | Newsletters',
      'chat | chat | Bot channel',
      'document | path starts | OneDrive/Archive/',
      'document | file type | .csv',
      'plugin | plugin | weather',
    ]);
  });

  it('gives no rule for a file with no table of rules', () => {
    expect(parseReadingRules('# Reading rules\n\nNo rule yet.')).toEqual({ ok: true, value: [] });
  });

  it('skips an item only when a rule of its kind matches it, exactly or by its start, with no care for case', () => {
    const parsed = parseReadingRules(RULES);
    const rules = parsed.ok ? parsed.value : [];
    const cases: ReadonlyArray<Partial<RuleFacts>> = [
      { from: 'NoReply@Example.com' },
      { from: 'letter@news.example.com' },
      { from: 'person@example.com' },
      { subject: 'automatic reply: away' },
      { subject: 'Re: Automatic reply: away' },
      { folder: 'newsletters' },
      { kind: 'chat', chat: 'Bot channel' },
      { kind: 'chat', chat: 'Bot channel 2' },
      { kind: 'document', path: 'OneDrive/Archive/old.md' },
      { kind: 'document', path: 'OneDrive/Documents/Archive/new.md', file: 'Budget.xlsx' },
      { kind: 'document', file: 'export.CSV' },
      { kind: 'plugin', plugin: 'weather' },
      { kind: 'chat', from: 'noreply@example.com' },
    ];

    expect(cases.map((facts) => ruleFor(rules, { ...FACTS, ...facts })?.match ?? 'read')).toEqual([
      'from',
      'from domain',
      'read',
      'subject starts',
      'read',
      'folder',
      'chat',
      'read',
      'path starts',
      'read',
      'file type',
      'plugin',
      'read',
    ]);
  });

  it('refuses each wrong row with its line number and its cause', () => {
    const text = tableOf([
      '| mails | from | a@example.com | x |',
      '| chat | from | a@example.com | x |',
      '| mail | from |  | x |',
      '| mail | from | a@example.com |  |',
      '| document | path starts | / | everything |',
      '| document | file type | csv | no dot |',
      '| mail | from domain | a@example.com | an address |',
      '| mail | from domain | localhost | no dot |',
    ]);
    const parsed = parseReadingRules(text);

    expect(parsed.ok ? [] : parsed.error.message.split('; ')).toEqual([
      'reading-rules.md: line 5: the kind "mails" is not a kind (mail, group-mail, chat, channel, calendar, task, document, plugin, other)',
      'line 6: the match "from" is not a match of chat (chat, path starts)',
      'line 7: the value is empty',
      'line 8: the Why is empty: say why the owner does not want these items',
      'line 9: the value "/" skips too much: a rule cannot skip a whole kind',
      'line 10: the value "csv" skips too much: a rule cannot skip a whole kind',
      'line 11: the value "a@example.com" skips too much: a rule cannot skip a whole kind',
      'line 12: the value "localhost" skips too much: a rule cannot skip a whole kind',
    ]);
  });

  it('refuses more than 50 rules', () => {
    const text = tableOf(Array.from({ length: 51 }, (_, index) => `| mail | from | a${index}@example.com | x |`));

    expect(parseReadingRules(text)).toEqual({ ok: false, error: { message: 'reading-rules.md has 51 rules: at most 50' } });
  });

  it('accepts 50 rules', () => {
    const parsed = parseReadingRules(tableOf(Array.from({ length: 50 }, (_, index) => `| mail | from | a${index}@example.com | x |`)));

    expect(parsed.ok ? parsed.value.length : parsed.error.message).toBe(50);
  });

  it('accepts a path rule for each kind that matches by path', () => {
    const kinds: ReadonlyArray<ReadingKind> = ['group-mail', 'chat', 'channel', 'calendar', 'task', 'document', 'other'];
    const parsed = parseReadingRules(tableOf(kinds.map((kind) => `| ${kind} | path starts | Folder/Old/ | old |`)));

    expect(parsed.ok ? parsed.value.map((rule) => rule.kind) : parsed.error.message).toEqual([...kinds]);
  });

  it('reads a row with spaces before it, a row with no pipe at its start, a row with no spaces, and a divider with spaces', () => {
    const text = [
      '| Kind | Match | Value | Why |',
      '| --- | --- | --- | --- |',
      '   | mail | from | a@example.com | x |',
      'mail | from | b@example.com | y |',
      '|mail|from|c@example.com|z|',
    ].join('\n');
    const parsed = parseReadingRules(text);

    expect(parsed.ok ? parsed.value.map((rule) => `${rule.value} ${rule.why}`) : parsed.error.message).toEqual(['a@example.com x', 'b@example.com y', 'c@example.com z']);
  });

  it('finds the table only by its four column names, at any line', () => {
    expect(parseReadingRules('| Kind | Count |\n|---|---|\n| mail | 3 |')).toEqual({ ok: true, value: [] });
    expect(parseReadingRules('a | b\nno table')).toEqual({ ok: true, value: [] });
    const parsed = parseReadingRules('Intro\n| Kind | Match | Value | Why |\n|---|---|---|---|\n| mail | from | a@example.com | x |');

    expect(parsed.ok ? parsed.value.map((rule) => rule.value) : parsed.error.message).toEqual(['a@example.com']);
  });

  it('refuses a row with missing cells, a root path with spaces, and a file type that is not one dot and letters or digits', () => {
    const text = tableOf([
      '| mail |',
      '| mail | from |',
      '| mail | from | a@example.com |',
      '| document | path starts | / / | everything |',
      '| document | file type | x.csv | no dot first |',
      '| document | file type | .csv! | a mark |',
    ]);
    const parsed = parseReadingRules(text);

    expect(parsed.ok ? [] : parsed.error.message.split('; ')).toEqual([
      'reading-rules.md: line 5: the match "" is not a match of mail (from, from domain, subject starts, folder)',
      'line 6: the value is empty',
      'line 7: the Why is empty: say why the owner does not want these items',
      'line 8: the value "/ /" skips too much: a rule cannot skip a whole kind',
      'line 9: the value "x.csv" skips too much: a rule cannot skip a whole kind',
      'line 10: the value ".csv!" skips too much: a rule cannot skip a whole kind',
    ]);
  });

  it('accepts a file type with digits', () => {
    const parsed = parseReadingRules(tableOf(['| document | file type | .7z | archives |']));

    expect(parsed.ok ? parsed.value.map((rule) => rule.value) : parsed.error.message).toEqual(['.7z']);
  });

  it('compares the values of an item with no spaces at their ends, and a plugin rule skips only its plugin', () => {
    const parsed = parseReadingRules(RULES);
    const rules = parsed.ok ? parsed.value : [];

    expect(ruleFor(rules, { ...FACTS, from: '  noreply@example.com  ' })?.match).toBe('from');
    expect(ruleFor(rules, { ...FACTS, kind: 'plugin', plugin: 'tickets' })).toBeUndefined();
  });

  it('reads a table that ends at the end of the file', () => {
    const parsed = parseReadingRules('| Kind | Match | Value | Why |\n|---|---|---|---|\n| task | path starts | Planner/Old/ | closed plan |');

    expect(parsed.ok ? parsed.value : []).toEqual([{ kind: 'task', match: 'path starts', value: 'Planner/Old/', why: 'closed plan' }]);
  });
});
