import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME, LATE } from '../test-helpers/late-world.ts';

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
const worldOf = async (chosen: string, notes: ReadonlyArray<Written> = [], hasMail = true): Promise<LateWorld> => {
  const world = createLateWorld();
  // A store with no mail yet still has a folder of a source.
  await world.sync('2026-12-01T07:00:00.000Z', { chosen, notes: [added('To Do/Home/undated/task.md', OLD), ...notes], ...(hasMail && { mails: [] }) });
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
    expect(came.digest).toContain('Planner/North/To do/old.md (can be older: it came late with the first copy)');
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

const mail = (key: string, utc: string): IndexedMessage => ({
  key,
  utc,
  direction: 'received',
  from: 'Sam Lee',
  subject: 'Offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/threads/${key}/${key}.md`,
  to: [],
  position: '1/1',
});

describe('the mail and the calendar come in parts', () => {
  it('the first mail that comes late is news from two days before the set-up on, and a changed mail always', async () => {
    const world = await worldOf(chosenOf([missing('mailbox', 'Mailbox')]), [], false);
    const [old, fresh, moved] = [mail('old', '2026-11-28T10:00:00Z'), mail('fresh', '2026-11-29T10:00:00Z'), mail('moved', '2026-11-20T10:00:00Z')];

    const first = await world.run('2026-12-03', { mails: [old, moved] });
    // Still missing: more of it comes with the next update.
    const second = await world.run('2026-12-04', { chosen: NONE_MISSING, mails: [old, fresh, { ...moved, folder: 'Finance' }, mail('older', '2026-11-01T10:00:00Z')] });
    const third = await world.run('2026-12-05', {
      mails: [old, fresh, { ...moved, folder: 'Finance' }, mail('older', '2026-11-01T10:00:00Z'), mail('third', '2026-11-02T10:00:00Z')],
    });

    expect([first.paths, second.paths, third.paths]).toEqual([[], ['moved', 'fresh'], ['third']]);
    expect(olderLine(second)).toContain('Mailbox: 1.');
  });

  it('a mailbox with no list of its messages is not there yet', async () => {
    const refused = chosenOf([missing('mailbox', 'Mailbox', { refused: DAYS })]);
    const world = await worldOf(refused, [added('Mailbox/_members.md', OLD)], false);

    const { paths } = await world.run('2026-12-05', { chosen: NONE_MISSING, mails: [mail('old', '2026-11-20T10:00:00Z'), mail('new', '2026-12-04T10:00:00Z')] });

    expect(paths).toEqual(['new']);
  });

  it('a new mail is news as before when another source is late', async () => {
    const world = await worldOf(chosenOf([missing('calendar', 'Calendar')]));

    const { paths } = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: [added('Calendar/2026-12-09/old.md', OLD)], mails: [mail('old', '2026-11-20T10:00:00Z')] });

    expect(paths).toEqual(['old']);
  });

  it('a calendar that is refused for good after a part of it came is as the other sources', async () => {
    const world = await worldOf(chosenOf([missing('calendar', 'Calendar')]));
    const half = await world.run('2026-12-03', { notes: [added('Calendar/2026-12-09/old.md', OLD)] });
    const rest = await world.run('2026-12-04', { notes: [added('Calendar/2026-12-09/rest.md', OLD)] });

    const refused = await world.run('2026-12-05', { chosen: chosenOf([missing('calendar', 'Calendar', { refused: DAYS })]), notes: [added('Calendar/2026-12-10/last.md', OLD)] });

    expect([half.paths, rest.paths, refused.paths]).toEqual([[], [], ['Calendar/2026-12-10/last.md']]);
  });
});

