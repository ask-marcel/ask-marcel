import type { MoveReport } from '../domain/old-names.ts';
import { NEW_HOME, namesOldHome, withNewHome } from '../domain/old-names.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove, FolderMoveError } from './ports/folder-move.ts';
import type { StepError } from './ports/step-error.ts';
import { stopMove } from './stop-move.ts';

export type TextDeps = { readonly files: Files; readonly folders: FolderMove; readonly workspace: string; readonly fullPath: string };

// The texts of the owner, and the state of the program. The program or its agent reads each path in them again. The state
// gets no copy of before: an old copy of a write batch says that a done change is open.
const OWN_FOLDERS = ['context', 'memory', 'plugins', 'plugins-off'];
const STATE_FOLDERS = ['', 'writes'];
const TEXT_FILE = /\.(?:json|md)$/;

type Texts = { readonly home: string; readonly backup: string };

const stopHalf = (error: { readonly kind: string; readonly message: string }): Result<never, StepError> =>
  stopMove(error.kind, `${NEW_HOME} has its new name, but not each path in its texts: ${error.message}. Start the same command again.`);

const textFilesIn = async (deps: TextDeps, home: string, folders: ReadonlyArray<string>): Promise<Result<ReadonlyArray<string>, StepError>> => {
  const found: string[] = [];
  for (const folder of folders) {
    const start = folder === '' ? '' : `${folder}/`;
    const names = await deps.files.listFileNames(`${home}/${folder}`.replace(/\/$/, ''));
    if (!names.ok && names.error.kind !== 'not-found') return stopHalf(names.error);
    if (names.ok) found.push(...names.value.filter((name) => TEXT_FILE.test(name)).map((name) => `${start}${name}`));
  }
  return ok(found);
};

// `before`: where the text of before goes, first. A second try finds it there: it is the first one.
const renameIn = async (deps: TextDeps, path: string, before?: string): Promise<Result<{ readonly look: boolean }, StepError>> => {
  const text = await deps.folders.readUtf8(path);
  if (!text.ok) return text.error.kind === 'not-text' ? ok({ look: true }) : stopHalf(text.error);
  const renamed = withNewHome(text.value, deps.fullPath);
  const look = namesOldHome(renamed);
  if (renamed === text.value) return ok({ look });
  const kept: Result<true, FolderMoveError> = before === undefined ? ok(true) : await deps.folders.copy(path, before);
  if (!kept.ok && kept.error.kind !== 'taken') return stopHalf(kept.error);
  const written = await deps.files.writeText(path, renamed);
  return written.ok ? ok({ look }) : stopHalf(written.error);
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Readonly<Record<string, unknown>>;
const listIn = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

const isAbsolute = (path: string): boolean => /^(?:[a-z]:)?[\\/]/i.test(path);

// The scripts of the approved plugins. The program changes no code: it names a script with the old folder in it.
const scriptsToLook = async (deps: TextDeps, home: string): Promise<ReadonlyArray<string>> => {
  const text = await deps.files.readText(`${home}/plugins-approved.json`);
  const { plugins } = jsonFieldsOf(text.ok ? text.value : '');
  const files = listIn(plugins).flatMap((plugin) => listIn(fieldsOf(plugin)['files']));
  const paths = new Set(files.map((file) => fieldsOf(file)['path']).filter((path) => typeof path === 'string'));
  const look: string[] = [];
  for (const path of paths) {
    if (TEXT_FILE.test(path)) continue;
    const code = await deps.folders.readUtf8(isAbsolute(path) ? path : `${deps.workspace}/${path}`);
    if (code.ok && namesOldHome(code.value)) look.push(path);
  }
  return look;
};

export const renameInTexts = async (deps: TextDeps, { home, backup }: Texts): Promise<Result<MoveReport, StepError>> => {
  const [own, state] = [await textFilesIn(deps, home, OWN_FOLDERS), await textFilesIn(deps, home, STATE_FOLDERS)];
  if (!own.ok) return own;
  if (!state.ok) return state;
  const [changed, look]: [string[], string[]] = [[], []];
  for (const name of own.value) {
    const before = `${backup}/${name}`;
    const renamed = await renameIn(deps, `${home}/${name}`, before);
    if (!renamed.ok) return renamed;
    const copy = await deps.folders.kindOf(before);
    if (copy.ok && copy.value === 'file') changed.push(name);
    if (renamed.value.look) look.push(name);
  }
  for (const name of state.value) {
    const renamed = await renameIn(deps, `${home}/${name}`);
    if (!renamed.ok) return renamed;
  }
  return ok({ changed, look: [...look, ...(await scriptsToLook(deps, home))] });
};
