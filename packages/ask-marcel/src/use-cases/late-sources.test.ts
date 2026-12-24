import { describe, expect, it } from 'bun:test';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME } from '../test-helpers/late-world.ts';

// The set-up was on 1 December. A source of it that comes some days later is no silent baseline: what changed from two days
// before the set-up on is news, and what is older is counted, but only when that is sure.
const SINCE = '2026-12-01';
const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03'];
const [OLD, NEW] = ['2026-10-01T00:00:00Z', '2026-12-02T10:00:00Z'];

const missing = (kind: string, name: string, more: object = {}): object => ({ kind, name, since: SINCE, reason: 'failed at list: HTTP 429', ...more });
const added = (path: string, when: string | null, text?: string): Written => ({ path, row: { when }, ...(text !== undefined && { text }) });
const updated = (path: string, when: string | null): Written => ({ path, row: { kind: 'updated', when } });
const noteOf = (...lines: ReadonlyArray<string>): string => ['---', 'title: "A note"', ...lines, '---', '', 'The text.', ''].join('\n');

// The store after the set-up, with one closed run on 1 December.
const worldOf = async (chosen: string, notes: ReadonlyArray<Written> = []): Promise<LateWorld> => {
  const world = createLateWorld();
  // A store with no mail yet still has a folder of a source.
  await world.sync('2026-12-01T07:00:00.000Z', { chosen, notes: [added('To Do/Home/undated/task.md', OLD), ...notes], mails: [] });
  await world.run('2026-12-01');
  return world;
};
const NONE_MISSING = chosenOf([]);
const marked = ({ changes }: Ran): ReadonlyArray<string> => changes.flatMap(({ path = '', maybeOlder }) => (maybeOlder === true ? path : []));
const sorted = (paths: ReadonlyArray<string>): ReadonlyArray<string> => paths.toSorted((left, right) => left.localeCompare(right));
const everyPlan = (more: object): string => chosenOf([], [missing('plan', 'every plan', { of: [{ name: 'North', ...more }] })]);
const at = (name: string): string => `SharePoint sites/Offers/Documents/${name}.md`;
const olderLine = ({ digest }: Ran): string | undefined => digest.split('\n').find((line) => line.startsWith('- Older items'));

