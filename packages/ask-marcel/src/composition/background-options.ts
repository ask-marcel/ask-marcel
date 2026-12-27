import { daysOf, isClockTime, isDay } from '../domain/background.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { BackgroundAct } from '../use-cases/background.ts';

// `tick`: one start of the update by the scheduler of the computer (`--tick`), which no person writes.
export type BackgroundOrder = BackgroundAct | { readonly kind: 'tick' };

const WORDS: ReadonlySet<string | undefined> = new Set(['on', 'pause', 'off']);
// The second word of the command, when it has one.
export const backgroundWord = ([word]: ReadonlyArray<string>): string | undefined => (WORDS.has(word) ? word : undefined);

const HOURS = ['--days', '--from', '--to'];

type ValueOf = (flag: string) => string;
const onOrder = (flags: ReadonlyArray<string>, valueOf: ValueOf): Result<BackgroundOrder, string> => {
  const given = HOURS.filter((flag) => flags.includes(flag)).length;
  if (given === 0) return ok({ kind: 'on', hours: null });
  if (given < HOURS.length) return err('background on takes --days, --from and --to together');
  const [days, from, to] = [daysOf(valueOf('--days')), valueOf('--from'), valueOf('--to')];
  if (days === undefined) return err('background on --days needs days such as mon-fri or mon,wed,fri');
  if (!isClockTime(from) || !isClockTime(to) || from >= to) return err('background on needs --from and --to as times of one day, such as 07:00 and 17:00');
  return ok({ kind: 'on', hours: { days, from, to } });
};

export const backgroundOrder = (flags: ReadonlyArray<string>, valueOf: ValueOf): Result<BackgroundOrder, string> => {
  const word = backgroundWord(flags);
  if (word === 'on') return onOrder(flags, valueOf);
  if (word === 'off') return ok({ kind: 'off' });
  if (word === undefined) return ok({ kind: flags.includes('--tick') ? 'tick' : 'status' });
  const until = valueOf('--until');
  return isDay(until) ? ok({ kind: 'pause', until }) : err('background pause needs --until <YYYY-MM-DD>, the day on which it goes on');
};
