import type { Result } from '../domain/result.ts';
import type { PeopleSummary } from '../use-cases/people.ts';
import { createPeople } from '../use-cases/people.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import { createClockFake } from './clock-fake.ts';
import type { FilesFake } from './files-fake.ts';
import { createFilesFake } from './files-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';
import { FILE, HOME } from './table-world.ts';

// Lines of the message index of the store, as the sync tool writes them, and the count of the people on them.
export type Named = readonly [name: string, address: string];

export const NOW = '2026-12-17T08:00:00Z';
export const STORE = '/work/.marcel/store';
export const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
export const OWNER: Named = ['Alex Owner', 'alex@contoso.example'];
export const KIM: Named = ['Kim Sample', 'kim@contoso.example'];
export const ROBIN_MAIL: Named = ['Robin Example', 'robin@northwind.example'];

type Mail = {
  readonly day?: string;
  readonly from: Named;
  readonly to?: ReadonlyArray<Named>;
  readonly cc?: ReadonlyArray<Named>;
  readonly direction?: string;
  readonly role?: string;
};

export const mail = ({ day = '2026-12-10', from, to = [], cc = [], direction, role = '' }: Mail): string =>
  JSON.stringify({
    utc: `${day}T09:00:00Z`,
    direction: direction ?? (from[0] === OWNER[0] ? 'sent' : 'received'),
    from: from[0],
    from_email: from[1],
    to: to.map(([name]) => name),
    to_emails: to.map(([, address]) => address),
    cc: cc.map(([name]) => name),
    cc_emails: cc.map(([, address]) => address),
    folder_role: role,
  });

export const runsOf = async (files: FilesFake, now = NOW, logger = createLoggerFake(), processes = createProcessesFake()): Promise<Result<PeopleSummary, StepError>> =>
  createPeople({ files, processes, clock: createClockFake(now, 0), logger, home: HOME, workspace: '/work', storeFolder: STORE }).refresh();

export const refreshOn = async (
  lines: ReadonlyArray<string>,
  texts: Readonly<Record<string, string>> = {},
  now = NOW
): Promise<{ readonly files: FilesFake; readonly result: Result<PeopleSummary, StepError> }> => {
  const files = createFilesFake({ texts: { ...texts, [INDEX]: lines.join('\n') } });
  return { files, result: await runsOf(files, now) };
};

// The addresses in the list, from the first row to the last.
export const peopleIn = (files: FilesFake): ReadonlyArray<string> =>
  (files.written[FILE] ?? '').split('\n').flatMap((line) => {
    const cell = line.split('|').find((one) => one.includes('@'));
    return cell === undefined ? [] : cell.trim();
  });
