import type { FirstPage } from './first-page.ts';
import { checkFirstPage, PAGE_WORDS, refusedPage } from './first-page.ts';
import { chooseByDate, withOneLess } from './page-choice.ts';
import { renderPage } from './page-view.ts';
import type { PlanView } from './plan-view.ts';
import { renderPlan } from './plan-view.ts';
import { readerWords } from './reader-words.ts';
import type { Result } from './result.ts';
import { ok } from './result.ts';
import { isShortForm } from './short-form.ts';
import { localOf } from './zone-time.ts';

// The week file: the plan alone, or, when it is long, one page for today with the same plan under it as the annex.

export type WeekFile = { readonly plan: string; readonly firstPage?: 'chosen' | 'by date' };
type Page = { readonly text: string; readonly how: 'chosen' | 'by date' };

// A plan that had the first page loses it only under this count, so that the form of the file does not change each day.
const BACK_UNDER = 500;

const isLong = (view: PlanView, old: string): boolean => {
  const words = readerWords(renderPlan({ ...view, pastDays: [], notes: '' }));
  return words > (isShortForm(old) ? BACK_UNDER : PAGE_WORDS);
};

const chosenPage = (view: PlanView, given: FirstPage, today: string): Result<Page, { readonly message: string }> => {
  const checked = checkFirstPage(given, view.items, today);
  if (!checked.ok) return checked;
  const text = renderPage(view, checked.value);
  const words = readerWords(text);
  return words > PAGE_WORDS ? refusedPage([`the page has ${words} words, and ${PAGE_WORDS} is the most: take out ${words - PAGE_WORDS} words`]) : ok({ text, how: 'chosen' });
};

const pageByDate = (view: PlanView, today: string): Page => {
  let rows = chooseByDate(view.items, today);
  let text = renderPage(view, rows);
  while (readerWords(text) > PAGE_WORDS) {
    const less = withOneLess(rows);
    if (less === undefined) break;
    rows = less;
    text = renderPage(view, rows);
  }
  return { text, how: 'by date' };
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
  return page.ok ? ok({ plan: withAnnex(page.value.text, view), firstPage: page.value.how }) : page;
};
