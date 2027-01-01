import { expect, it } from 'bun:test';
import { rescueItems } from './rescued-items.ts';

// Two different items with one number: the older one gets a new number, and the draft and the task stay with the newer one.
const itemWith = (updated: string, title: string, keys: object, links: object): object => ({
  id: 1,
  kind: 'action',
  state: 'open',
  title,
  due: null,
  who: null,
  keys,
  links,
  since: '2026-12-01T08:00:00Z',
  updated,
  closed: null,
  why: null,
});
const rescued = (newer: readonly [object, object], older: readonly [object, object]): unknown => {
  const items = [itemWith('2026-12-02T08:00:00Z', 'Old piece', ...older), itemWith('2026-12-08T08:00:00Z', 'Reply', ...newer)];
  return rescueItems(JSON.stringify({ nextId: 2, items })).items.map(({ id, title, keys, links }) => ({ id, title, keys, links }));
};

it('the item with the new number loses the draft and the task that the other one names, and keeps where it comes from', () => {
  const [keys, links] = [
    { thread: 'th-1', draft: 'dr-1', task: 'ta-1' },
    { draft: 'https://mail.example/1', context: 'context/a.md' },
  ];

  expect(rescued([keys, links], [keys, links])).toEqual([
    { id: 1, title: 'Reply', keys, links },
    { id: 2, title: 'Old piece', keys: { thread: 'th-1' }, links: { context: 'context/a.md' } },
  ]);
});

it('of three items, none shares a draft with another one, also not the two older ones', () => {
  const items = [
    itemWith('2026-12-08T08:00:00Z', 'A', { draft: 'dr-a' }, { draft: 'https://mail.example/a' }),
    itemWith('2026-12-07T08:00:00Z', 'B', { draft: 'dr-b', task: 'ta-b' }, { draft: 'https://mail.example/b' }),
    itemWith('2026-12-06T08:00:00Z', 'C', { draft: 'dr-b', task: 'ta-c' }, { draft: 'https://mail.example/b' }),
  ];

  expect(rescueItems(JSON.stringify({ nextId: 2, items })).items.map(({ title, keys, links }) => ({ title, keys, links }))).toEqual([
    { title: 'A', keys: { draft: 'dr-a' }, links: { draft: 'https://mail.example/a' } },
    { title: 'B', keys: { draft: 'dr-b', task: 'ta-b' }, links: { draft: 'https://mail.example/b' } },
    { title: 'C', keys: { task: 'ta-c' }, links: {} },
  ]);
});

it('the link goes with its draft when it has another form, and the draft goes with the same link', () => {
  const context = 'context/a.md';
  const newer = [{ draft: 'dr-1' }, { draft: 'https://mail.example/1' }] as const;
  const afterwards = (older: readonly [object, object]): unknown => rescued(newer, older);

  expect(afterwards([{ draft: 'dr-1' }, { draft: 'https://mail.example/1?new', context }])).toContainEqual({ id: 2, title: 'Old piece', keys: {}, links: { context } });
  expect(afterwards([{ thread: 'th-1' }, { draft: 'https://mail.example/1', context }])).toContainEqual({
    id: 2,
    title: 'Old piece',
    keys: { thread: 'th-1' },
    links: { context },
  });
});

it('a draft or a task of its own stays with it', () => {
  const own = [{ draft: 'dr-2', task: 'ta-2' }, { draft: 'https://mail.example/2' }] as const;

  expect(rescued([{ draft: 'dr-1', task: 'ta-1' }, { draft: 'https://mail.example/1' }], own)).toContainEqual({ id: 2, title: 'Old piece', keys: own[0], links: own[1] });
});
