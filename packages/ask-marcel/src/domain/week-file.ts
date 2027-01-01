import { isNear } from './deadline.ts';
import type { FirstPage, PageSection, Room } from './first-page.ts';
import { checkFirstPage, idsOf, NO_ROWS, PAGE_WORDS, partOf, refusedPage } from './first-page.ts';
import { chooseByDate, decideByDay, leastRows, nearWithNoRow, shortRows, withOneLess } from './page-choice.ts';
import { renderPage } from './page-view.ts';
import { withShortTeam } from './team-rows.ts';
import type { PlanView } from './plan-view.ts';
import { renderPlan } from './plan-view.ts';
import { readerWords } from './reader-words.ts';
import type { Result } from './result.ts';
import { ok } from './result.ts';
import { isShortForm } from './short-form.ts';
import { localOf } from './zone-time.ts';

// The week file: the plan alone, or, when it is long, one page for today with the same plan under it as the annex.

export type WeekFile = { readonly plan: string; readonly firstPage?: 'chosen' | 'by date'; readonly deadlinesWithNoRow?: ReadonlyArray<number> };
type Page = Fitted & { readonly how: 'chosen' | 'by date' };

// A plan that had the first page loses it only under this count, so that the form of the file does not change each day.
const BACK_UNDER = 500;

const isLong = (view: PlanView, old: string): boolean => {
  const words = readerWords(renderPlan({ ...view, pastDays: [], notes: '' }));
  return words > (isShortForm(old) ? BACK_UNDER : PAGE_WORDS);
};

type Fitted = { readonly rows: FirstPage; readonly text: string };
// The page with as many of these rows as its words have room for. The near deadlines go last.
const fitted = (view: PlanView, given: FirstPage, today: string): Fitted => {
  const near = new Set(view.items.filter((item) => isNear(item, today)).map((item) => item.id));
  let rows = given;
  let text = renderPage(view, rows);
  while (readerWords(text) > PAGE_WORDS) {
    const less = withOneLess(rows, (id) => near.has(id));
    if (less === undefined) break;
    rows = less;
    text = renderPage(view, rows);
  }
  return { rows, text };
};

// Each other near deadline of Now gets a row too, while the page has words for it. No other row goes for it.
const withMoreNear = (view: PlanView, page: Fitted, today: string): Fitted => {
  let best = page;
  for (const row of nearWithNoRow(page.rows, view.items, today)) {
    const rows = { ...best.rows, alsoNear: [...(best.rows.alsoNear ?? []), row] };
    const text = renderPage(view, rows);
    if (readerWords(text) > PAGE_WORDS) break;
    best = { rows, text };
  }
  return best;
};

// When near deadlines lose their row to long texts, the short form of the rows can have more of them.
const pageByDate = (view: PlanView, today: string): Page => {
  const nearIn = ({ rows }: Fitted): number => {
    const shown = new Set(idsOf(rows));
    return view.items.filter((item) => isNear(item, today) && shown.has(item.id)).length;
  };
  const [whole, short] = [chooseByDate(view.items, today), shortRows(view.items, today)].map((rows) => withMoreNear(view, fitted(view, rows, today), today)) as [Fitted, Fitted];
  const rows = decideByDay((nearIn(short) > nearIn(whole) ? short : whole).rows, view.items);
  return { rows, text: renderPage(view, rows), how: 'by date' };
};

// Only what has room can be asked for: else the agent could never give a page that passes.
const roomOf = (view: PlanView, today: string): Room => {
  const least = leastRows(view.items, today);
  const { rows } = fitted(view, least, today);
  const near = view.items.filter((item) => isNear(item, today) && idsOf(rows).includes(item.id));
  const roomIn = (part: PageSection): number => near.filter((item) => partOf(item) === part).length;
  return { decide: roomIn('decide'), now: roomIn('now'), team: roomIn('team'), isWhole: rows === least };
};

const chosenPage = (view: PlanView, given: FirstPage, today: string): Result<Page, { readonly message: string }> => {
  const checked = checkFirstPage(given, view.items, today, roomOf(view, today));
  if (!checked.ok) return checked;
  const rows = withShortTeam(checked.value, view.items, today);
  const text = renderPage(view, rows);
  const words = readerWords(text);
  if (words <= PAGE_WORDS) return ok({ ...withMoreNear(view, { rows, text }, today), how: 'chosen' });
  // A day full of meetings can fill the page alone. Then no choice of rows can pass.
  const hasRoom = readerWords(renderPage(view, NO_ROWS)) <= PAGE_WORDS;
  return hasRoom ? refusedPage([`the page has ${words} words, and ${PAGE_WORDS} is the most: take out ${words - PAGE_WORDS} words`]) : ok(pageByDate(view, today));
};

const withAnnex = (page: string, view: PlanView): string => {
  const open = view.items.filter((item) => item.state === 'open').length;
  const plan = renderPlan(view).split('\n').slice(2);
  return [page, '# Annex', '', `The full plan, week of ${view.weekStart}: all ${open} open items, those of the page above too.`, '', ...plan].join('\n');
};

// `old`: the week file that this one replaces, or that of the week before.
export const renderWeek = (view: PlanView, old: string): Result<WeekFile, { readonly message: string }> => {
  if (!isLong(view, old)) return ok({ plan: renderPlan(view) });
  const today = localOf(view.now.toISOString(), view.zone.zone).day;
  const { firstPage } = view.text;
  const page = firstPage === undefined ? ok(pageByDate(view, today)) : chosenPage(view, firstPage, today);
  if (!page.ok) return page;
  const shown = new Set(idsOf(page.value.rows));
  const missing = view.items.filter((item) => isNear(item, today) && !shown.has(item.id)).map(({ id }) => id);
  return ok({ plan: withAnnex(page.value.text, view), firstPage: page.value.how, ...(missing.length > 0 && { deadlinesWithNoRow: missing }) });
};
