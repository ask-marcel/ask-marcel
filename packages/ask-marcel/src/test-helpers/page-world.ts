import type { AgendaRow } from '../domain/agenda.ts';
import type { Item, ItemKind } from '../domain/items.ts';
import type { PlanText } from '../domain/plan-text.ts';
import type { PlanView } from '../domain/plan-view.ts';

// An invented plan for the tests of the first page: Tuesday 2026-12-08, 10:00 in Asia/Singapore.
export const TODAY = '2026-12-08';

export const itemOf = (id: number, fields: Partial<Item> = {}): Item => ({
  id,
  kind: 'action',
  state: 'open',
  title: `Item ${id}`,
  due: null,
  who: null,
  keys: {},
  links: {},
  since: '2026-12-07T02:00:00.000Z',
  updated: '2026-12-07T02:00:00.000Z',
  closed: null,
  why: null,
  ...fields,
});

const KINDS: ReadonlyArray<ItemKind> = ['action', 'task', 'waiting', 'waiting', 'decision'];
const DAYS = ['2026-12-04', TODAY, '2026-12-11', null, '2026-12-18', TODAY, '2027-01-12'] as const;

// Items of each kind and of each day, with a title of 13 words each.
export const manyItems = (count: number): ReadonlyArray<Item> =>
  Array.from({ length: count }, (_, at) =>
    itemOf(at + 1, {
      kind: KINDS[at % KINDS.length] ?? 'task',
      due: DAYS[at % DAYS.length] ?? null,
      who: `Person ${at % 11}`,
      title: `Topic ${at + 1} with some more words that say what there is to do`,
    })
  );

export const NO_TEXT: PlanText = {
  summary: '',
  needToKnow: [],
  doneSinceLastPlan: [],
  learned: [],
  fyi: [],
  rows: [],
  meetingNotes: {},
  sections: [],
  noAccessNew: null,
  cleanUp: null,
};

export const meetingOf = (eventId: string, start: string, end: string, subject: string, fields: Partial<AgendaRow> = {}): AgendaRow => ({
  eventId,
  start,
  end,
  subject,
  response: 'accepted',
  cancelled: false,
  sensitivity: 'normal',
  ...fields,
});

export const viewOf = (fields: Partial<PlanView> = {}): PlanView => ({
  now: new Date('2026-12-08T02:00:00.000Z'),
  zone: { zone: 'Asia/Singapore', source: 'profile', note: null },
  weekStart: '2026-12-07',
  made: null,
  version: '1.2.0',
  sources: [{ source: 'ask-marcel-office-sync', status: 'done' }],
  noAccess: null,
  cleanUp: { kind: 'missing' },
  receipt: null,
  items: [],
  meetings: [],
  text: NO_TEXT,
  pastDays: [],
  notes: null,
  ...fields,
});
