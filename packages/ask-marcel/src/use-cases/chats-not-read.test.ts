import { describe, expect, it } from 'bun:test';
import { isPlanBehind, withFailedSources } from '../domain/failed-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { closeChatGap, failedSources, keepTold } from './failed-sources.ts';
import type { FolderEntry } from './ports/files.ts';

// Chats that failed, and that then refuse the owner, or that the owner left: no update read them, so they do not work again.
const [HOME, STORE, CHATS] = ['work/.marcel', 'work/.marcel/store', 'work/.marcel/store/Chats/.sync-state.json'];
const UNREAD = 'its messages could not be read: TooManyRequests: over the limit';
const START = '2026-12-01T07:00:00.000Z';
const GAP = `- The chats work again. Read their messages after ${START} in the day notes of \`Chats/\`, not only those after \`since\`.`;

const row = (item: string, list: string, message: string, kind = 'chats'): string =>
  JSON.stringify({
    version: 1,
    source_kind: kind,
    source: kind === 'chats' ? 'Chats' : 'Garden',
    list,
    place: list === 'no-access' ? item : null,
    day: null,
    item,
    kind: 'unknown',
    message,
    message_id: null,
    url: null,
  });
const failed = (chat: string): string => row(chat, 'failed', UNREAD);
const refused = (chat: string): string => row(chat, 'no-access', 'no access');
const ALL_FAILED = row('Chats', 'failed', 'failed at sync: TooManyRequests: over the limit');

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: START });
type Kept = { readonly chats: ReadonlyArray<string>; readonly unread?: ReadonlyArray<string>; readonly reason?: string };
const TWO: Kept = { chats: ['Budget', 'Lunch'] };
type Look = { readonly tells: ReadonlyArray<string>; readonly isPlanDue: boolean };
type Store = { readonly files: FilesFake; readonly update: (hour: number, rows: ReadonlyArray<string>, kept?: Kept) => Promise<Look> };

// One update at an hour, the change gate, the plan when it is due, and the close.
const newStore = (): Store => {
  const files = createFilesFake({ entries: { [STORE]: [folder('Chats')], [`${STORE}/_runs`]: [] } });
  const update: Store['update'] = async (hour, rows, { chats, unread = [], reason = UNREAD } = TWO) => {
    const at = `2026-12-01T${String(hour).padStart(2, '0')}:00:00.000Z`;
    const retry = Object.fromEntries(unread.map((name) => [name, { attempts: 1, version: 'x', name, reason }]));
    const state = { version: 1, source: { kind: 'chats', id: 'chats', name: 'Chats' }, chats: Object.fromEntries(chats.map((name) => [name, { name }])), retry };
    await files.writeText(CHATS, JSON.stringify(state));
    await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at }));
    if (rows.length > 0) await files.writeText(`${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`, rows.join('\n'));
    const found = await failedSources(files, HOME, STORE, { startedAt: at, cursor: START });
    if (found === undefined) throw new Error('no state');
    const isPlanDue = isPlanBehind(found, new Date(at));
    if (isPlanDue) await keepTold(files, HOME, found, new Date(at));
    await closeChatGap(files, HOME, at);
    const digest = withFailedSources('# T\n\nend', found, new Date(at), false);
    return { tells: digest.split('\n').filter((line) => line.includes('again') || line.includes('any more')), isPlanDue };
  };
  return { files, update };
};
const NOTHING: Look = { tells: [], isPlanDue: false };
const ONE: Kept = { chats: ['Budget'] };

describe('the chats after all of them failed', () => {
  it.each([
    ['refuse the owner', [ALL_FAILED], [refused('Budget'), refused('Lunch')], undefined],
    ['refuse, and there is one chat', [failed('Budget')], [refused('Budget')], ONE],
    ['refuse, and the store has the notes of none', [ALL_FAILED], [refused('Budget')], { chats: [] }],
  ])('do not work again when all of them %s', async (_, first, next, kept) => {
    const { update } = newStore();
    await update(7, [], kept);
    expect(await update(8, first, kept)).toMatchObject({ isPlanDue: true });

    expect(await update(9, next, kept)).toEqual(NOTHING);
    expect(await update(10, next, kept)).toEqual(NOTHING);
  });

  it('do not work again when one refuses and one fails, or when the owner left the only one', async () => {
    const mixed = newStore();
    await mixed.update(7, []);
    await mixed.update(8, [ALL_FAILED]);
    expect(await mixed.update(9, [refused('Budget'), failed('Lunch')], { chats: ['Budget', 'Lunch'], unread: ['Lunch'] })).toEqual({ tells: [], isPlanDue: true });

    const left = newStore();
    await left.update(7, [], ONE);
    await left.update(8, [failed('Budget')], { ...ONE, unread: ['Budget'] });
    expect(await left.update(9, [], { ...ONE, unread: ['Budget'] })).toEqual(NOTHING);
  });

  it('work again when one of them does, and a run reads them from the time before the failure, one time', async () => {
    const { update } = newStore();
    await update(7, []);
    await update(8, [ALL_FAILED]);
    await update(9, [refused('Budget'), refused('Lunch')]);

    expect(await update(10, [refused('Budget')])).toEqual({ tells: [GAP], isPlanDue: true });
    expect(await update(11, [refused('Budget')])).toEqual(NOTHING);
  });

  it('keep the time before the failure when they fail again after they refused', async () => {
    const { update } = newStore();
    await update(7, []);
    await update(8, [ALL_FAILED]);
    await update(9, [refused('Budget'), refused('Lunch')]);
    await update(10, [ALL_FAILED]);

    expect(await update(11, [])).toEqual({ tells: ['- Chats does not fail any more.', GAP], isPlanDue: true });
  });

  it('work again while another source fails', async () => {
    const { update } = newStore();
    await update(7, [], { chats: [] });
    await update(8, [ALL_FAILED], { chats: [] });

    const { tells } = await update(9, [row('General', 'failed', 'its posts could not be listed: TooManyRequests', 'team')], { chats: [] });
    expect(tells).toEqual(['- Chats does not fail any more.', GAP]);
  });
});

describe('a chat that failed and that the owner then left', () => {
  const failing: Kept = { chats: ['Budget', 'Lunch'], unread: ['Budget'] };

  it('does not "work again", and makes no plan', async () => {
    const { update } = newStore();
    await update(7, []);
    await update(8, [failed('Budget')], failing);

    expect(await update(9, [], failing)).toEqual(NOTHING);
    expect(await update(10, [], failing)).toEqual(NOTHING);
  });

  it('is not one that works again, whose file only failed', async () => {
    const { update } = newStore();
    await update(7, []);
    await update(8, [failed('Budget')], failing);

    expect(await update(9, [], { ...failing, reason: 'plan.xlsx: transient: no answer' })).toEqual({ tells: ['- Chats, chat Budget does not fail any more.'], isPlanDue: true });
  });

  it('is named in one plan only while it still fails', async () => {
    const { update } = newStore();
    await update(7, []);
    expect(await update(8, [failed('Budget')], failing)).toMatchObject({ isPlanDue: true });

    expect(await update(9, [failed('Budget')], failing)).toMatchObject({ isPlanDue: false });
  });
});
