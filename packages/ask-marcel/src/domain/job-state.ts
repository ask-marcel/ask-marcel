import { jsonFieldsOf } from './utilities/json-fields.ts';

// `background-job.json` in the folder of this user: the one job of the computer that starts the background update, for each work folder
// whose owner said yes.
export type JobState = {
  // The full paths of the work folders.
  readonly folders: ReadonlyArray<string>;
  // The program that the job starts. Another version of Ask Marcel can be another file.
  readonly command: ReadonlyArray<string>;
  // The job is away while a new version is installed, or somebody makes it now. A stop there leaves this, and the next start makes the job.
  readonly isHeld: boolean;
};

export const NO_JOB: JobState = { folders: [], command: [], isHeld: false };

const textsIn = (value: unknown): ReadonlyArray<string> => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []);

export const parseJobState = (text: string): JobState => {
  const { folders, command, isHeld } = jsonFieldsOf(text);
  return { folders: textsIn(folders), command: textsIn(command), isHeld: isHeld === true };
};
export const jobStateText = (state: JobState): string => `${JSON.stringify(state, undefined, 2)}\n`;

// Windows does not look at the case of a path: some programs give `c:/work` for `C:/Work`.
const keyOf = (folder: string): string => (/^(?:[a-z]:|\/)\//i.test(folder) ? folder.toLowerCase() : folder);
export const hasFolder = (state: JobState, folder: string): boolean => state.folders.some((one) => keyOf(one) === keyOf(folder));
export const withoutFolder = (state: JobState, folder: string): JobState => ({ ...state, folders: state.folders.filter((one) => keyOf(one) !== keyOf(folder)) });
export const withFolder = (state: JobState, folder: string): JobState => ({ ...state, folders: [...withoutFolder(state, folder).folders, folder] });

// Must the job be made again? After an update of Ask Marcel its program can be another file.
export const isJobOld = (state: JobState, command: ReadonlyArray<string>): boolean =>
  state.folders.length > 0 && (state.isHeld || JSON.stringify(state.command) !== JSON.stringify(command));