describe('the record of the late sources', () => {
  it('it has the real folders, the first day of each place, and nothing of a whole copy', async () => {
    const sources = [missing('team', 'Sales'), missing('team', 'North', { since: '2026-11-30' }), missing('people', 'People'), { kind: 'unknown-kind', name: 'New' }];
    const world = await worldOf(chosenOf(sources), [added('Teams/Sales/General/2026-10-01/plan.md', OLD), added('Teams/_meta/x/y.md', OLD)]);
    const whole = await worldOf(NONE_MISSING);

    expect(world.late()).toEqual([{ folder: 'Teams', since: '2026-11-30', folders: { 'Teams/Sales/General': null } }]);
    expect(whole.files.written[LATE]).toBeUndefined();

    await world.run('2026-12-04', { chosen: chosenOf([missing('team', 'North', { since: '2026-12-03' })]) });
    expect(world.late()[0]?.since).toBe('2026-11-30');

    // One of the two has no day, so nobody knows the first one.
    await world.run('2026-12-05', { chosen: chosenOf([missing('team', 'North'), { kind: 'team', name: 'East' }]) });
    expect(world.late()[0]?.since).toBeNull();
  });

  it('a folder that cannot be listed changes nothing in it', async () => {
    const world = await worldOf(chosenOf([missing('team', 'Sales')]), [added('Teams/North/General/2026-10-01/plan.md', OLD)]);
    const before = world.late();
    for (const folder of ['Teams', 'Teams/North']) {
      world.lock(folder);
      await world.run('2026-12-02');
      expect(world.late()).toEqual(before);
    }
    world.lock(undefined);

    const { paths, summary } = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: [added('Teams/Sales/General/2026-10-01/plan.md', OLD)] });

    expect([paths, summary.extensionBaseline]).toEqual([[], 1]);
  });

  it('a damaged list of the sync tool closes nothing, and a damaged record knows no late source', async () => {
    const world = await worldOf(chosenOf([missing('notebook', 'Notes')]));
    const cut = await worldOf(chosenOf([missing('notebook', 'Notes')]));
    await world.run('2026-12-02', { chosen: '{"sour' });
    await cut.run('2026-12-02', { chosen: NONE_MISSING, notes: [added('OneNote/Notes/a.md', OLD)] }, false);
    await cut.files.writeText(LATE, JSON.stringify({ places: [null, { folder: 'OneNote', since: 'x', folders: {} }, { folder: 7, since: SINCE }] }));

    const came = await world.run('2026-12-03', { chosen: NONE_MISSING, notes: [added('OneNote/Notes/a.md', OLD)] });
    const known = await cut.run('2026-12-03');

    expect([came.paths, came.summary.extensionBaseline]).toEqual([[], 1]);
    expect(known.paths).toEqual(['OneNote/Notes/a.md']);

    await cut.files.writeText(LATE, '{"places":7}');
    const last = await cut.run('2026-12-04');
    expect(last.paths).toEqual([]);
  });
});

const sync: StoreSync = {
  pid: 1,
  startedAt: '2026-12-01T07:00:00.000Z',
  window: { sinceDays: 3 },
  sources: ['--mailbox', '--calendar', '--todo-lists', 'all', '--chats', 'all'],
  background: false,
  earlier: null,
  end: { endedAt: '2026-12-01T07:05:00.000Z', ok: false, exitCode: 1, lastLine: 'HTTP 429' },
};