describe('a source of the first copy that comes later than the others', () => {
  it('its last days are news and its older items are counted, until the run after it came is closed', async () => {
    const sources = [missing('calendar', 'Calendar'), missing('chats', 'Chats'), missing('team', 'Sales', { parts: [{ name: 'Deals' }] }), missing('group', 'North')];
    const world = await worldOf(chosenOf(sources), [added('Teams/Sales/General/2026-10-01/plan.md', OLD)]);
    const came = [
      added('Calendar/2026-12-09/review.md', '2026-11-29T00:00:00Z'),
      added('Calendar/2026-12-09/weekly.md', '2026-11-28T23:59:59Z'),
      added('Chats/Sam/2026-11-28.md', '2026-11-28T09:00:00Z'),
      added('Chats/Sam/2026-11-29.md', '2026-11-29T09:00:00Z'),
      added('Teams/Sales/Deals/2026-10-01/offer.md', OLD),
      // This channel was in the store before: each change of it is news.
      updated('Teams/Sales/General/2026-10-01/plan.md', OLD),
      added('Teams/Sales/General/2026-10-02/second.md', OLD),
      added('Group inboxes/North/threads/a/new.md', NEW),
      added('Group inboxes/North/threads/b/old.md', OLD),
    ];

    const open = await world.run('2026-12-04', { chosen: NONE_MISSING, notes: came }, false);
    const again = await world.run('2026-12-05');
    const later = await world.run('2026-12-06', { notes: [added('Calendar/2026-12-10/old.md', OLD)] });

    const news = [
      'Calendar/2026-12-09/review.md',
      'Chats/Sam/2026-11-29.md',
      'Group inboxes/North/threads/a/new.md',
      'Teams/Sales/General/2026-10-01/plan.md',
      'Teams/Sales/General/2026-10-02/second.md',
    ];
    expect([sorted(open.paths), sorted(again.paths), marked(open)]).toEqual([news, news, []]);
    expect([open.summary.news, open.summary.extensionBaseline, open.summary.nothingNew]).toEqual([5, 4, false]);
    expect(olderLine(open)).toBe(
      '- Older items that came with the first copy: Calendar: 1, Chats: 1, Teams/Sales: 1, Group inboxes/North: 1. They are in the store, and no news one by one.'
    );
    // The run is closed: from now on each change is news, as for the other sources.
    expect([later.paths, olderLine(later), world.late()]).toEqual([['Calendar/2026-12-10/old.md'], undefined, []]);
  });

  it('one missing plan makes no other plan late, also when Microsoft refuses it for good', async () => {
    const world = await worldOf(everyPlan({}), [added('Planner/South/To do/card.md', null, noteOf(`created: "${OLD}"`))]);
    const card = { ...updated('Planner/South/To do/card.md', null), text: noteOf(`created: "${OLD}"`) };

    const second = await world.run('2026-12-02', { notes: [card] });
    const refused = await world.run('2026-12-05', { chosen: everyPlan({ refused: DAYS }), notes: [card] });
    // The access came back: nothing says when a card changed, so it is shown with a mark.
    const north = [
      added('Planner/North/To do/old.md', null, noteOf(`created: "${OLD}"`)),
      added('Planner/North/To do/done.md', null, noteOf(`created: "${OLD}"`, 'completed: 2026-12-03T00:00:00Z')),
    ];
    const came = await world.run('2026-12-06', { chosen: NONE_MISSING, notes: north });

    expect([second.paths, refused.paths, marked(second), marked(refused)]).toEqual([[card.path], [card.path], [], []]);
    expect([came.paths, marked(came), olderLine(came)]).toEqual([['Planner/North/To do/old.md', 'Planner/North/To do/done.md'], ['Planner/North/To do/old.md'], undefined]);
    expect(came.digest).toContain('Planner/North/To do/old.md (can be older: it came late with the first copy, and nothing says when it changed)');
  });

  it('a missing OneDrive makes no site late, and comes with its older files counted', async () => {
    const world = await worldOf(chosenOf([], [missing('site', 'your OneDrive', { ask: { onedrive: true } })]), [added('SharePoint sites/Offers/Documents/a.md', OLD)]);

    const site = await world.run('2026-12-02', { notes: [updated('SharePoint sites/Offers/Documents/a.md', OLD)] });
    const files = [added('OneDrive/Sam Lee/2026/old.md', OLD), added('OneDrive/Sam Lee/new.md', NEW)];
    const came = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: files });

    expect([site.paths, came.paths]).toEqual([['SharePoint sites/Offers/Documents/a.md'], ['OneDrive/Sam Lee/new.md']]);
    expect(olderLine(came)).toContain('OneDrive/Sam Lee: 1.');
  });

  it('the folder can have another name than the list, and a Loop workspace has its own folder', async () => {
    const world = await worldOf(chosenOf([missing('site', 'Offers: 2026'), missing('site', 'Workshop')]), [added('SharePoint sites/Offers 2026/Pictures/a.md', OLD)]);

    // Another library of the site is in the store.
    const other = added('SharePoint sites/Offers 2026/Pictures/b.md', OLD);
    const files = [
      other,
      added('SharePoint sites/Offers 2026/Documents/old.md', OLD),
      added('Loop workspaces/Workshop/old.md', OLD),
      added('Loop workspaces/Workshop/new.md', NEW),
    ];
    const { paths, summary } = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: files });

    expect([paths, summary.extensionBaseline]).toEqual([[other.path, 'Loop workspaces/Workshop/new.md'], 2]);
  });

  it('a source that comes with a set-up between two runs is late too', async () => {
    const world = await worldOf(chosenOf([missing('notebook', 'Notes')]));
    await world.sync('2026-12-01T20:00:00.000Z', { chosen: NONE_MISSING, notes: [added('OneNote/Notes/Ideas/old.md', OLD), added('OneNote/Notes/Ideas/new.md', NEW)] });

    const { paths, summary } = await world.run('2026-12-02');

    expect([paths, summary.extensionBaseline]).toEqual([['OneNote/Notes/Ideas/new.md'], 1]);
  });

  it('a run with only older items is no run with nothing new: its digest names them one time', async () => {
    const world = await worldOf(chosenOf([], [missing('notebook', 'every notebook')]));
    // An earlier plan told that the notebooks are missing.
    const told = { awaited: [{ kind: 'notebook', name: 'every notebook', source: 'every notebook', isList: true }], refused: [] };
    await world.files.writeText(`${HOME}/first-copy-told.json`, JSON.stringify(told));

    const came = await world.run('2026-12-03', { notes: [added('OneNote/Notes/Ideas/old.md', OLD)] });
    const next = await world.run('2026-12-04');

    expect([came.paths, came.summary.nothingNew, next.summary.nothingNew]).toEqual([[], false, true]);
    expect([olderLine(came) === undefined, olderLine(next)]).toEqual([false, undefined]);
  });
});

