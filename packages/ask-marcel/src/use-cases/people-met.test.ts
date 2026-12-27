import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { INDEX, KIM, mail, NOW, OWNER, peopleIn, ROBIN_MAIL, runsOf, STORE } from '../test-helpers/mail-lines.ts';

// The people of the meetings and the chats, in the lines of the sync tool.
const MEETINGS = `${STORE}/Calendar/_meta/people.jsonl`;
const CHATS = `${STORE}/Chats/_meta/people.jsonl`;
const JANE: Named = ['Jane Doe', 'jane@contoso.example'];
const TO_KIM = mail({ from: OWNER, to: [KIM] });

const person = ([name, email]: Named): Readonly<Record<string, string>> => ({ name, email });
const many = (count: number): ReadonlyArray<Named> => Array.from({ length: count }, (_, at): Named => [`P${at}`, `p${at}@contoso.example`]);

const meeting = (change: Readonly<Record<string, unknown>> = {}, attendees: ReadonlyArray<Named> = [OWNER, ROBIN_MAIL]): string =>
  JSON.stringify({
    event_id: 'e1',
    series_id: null,
    series: false,
    start: '2026-12-14T09:00:00Z',
    cancelled: false,
    response: 'accepted',
    organizer: person(JANE),
    attendees: attendees.map((one) => person(one)),
    ...change,
  });
const chat = (members: ReadonlyArray<Named>, change: Readonly<Record<string, unknown>> = {}): string =>
  JSON.stringify({
    chat_id: 'c1',
    kind: 'group',
    folder: 'Budget',
    last_message: '2026-12-15T09:00:00Z',
    days: ['2026-12-14', '2026-12-15'],
    members: members.map((one) => person(one)),
    ...change,
  });

const listed = async (texts: Readonly<Record<string, string>>, mails = TO_KIM, now = NOW): Promise<ReadonlyArray<string>> => {
  const files = createFilesFake({ texts: { [INDEX]: mails, ...texts } });
  expect(await runsOf(files, now)).toMatchObject({ ok: true, value: { counted: true } });
  return peopleIn(files);
};
const sorted = async (...of: Parameters<typeof listed>): Promise<ReadonlyArray<string>> => {
  const people = await listed(...of);
  return people.toSorted((one, other) => one.localeCompare(other));
};

describe('the people of a meeting', () => {
  it('come in, also from another company, because the owner met them', async () => {
    expect(await listed({ [MEETINGS]: meeting() })).toEqual([JANE[1], ROBIN_MAIL[1], KIM[1]]);
  });

  it.each([
    ['is cancelled', { cancelled: true }],
    ['the owner declined', { response: 'declined' }],
    ['the owner did not answer', { response: 'none' }],
    ['the owner said only perhaps', { response: 'tentativelyAccepted' }],
    ['is not yet', { start: '2026-12-17T08:00:01Z' }],
    ['has no day', { start: '' }],
    ['has no id', { event_id: '' }],
  ])('do not count when it %s', async (_what, change) => {
    expect(await listed({ [MEETINGS]: meeting(change) })).toEqual([KIM[1]]);
  });

  it('count up to 10 people, and a person with no address is one of them', async () => {
    const nine = [OWNER, ...many(8)];

    expect(await listed({ [MEETINGS]: meeting({}, nine) })).toHaveLength(10);
    expect(await listed({ [MEETINGS]: meeting({}, [...nine, ['Li', '']]) })).toEqual([KIM[1]]);
  });

  it('count by the last line of the meeting', async () => {
    expect(await listed({ [MEETINGS]: [meeting(), meeting({ cancelled: true }), 'broken {'].join('\n') })).toEqual([KIM[1]]);
  });

  it('a series counts on its first day only when this day has no line', async () => {
    const series = meeting({ event_id: 's1', series: true });
    const date = (day: string): string => meeting({ event_id: 'd1', series_id: 's1', start: `${day}T09:00:00Z`, response: 'declined' });

    expect(await listed({ [MEETINGS]: series })).toHaveLength(3);
    expect(await listed({ [MEETINGS]: [series, date('2026-12-14')].join('\n') })).toEqual([KIM[1]]);
    expect(await listed({ [MEETINGS]: [series, date('2026-12-07')].join('\n') })).toHaveLength(3);
  });

  it('the owner is no person, also with an address that is in no mail', async () => {
    const own: Named = ['Alex Owner', 'alex.owner@contoso.example'];
    const lines = [meeting({ event_id: 'e2', response: 'organizer', organizer: person(own) }, [KIM]), meeting({}, [own])].join('\n');

    expect(await sorted({ [MEETINGS]: lines })).toEqual([JANE[1], KIM[1]]);
  });

  it('with no organizer and no list has nobody', async () => {
    expect(await listed({ [MEETINGS]: meeting({ organizer: null, attendees: 7 }) })).toEqual([KIM[1]]);
  });
});

describe('the people of a chat', () => {
  it('count on each day of the chat', async () => {
    expect(await listed({ [CHATS]: chat([JANE]) })).toEqual([JANE[1], KIM[1]]);
  });

  it('from another company come in only with a mail or a meeting: the chat does not say who wrote', async () => {
    expect(await listed({ [CHATS]: chat([ROBIN_MAIL]) })).toEqual([KIM[1]]);
    const mails = [TO_KIM, mail({ from: OWNER, to: [ROBIN_MAIL] })].join('\n');
    expect(await listed({ [CHATS]: chat([ROBIN_MAIL]) }, mails)).toEqual([ROBIN_MAIL[1], KIM[1]]);
  });

  it('count up to 9 beside the owner', async () => {
    const nine = many(9);
    const ten: ReadonlyArray<Named> = [...nine, ['Li', '']];

    expect(await listed({ [CHATS]: chat(nine) })).toHaveLength(10);
    expect(await listed({ [CHATS]: chat(ten) })).toEqual([KIM[1]]);
  });

  it('a line that is not in order has nobody, and the last line of a chat counts', async () => {
    const lines = [chat([JANE], { chat_id: '' }), chat([JANE], { chat_id: 'c2', days: 'x' }), chat([JANE], { chat_id: 'c3', days: [7, ''] }), chat([JANE]), chat([])];

    expect(await listed({ [CHATS]: lines.join('\n') })).toEqual([KIM[1]]);
  });

  it('90 days ago and more is over', async () => {
    expect(await listed({ [CHATS]: chat([JANE]) }, TO_KIM, '2027-03-16T08:00:00Z')).toEqual([]);
  });
});

it.each([MEETINGS, CHATS])('stops when %s cannot be read, and changes nothing', async (path) => {
  const files = createFilesFake({ texts: { [INDEX]: TO_KIM }, failReadAt: [path] });

  expect(await runsOf(files)).toMatchObject({ ok: false, error: { step: 'people', cause: 'read-failed' } });
  expect(files.written).toEqual({});
});
