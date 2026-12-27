import { describe, expect, it } from 'bun:test';
import { failedLines, isPlanBehind, withFailedSources } from '../domain/failed-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { failedSources, keepTold } from './failed-sources.ts';
import type { FolderEntry } from './ports/files.ts';

// Microsoft can send only a part of a list of changes. The sync tool files what came, takes nothing as deleted and asks again in each
// run. The plan must say it, or it looks complete. The message is the one of ask-marcel-office-sync (`page-twice.ts`).
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [FIRST, SECOND, THIRD] = ['2026-12-01T07:00:00.000Z', '2026-12-01T08:00:00.000Z', '2026-12-01T09:00:00.000Z'];
const CUT = 'Microsoft gave the same page of the list two times, so only a part was read. Nothing was taken as deleted for that, and the next run asks again';
const ONLY = 'Microsoft sent only a part of the list. Ask Marcel tries again by itself.';

type Row = { readonly kind: string; readonly source: string; readonly item: string; readonly message?: string };
const lineOf = ({ kind, source, item, message = CUT }: Row): string =>
  JSON.stringify({ version: 1, source_kind: kind, source, list: 'failed', place: null, day: null, item, kind: 'unknown', message });

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: FIRST });
const SITE_STATE = JSON.stringify({ version: 1, source: { kind: 'site', id: 'x', name: 'Garden' }, drives: { a: { name: 'Documents' }, b: { name: 'Pictures' } } });
const newStore = (): FilesFake =>
  createFilesFake({
    entries: { [STORE]: [folder('_runs'), folder('SharePoint sites')], [`${STORE}/SharePoint sites`]: [folder('Garden')] },
    texts: { [`${STORE}/SharePoint sites/Garden/.sync-state.json`]: SITE_STATE },
  });

// One update with these rows, then the plan.
type Told = { readonly lines: ReadonlyArray<string>; readonly digest: string; readonly isPlanDue: boolean };
const update = async (files: FilesFake, at: string, rows: ReadonlyArray<Row>): Promise<Told> => {
  await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at }));
  await files.writeText(`${STORE}/_runs/${at.replaceAll(':', '-')}/problems.jsonl`, rows.map((row) => lineOf(row)).join('\n'));
  const state = await failedSources(files, HOME, STORE, { startedAt: at, cursor: FIRST });
  if (state === undefined) throw new Error('no state');
  const told = { lines: failedLines(state, 'UTC'), digest: withFailedSources('# T\n\nend', state, new Date(at), false), isPlanDue: isPlanBehind(state, new Date(at)) };
  await keepTold(files, HOME, state, new Date(at));
  return told;
};

const CALENDAR = { kind: 'calendar', source: 'Calendar', item: 'Calendar' };

describe('a list that Microsoft sent only in part', () => {
  it.each([
    [CALENDAR, 'Calendar, part of it'],
    [{ kind: 'mailbox', source: 'Mailbox', item: 'folder Inbox' }, 'Mailbox, folder Inbox'],
    [{ kind: 'team', source: 'General', item: 'General' }, 'General, channel General'],
    [{ kind: 'site', source: 'Garden', item: 'Documents' }, 'Garden, library Documents'],
  ])('has a line in the plan: %o', async (row, name) => {
    const files = newStore();
    await update(files, FIRST, []);
    const told = await update(files, SECOND, [row]);

    expect(told.lines).toEqual([`- **Not updated: ${name}**, since 2026-12-01 08:00. Reason: ${ONLY}`]);
    expect(told.isPlanDue).toBe(true);
  });

  it('keeps the line while the rest does not come, and loses it with the update that brings it', async () => {
    const files = newStore();
    await update(files, FIRST, [CALENDAR]);
    const still = await update(files, SECOND, [CALENDAR]);
    const whole = await update(files, THIRD, []);

    expect(still.lines).toHaveLength(1);
    expect(still.isPlanDue).toBe(false);
    expect(whole.lines).toEqual([]);
    expect(whole.digest).toContain('- Calendar, part of it does not fail any more.');
    expect(whole.isPlanDue).toBe(true);
  });

  it('has no line when only the files of one item came in part', async () => {
    const message = 'Microsoft gave the same page of the list two times, so the rest of the list is not known';

    expect(await update(newStore(), FIRST, [{ ...CALENDAR, item: 'Stand-up', message }])).toMatchObject({ lines: [] });
  });
});