describe('an item of a late source is counted only when it is sure that it is older', () => {
  const waiting = chosenOf([missing('site', 'Offers')]);

  it('an item that changed after it came is news, and one with no proof has a mark', async () => {
    const world = await worldOf(waiting);
    const first = [added(at('changed'), OLD), added(at('moved'), OLD), added(at('old'), OLD), { path: at('no-row'), row: null }, added(at('no-time'), null)];
    await world.run('2026-12-03', { chosen: NONE_MISSING, notes: first }, false);

    const ran = await world.run('2026-12-04', { notes: [updated(at('changed'), OLD), { path: at('moved'), row: { kind: 'moved', when: OLD } }, added(at('came-later'), OLD)] });

    expect(sorted(ran.paths)).toEqual(['came-later', 'changed', 'moved', 'no-row', 'no-time'].map((name) => at(name)));
    expect(sorted(marked(ran))).toEqual(['came-later', 'no-row', 'no-time'].map((name) => at(name)));
    expect(ran.summary.extensionBaseline).toBe(1);
  });

  it('with no change file of the sync tool, each item is shown with a mark', async () => {
    const world = await worldOf(waiting);

    const ran = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: [added(at('old'), OLD)], isRunLost: true });

    expect([ran.paths, marked(ran)]).toEqual([[at('old')], [at('old')]]);
  });

  it('a change file whose last line is cut proves nothing', async () => {
    const world = await worldOf(waiting);
    const row = JSON.stringify({ run: '2026-12-02T20:00:00.000Z', path: at('old'), kind: 'added', when: OLD });
    await world.sync('2026-12-02T20:00:00.000Z', { notes: [{ path: '_runs/2026-12-02T20-00-00.000Z/changes.jsonl', text: `${row}\n{"run":"2026`, row: null }] });

    const ran = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: [{ path: at('old'), row: null }] });

    expect(marked(ran)).toEqual([at('old')]);
  });

  it('only the front matter of a note says that its item is news', async () => {
    const world = await worldOf(waiting);
    const line = `last_modified: "${NEW}"`;
    const notes = [
      added(at('body'), OLD, `---\ntitle: "A note"\n---\n\n${line}\n\n---\n`),
      added(at('none'), OLD, `# A note\n${line}\n---\n`),
      added(at('open'), OLD, `---\n${line}\n`),
      added(at('other-field'), OLD, noteOf(`x_${line}`)),
      added(at('more-words'), OLD, noteOf(`${line} or later`)),
      added(at('no-day'), OLD, noteOf('last_modified: "soon"')),
      added(at('field'), OLD, noteOf(line)),
      added(at('windows'), OLD, noteOf(line).replaceAll('\n', '\r\n')),
      added(at('two'), OLD, noteOf(line, `created: ${OLD}`)),
      added(at('post'), OLD, noteOf(`last_message: ${NEW}`)),
    ];

    const { paths, summary } = await world.run('2026-12-03', { chosen: NONE_MISSING, notes });

    expect(paths).toEqual(['field', 'windows', 'two', 'post'].map((name) => at(name)));
    expect(summary.extensionBaseline).toBe(6);
  });

  it('a file that came with an item is as old as this item', async () => {
    const world = await worldOf(chosenOf([missing('calendar', 'Calendar'), missing('chats', 'Chats'), missing('group', 'North')]));
    const notes = [
      added('Calendar/2026-12-09/Review.md', OLD),
      { path: 'Calendar/2026-12-09/Review.attachments/Plan.docx.md', row: null },
      added('Chats/Sam/2026-10-01.md', OLD),
      { path: 'Chats/Sam/2026-10-01/_linked/Plan.docx.md', row: null },
      added('Group inboxes/North/threads/a/offer.md', OLD),
      { path: 'Group inboxes/North/threads/a/_attachments/Plan.docx.md', row: null },
      added('Group inboxes/North/threads/b/offer.md', NEW),
      { path: 'Group inboxes/North/threads/b/_linked/Plan.docx.md', row: null },
      { path: 'Group inboxes/North/threads/c/_linked/Plan.docx.md', row: null },
    ];

    const ran = await world.run('2026-12-03', { chosen: NONE_MISSING, notes });

    expect(ran.paths).toEqual(['b/offer.md', 'b/_linked/Plan.docx.md', 'c/_linked/Plan.docx.md'].map((name) => `Group inboxes/North/threads/${name}`));
    expect([marked(ran), ran.summary.extensionBaseline]).toEqual([['Group inboxes/North/threads/c/_linked/Plan.docx.md'], 6]);
  });
});
