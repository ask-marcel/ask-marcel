import { describe, expect, it } from 'bun:test';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { INDEX, KIM, mail, NOW, OWNER, peopleIn, refreshOn, ROBIN_MAIL, runsOf } from '../test-helpers/mail-lines.ts';
import { FILE, STATE } from '../test-helpers/table-world.ts';

const listOf = async (...lines: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
  const { files } = await refreshOn(lines);
  return peopleIn(files);
};

describe('the list of people, counted from the mail', () => {
  it('names the persons that the owner writes with, the one with the most days first', async () => {
    const { files, result } = await refreshOn([
      mail({ day: '2026-12-01', from: OWNER, to: [KIM] }),
      mail({ day: '2026-12-01', from: OWNER, to: [KIM] }),
      mail({ day: '2026-12-01', from: OWNER, to: [ROBIN_MAIL] }),
      mail({ day: '2026-12-02', from: ROBIN_MAIL, to: [OWNER] }),
    ]);

    expect(result).toMatchObject({ ok: true, value: { file: FILE, people: 2, added: 2, left: 0, counted: true } });
    expect((files.written[FILE] ?? '').split('\n').slice(-3, -1)).toEqual([
      '| 1 | Robin Example | robin@northwind.example |  |  |  |  |  | mail | yes |',
      '| 2 | Kim Sample | kim@contoso.example |  |  |  |  |  | mail | yes |',
    ]);
  });

  it('of two persons with as many days, the one of the newest day is first', async () => {
    expect(await listOf(mail({ day: '2026-12-01', from: OWNER, to: [KIM] }), mail({ day: '2026-12-02', from: OWNER, to: [ROBIN_MAIL] }))).toEqual([ROBIN_MAIL[1], KIM[1]]);
  });

  it('a colleague comes in without a mail of the owner, a person of another company does not', async () => {
    const lines = [mail({ from: KIM, to: [OWNER, ROBIN_MAIL] }), mail({ from: ROBIN_MAIL, to: [OWNER] })];

    expect(await listOf(...lines, mail({ day: '2026-06-01', from: OWNER, to: [['Old', 'old@fabrikam.example']] }))).toEqual([KIM[1]]);
    expect(await listOf(...lines, mail({ from: OWNER, cc: [ROBIN_MAIL] }))).toEqual([KIM[1], ROBIN_MAIL[1]]);
  });

  it('counts the last 90 days', async () => {
    expect(await listOf(mail({ day: '2026-09-18', from: OWNER, to: [KIM] }), mail({ day: '2026-09-17', from: OWNER, to: [ROBIN_MAIL] }))).toEqual([KIM[1]]);
  });

  it('does not count a mail with more than 10 people', async () => {
    const others = Array.from({ length: 9 }, (_, at): readonly [string, string] => [`Person ${at}`, `p${at}@contoso.example`]);

    expect(await listOf(mail({ from: OWNER, to: others }))).toHaveLength(9);
    expect(await listOf(mail({ from: OWNER, to: others, cc: [KIM] }))).toEqual([]);
  });

  it.each([
    ['a draft', mail({ from: OWNER, to: [KIM], direction: 'draft' })],
    ['junk', mail({ from: KIM, to: [OWNER], role: 'junk' })],
    ['a mail through a mailing list, that does not name the owner', mail({ from: KIM, to: [['All', 'all@contoso.example']] })],
    ['a line that is no mail', '{ not json'],
    ['a mail with a direction that is not known', mail({ from: OWNER, to: [KIM], direction: 'other' })],
    ['a person with a text around the address', mail({ from: OWNER, to: [['Kim', '<kim@contoso.example>']] })],
    ['a person whose address is no mail address', mail({ from: OWNER, to: [['Kim', '/o=exchange/cn=kim']] })],
  ])('does not count %s', async (_name, line) => {
    expect(await listOf(mail({ day: '2026-06-01', from: OWNER, to: [KIM] }), line)).toEqual([]);
  });

  it.each([
    'no-reply',
    'noreply',
    'do_not.reply',
    'jira-noreply',
    'newsletter',
    'notifications',
    'alerts+42',
    'mailer-daemon',
    'postmaster',
    'bounces.7',
    'bounce',
    'newsletters',
    'news',
    'notification',
    'notify',
    'alert',
    'digest',
    'reply+ab12',
    'replies',
    'unsubscribe',
    'unsub-771',
    'helpdesk+id778',
    'servicedesk',
    'support',
    'ticket',
    'tickets-7',
    'bounces-12',
    'newsletter-de',
    'news-letter',
    'notifications-jira',
    'calendar-notification',
    'jira.notifications',
    'shop-newsletters',
    'shop-bounce',
    'shop.bounces',
    'shop_unsubscribe',
    'auto-confirm',
    'auto-reply',
  ])('does not count the robot %s, also when the owner answered it', async (name) => {
    expect(await listOf(mail({ from: OWNER, to: [['A name', `${name}@contoso.example`], KIM] }))).toEqual([KIM[1]]);
  });

  it.each(['anne-marie.alerte', 'jo.support', 'newsome', 'kim+work'])('counts the person %s', async (name) => {
    expect(await listOf(mail({ from: OWNER, to: [['A name', `${name}@contoso.example`]] }))).toEqual([`${name}@contoso.example`]);
  });

  it('takes the name of the sender, and spaces before a name do not count', async () => {
    const { files } = await refreshOn([
      mail({ day: '2026-06-01', from: OWNER, to: [KIM] }),
      mail({ from: KIM, to: [OWNER] }),
      mail({ from: OWNER, to: [[`   ${'y'.repeat(80)}`, ROBIN_MAIL[1]]] }),
    ]);

    expect(files.written[FILE]).toContain('| Kim Sample | kim@contoso.example |');
    expect(files.written[FILE]).toContain(`| ${'y'.repeat(80)} | ${ROBIN_MAIL[1]} |`);
  });

  it('counts the people with no mail address for the limit of 10', async () => {
    const others = Array.from({ length: 7 }, (_, at): readonly [string, string] => [`Person ${at}`, `p${at}@contoso.example`]);
    const nameless = [1, 2, 3].map((at): readonly [string, string] => [`Old ${at}`, `/o=exchange/cn=${at}`]);

    const two = nameless.slice(1);
    expect(await listOf(mail({ from: OWNER, to: others, cc: two }))).toHaveLength(7);
    expect(await listOf(mail({ from: OWNER, to: others, cc: nameless }))).toEqual([]);
  });

  it('cuts a long name, and takes out the signs that nobody sees', async () => {
    const name = `Kim\u{202E}\u{200B}\n\u{7} Sample ${'x'.repeat(30_000)}`;
    const { files } = await refreshOn([mail({ from: OWNER, to: [[name, KIM[1]]] })]);

    expect(files.written[FILE]).toContain(`| Kim Sample ${'x'.repeat(69)} | ${KIM[1]} |`);
  });

  it.each([`${'k'.repeat(250)}@contoso.example`, 'kim\u{202E}@contoso.example', 'kim@contoso.example (work)', 'Kim kim@contoso.example'])(
    'does not count an address that is none: %s',
    async (address) => {
      expect(await listOf(mail({ from: OWNER, to: [['Kim', address]] }))).toEqual([]);
    }
  );

  it('does not count another address of the owner, and knows an address in capital letters', async () => {
    const other: readonly [string, string] = ['Alex Owner', 'alex@fabrikam.example'];

    expect(await listOf(mail({ from: OWNER, to: [['Kim', 'KIM@Contoso.example'], other] }), mail({ from: other, to: [KIM, OWNER] }))).toEqual([KIM[1]]);
  });

  it('takes the newest name, and never an address as a name', async () => {
    const { files } = await refreshOn([
      mail({ day: '2026-12-03', from: OWNER, to: [['kim@contoso.example', 'Kim@contoso.example']] }),
      mail({ day: '2026-12-02', from: OWNER, to: [KIM] }),
      mail({ day: '2026-12-01', from: OWNER, to: [['K. Old', 'kim@contoso.example']] }),
    ]);

    expect(files.written[FILE]).toContain('| Kim Sample | kim@contoso.example |');
  });
});

describe('the count of the people', () => {
  it('stops when a file cannot be read, and changes nothing', async () => {
    for (const path of [INDEX, FILE, STATE]) {
      const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [KIM] }) }, failReadAt: [path] });

      expect(await runsOf(files)).toMatchObject({ ok: false, error: { step: 'people', cause: 'read-failed' } });
      expect(files.written).toEqual({});
    }
  });

  it('tells when the list cannot be written', async () => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [KIM] }) }, failWriteAt: [FILE] });

    expect(await runsOf(files)).toMatchObject({ ok: false, error: { step: 'people', cause: 'write-failed' } });
  });

  it('writes counts in the log, and no person', async () => {
    const logger = createLoggerFake();
    const files: FilesFake = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [KIM] }) } });
    await runsOf(files, NOW, logger);

    expect(JSON.stringify(logger.calls)).not.toContain('Kim');
    expect(logger.calls).toMatchObject([{ level: 'info', event: 'people.counted', meta: { people: 1, added: 1, left: 0, counted: true } }]);
  });
});
