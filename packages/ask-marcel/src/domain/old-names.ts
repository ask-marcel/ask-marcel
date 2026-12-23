// The names from before the first release. Only this module knows them. The workspace folder moves to its new name one
// time, and a plan file keeps its old name. All of this goes one version after the change.
export const OLD_HOME = '.auto-chef';
export const OLD_PLAN = 'auto-chef-plan-';
export const NEW_HOME = '.marcel';

// The old folder at the start of a path: `.auto-chef/data`, `./.auto-chef/data`, `--out=.auto-chef\data`.
const AT_START = /(?<![\w.:~$%}\\/-])(?<dot>\.[\\/])?\.auto-chef(?=[\\/])/g;
const NAME = /\.auto-chef(?![\w-]|\.\w)/g;

const withSlashes = (path: string): string => path.replaceAll(/[\\/]+/g, '/');

// The workspace in each form that a text can have, with `/`: `C:/work/`, and `/c/work/` of Git Bash. Windows sees no
// difference between small and capital letters.
const startsOf = (workspace: string): ReadonlyArray<string> => {
  const folder = `${withSlashes(workspace).replace(/\/$/, '')}/`;
  return /^[a-z]:/i.test(folder) ? [folder.toLowerCase(), `/${folder.slice(0, 1)}${folder.slice(2)}`.toLowerCase()] : [folder];
};

const endsWithPath = (text: string, start: string): boolean => text.endsWith(start) && !/[\w.:/-]$/.test(text.slice(0, -start.length));

// Is the text before the name the full path of the workspace of this move? In JSON each `\` is there twice.
const isInWorkspace = (before: string, workspace: string): boolean => {
  const near = withSlashes(before.slice(-2 * workspace.length - 10));
  const text = /^[a-z]:/i.test(workspace) ? near.toLowerCase() : near;
  return startsOf(workspace).some((start) => endsWithPath(text, start));
};

// Only a path into the folder that moved. The bare name in a sentence of the owner, and a path into another folder
// (`D:/backup/.auto-chef/x`, a share, a web address), stay as they are.
export const withNewHome = (text: string, workspace: string): string =>
  text.replaceAll(NAME, (name, at: number) => (isInWorkspace(text.slice(0, at), workspace) ? NEW_HOME : name)).replaceAll(AT_START, (_, dot: string = '') => `${dot}${NEW_HOME}`);

// Does the text still name an old folder? The program cannot know which one, so the owner looks at it.
export const namesOldHome = (text: string): boolean => /(?<![\w-])\.auto-chef(?![\w-]|\.\w)/.test(text);

// What stays at the old name: a file. A program of the old version cannot read a folder there, or make one, so it stops.
export const OLD_HOME_NOTICE = `The data of Ask Marcel is in the folder ${NEW_HOME} now. Do not delete that folder: your data is there.
This small file stops an old version that still runs here, for example a scheduled run. Pause that run, and remove the old
skill folder ask-marcel-auto-chef. Delete this file only when no old scheduled run is left.
The way back to the old version is in ${NEW_HOME}/archive/rename-<time>/GO-BACK.md.
`;

export type MoveReport = { readonly changed: ReadonlyArray<string>; readonly look: ReadonlyArray<string> };

const listed = (title: string, names: ReadonlyArray<string>): string => {
  const lines = names.map((name) => `- ${name}\n`).join('');
  return names.length === 0 ? '' : `\n## ${title}\n\n${lines}`;
};

// The files of the sync tool in the store, and their names before its first release.
export const STORE_SETTINGS = '.sync-settings.json';
export const OLD_STORE_SETTINGS = '.decant.json';
export const STORE_LOCKS: ReadonlyArray<string> = ['.sync.lock', '.decant.lock'];

export const goBackText = ({ changed, look }: MoveReport): string => `# The folder of Ask Marcel has a new name

It was \`${OLD_HOME}\`, and it is \`${NEW_HOME}\`. In the texts, a path into this folder has the new name too. No data was deleted.
${listed('Texts of yours that changed: the text from before is in this folder, at the same path', changed)}${listed(`Look at these: they still name \`${OLD_HOME}\`, or the program could not read them`, look)}
## The way back to a version with the old name

Do not copy the files of this folder back. They are the texts from the day of the move: you would lose each later change.

1. Pause the scheduled runs, and wait for the end of a run or a store sync.
2. Delete the file \`${OLD_HOME}\`, and rename the folder \`${NEW_HOME}\` to \`${OLD_HOME}\`.
3. In each \`.md\` and \`.json\` file directly in that folder and in \`context\`, \`memory\`, \`plugins\`, \`plugins-off\` and \`writes\`, replace \`${NEW_HOME}/\` with \`${OLD_HOME}/\` (on Windows also \`${NEW_HOME}\\\` with \`${OLD_HOME}\\\`). Change nothing else there: \`writes\` says which changes are done, and an older text could do them a second time. Files made after the move name \`${NEW_HOME}\` too.
4. When \`store/${STORE_SETTINGS}\` is in that folder: delete \`store/${OLD_STORE_SETTINGS}\` (only a notice), and rename \`store/${STORE_SETTINGS}\` to \`${OLD_STORE_SETTINGS}\`. The old version puts the corrected due days of tasks back on the wrong day, and shows these tasks as news one time.
5. The notes that you wrote in \`ask-marcel-plan-<day>.md\` are not in the old file. Copy them to \`${OLD_PLAN}<day>.md\`.
6. Approve each changed plugin again.
`;
