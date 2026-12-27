import type { Result } from '../domain/result.ts';
import type { PeopleInputDeps, PeopleInputSummary } from '../use-cases/people-input.ts';
import { applyPeopleInput } from '../use-cases/people-input.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import type { FilesFake } from './files-fake.ts';
import { createFilesFake } from './files-fake.ts';
import type { LoggerFake } from './logger-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { INDEX, KIM, mail, OWNER, ROBIN_MAIL, runsOf, STORE } from './mail-lines.ts';
import { createStoreFake } from './store-fake.ts';
import { FILE, HOME, textIn } from './table-world.ts';

// A list with Kim (a colleague), Robin and Jane (from outside), and mails of them with their own text.
export const APART = `${HOME}/people-apart.json`;
export const OPS = '/work/run/people.json';
export const ROBIN = ROBIN_MAIL[1];
export const JANE = 'jane.doe@contoso-parts.example';
export const NEW_ROBIN = 'robin.example@home.example';

type Sent = { readonly key: string; readonly from: string; readonly text: string; readonly name?: string; readonly direction?: string; readonly role?: string };

const lineOf = ({ key, from, name = 'A name', direction = 'received', role = 'inbox' }: Sent, at: number): string =>
  JSON.stringify({
    internet_message_id: key,
    message_id: `id-${at}`,
    utc: '2026-12-11T09:00:00Z',
    direction,
    from: name,
    from_email: from,
    folder_role: role,
    note: 'Mailbox/a.md',
    position: `${at + 1}/9`,
  });

const CONTACTS = [mail({ day: '2026-12-10', from: OWNER, to: [KIM, ROBIN_MAIL, ['Jane Doe', JANE]] })];

type World = {
  readonly files: FilesFake;
  readonly deps: PeopleInputDeps & { readonly logger: LoggerFake };
  readonly input: (...operations: ReadonlyArray<unknown>) => Promise<Result<PeopleInputSummary, StepError>>;
};

export const listWith = async (...sent: ReadonlyArray<Sent>): Promise<World> => {
  const files = createFilesFake({ texts: { [INDEX]: CONTACTS.join('\n') } });
  await runsOf(files);
  await files.writeText(INDEX, [...CONTACTS, ...sent.map((one, at) => lineOf(one, at))].join('\n'));
  const store = createStoreFake({ messageTexts: Object.fromEntries(sent.map(({ text }, at) => [`${STORE}/Mailbox/a.md#${at + 1}`, text])) });
  const deps = { files, store, logger: createLoggerFake(), home: HOME, storeFolder: STORE };
  const input = async (...operations: ReadonlyArray<unknown>): Promise<Result<PeopleInputSummary, StepError>> => {
    await files.writeText(OPS, JSON.stringify({ operations }));
    return applyPeopleInput(deps, OPS);
  };
  return { files, input, deps };
};

// The cells of the row that has the address, without its number.
export const cellsAt = (files: FilesFake, address: string): ReadonlyArray<string> =>
  (
    textIn(files, FILE)
      .split('\n')
      .find((line) => line.includes(address))
      ?.split('|') ?? []
  )
    .slice(2, -1)
    .map((cell) => cell.trim());

export const ownerWrites = async (files: FilesFake, from: string, to: string): Promise<void> => {
  await files.writeText(
    FILE,
    textIn(files, FILE).replace(from, () => to)
  );
};