describe('a source that comes with a second sync', () => {
  it('a set-up that is started again does not hide the sources that the first one missed', async () => {
    const world = await worldOf(chosenOf([missing('calendar', 'Calendar')]));
    const second: StoreSync = {
      ...sync,
      startedAt: '2026-12-01T19:00:00.000Z',
      sources: [...sync.sources, '--notebooks', 'all'],
      earlier: { firstDay: '2026-11-28', sources: ['Mailbox', 'To Do/Home'] },
      end: { endedAt: '2026-12-01T20:00:00.000Z', ok: true, exitCode: 0, lastLine: '' },
    };
    await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify(second));
    const notes = [added('Calendar/2026-12-09/old.md', OLD), added('Calendar/2026-12-09/new.md', NEW), added('OneNote/Notes/new.md', NEW)];
    await world.sync('2026-12-01T19:30:00.000Z', { chosen: NONE_MISSING, notes });

    const { paths, summary, digest } = await world.run('2026-12-02');

    // The notebook is new: it is a baseline, as before.
    expect([paths, summary.extensionBaseline]).toEqual([['Calendar/2026-12-09/new.md'], 2]);
    expect(digest).toContain('with the first copy: Calendar: 1. They');
  });

  // The last closed run was on 10 December, after the last set-up.
  const closed = { cursor: '2026-12-10T08:05:00.000Z', snapshot: 'state/messages-2026-12-10T08-00-00Z.jsonl' };
  const extended: StoreSync = {
    ...sync,
    startedAt: '2026-12-10T07:00:00.000Z',
    sources: ['--teams', 'all'],
    earlier: { firstDay: '2026-11-28', sources: ['Mailbox', 'To Do'] },
    end: { endedAt: '2026-12-10T07:30:00.000Z', ok: true, exitCode: 0, lastLine: '' },
  };
  const afterTwo = async (texts: Readonly<Record<string, string>>): Promise<LateWorld> => {
    const world = createLateWorld({ [`${HOME}/store-sync.json`]: JSON.stringify(extended), [`${HOME}/state.json`]: JSON.stringify(closed), ...texts });
    await world.sync('2026-12-10T07:20:00.000Z', { notes: [added('To Do/Home/undated/task.md', OLD), added('Teams/Sales/General/2026-10-01/plan.md', OLD)], mails: [] });
    return world;
  };
  const [changed, sure, old] = ['Calendar/2026-12-20/changed.md', 'Calendar/2026-12-20/sure.md', 'Calendar/2026-12-20/old.md'];
  const events = [added(changed, '2026-12-04T10:00:00Z'), added(sure, '2026-12-09T00:00:00Z'), added(old, OLD)];

  it('what the first of two set-ups missed is shown, with a mark when nothing tells the day of the first one', async () => {
    const world = await afterTwo({});

    const open = await world.run('2026-12-11', { notes: events }, false);
    const again = await world.run('2026-12-12');

    for (const ran of [open, again]) expect([sorted(ran.paths), sorted(marked(ran)), ran.summary.extensionBaseline]).toEqual([[changed, old, sure], [changed, old], 0]);
    expect(open.digest).toContain(`${changed} (can be older: it came late with the first copy)`);
    expect(world.late()).toMatchObject([{ folder: 'Calendar', since: null }]);
  });

  it('mail that a second set-up brings is shown with the same mark', async () => {
    const world = createLateWorld({ [`${HOME}/store-sync.json`]: JSON.stringify(extended), [`${HOME}/state.json`]: JSON.stringify(closed) });
    await world.sync('2026-12-10T07:20:00.000Z', { notes: [added('To Do/Home/undated/task.md', OLD)] });

    const { paths, changes, digest } = await world.run('2026-12-11', { mails: [mail('early', '2026-12-04T10:00:00Z'), mail('late', '2026-12-10T10:00:00Z')] });

    expect([sorted(paths), changes.flatMap(({ key = '', maybeOlder }) => (maybeOlder === true ? key : []))]).toEqual([['early', 'late'], ['early']]);
    expect(digest.split('\n').filter((line) => line.includes('(can be older: it came late with the first copy). Thread: '))).toHaveLength(1);
  });

  it('the program keeps the day of the first question over a second set-up', async () => {
    const waiting = { waiting: [['--calendar']], settled: extended.startedAt, since: { '--calendar': '2026-12-01T07:00:00.000Z' } };
    const known = await afterTwo({ [`${HOME}/first-copy.json`]: JSON.stringify(waiting) });
    const damaged = await afterTwo({ [`${HOME}/first-copy.json`]: JSON.stringify({ ...waiting, since: { '--calendar': 'x' } }) });

    const ran = await known.run('2026-12-11', { notes: events });
    const doubt = await damaged.run('2026-12-11', { notes: events });

    expect([sorted(ran.paths), marked(ran), ran.summary.extensionBaseline]).toEqual([[changed, sure], [], 1]);
    expect([sorted(doubt.paths), sorted(marked(doubt))]).toEqual([
      [changed, old, sure],
      [changed, old],
    ]);
  });

  it('what an older sync tool forgot, and a collect asks for again, is news too', async () => {
    const state = { cursor: '2026-12-01T08:05:00.000Z', snapshot: 'state/messages-2026-12-01T08-00-00Z.jsonl' };
    const world = createLateWorld({ [`${HOME}/store-sync.json`]: JSON.stringify(sync), [`${HOME}/state.json`]: JSON.stringify(state) });
    await world.sync('2026-12-01T07:00:00.000Z', { notes: [added('To Do/Home/undated/task.md', OLD)], mails: [] });

    const { paths, summary } = await world.run('2026-12-04', { notes: [added('Calendar/2026-12-09/review.md', NEW), added('Calendar/2026-12-09/weekly.md', OLD)] });

    expect([paths, summary.extensionBaseline]).toEqual([['Calendar/2026-12-09/review.md'], 1]);
  });
});
