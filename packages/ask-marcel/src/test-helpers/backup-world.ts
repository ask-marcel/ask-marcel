import type { BackupDeps } from '../use-cases/backup.ts';
import { createClockFake } from './clock-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import type { PlainDisk, PlainDiskSeed } from './plain-disk.ts';
import { createPlainDisk } from './plain-disk.ts';

export const WORK = '/home/kim/marcel';
export const HOME = `${WORK}/.marcel`;
const DAY = '2026-12-07T09:00:00.000Z';
const item = (id: number, state: string, title: string): object => ({
  id,
  kind: 'action',
  state,
  title,
  due: null,
  who: null,
  keys: {},
  links: {},
  since: DAY,
  updated: DAY,
  closed: state === 'open' ? null : DAY,
  why: null,
});
export const bookOf = (...items: ReadonlyArray<readonly [number, string, string]>): string =>
  `${JSON.stringify({ nextId: items.length + 1, items: items.map(([id, state, title]) => item(id, state, title)) })}\n`;

export const PLUGIN = '---\nkind: script\nrun: python tools/orders.py\noutput: .marcel/data/orders\n---\n';
export const PLAN = 'ask-marcel-plan-2026-12-07.md';
// A work folder with each part of a backup, and with what must never be in one.
export const WORKSPACE: Readonly<Record<string, string>> = {
  [`${HOME}/items.json`]: bookOf([1, 'open', 'Send the Northwind offer'], [2, 'done', 'Call Contoso'], [3, 'open', 'Read the Fabrikam contract']),
  [`${HOME}/memory/profile.md`]: 'Time zone: Asia/Tokyo\r\n',
  [`${HOME}/memory/archive/2026-11/decisions.md`]: '| 2026-11-02 | Offer | yes |\n',
  [`${HOME}/plugins/orders.md`]: PLUGIN,
  [`${HOME}/plugins-off/boards.md`]: PLUGIN,
  [`${WORK}/${PLAN}`]: '## Your notes\n\ncall Lee before noon\n',
  // Not in a backup.
  [`${WORK}/ask-marcel-plan-2026-11-30.md`]: 'the plan of the week before',
  [`${WORK}/tools/orders.py`]: 'print()',
  [`${WORK}/teams-texts-2026-12-08.md`]: 'text',
  [`${HOME}/plugins-approved.json`]: '{"version":1,"plugins":[]}',
  [`${HOME}/state.json`]: '{}',
  [`${HOME}/store/Mailbox/a.md`]: 'a mail',
  [`${HOME}/context/a.md`]: 'research',
  [`${HOME}/writes.jsonl`]: '{}',
  '/home/kim/.ask-marcel/token-cache.json': '{"refresh":"x"}',
  '/home/kim/.ask-marcel/browser-profile/cookies.md': 'session',
};

export type BackupWorld = { readonly disk: PlainDisk; readonly deps: BackupDeps };

export const backupWorld = (seed: PlainDiskSeed = {}, change: Partial<BackupDeps> = {}): BackupWorld => {
  const disk = createPlainDisk({ ...seed, texts: { ...WORKSPACE, ...seed.texts } });
  const { plain, files, folders } = disk;
  const own = { workspace: WORK, home: HOME, store: `${HOME}/store`, program: '1.2.0', computerZone: 'UTC', oneDrives: [] };
  return { disk, deps: { plain, files, folders, clock: createClockFake('2026-12-08T07:15:00Z', 0), logger: createLoggerFake(), ...own, ...change } };
};
