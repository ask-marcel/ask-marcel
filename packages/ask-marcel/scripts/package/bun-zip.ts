/*
 * The folder `bin/` of the zip for people who have Bun. It holds no compiled program: Bun runs files that a person can read.
 *
 *   ask-marcel          the start file for Linux and Mac: it finds Bun and starts ask-marcel.js
 *   ask-marcel.js       the start: it looks at the version of Bun and at the two settings files, then loads program/main.js
 *   bunfig.toml, tsconfig.json
 *                       the settings of Bun for Ask Marcel. Bun gets them as options, so that it reads none from the folder
 *                       where a person starts it: such a file can name code that runs before ours (src/domain/bun-start.ts)
 *   package.json        so that Bun looks for none in the folders above the skill
 *   program/main.js     the same entry as the one of the compiled program (one-exe.ts)
 *   program/<tool>.js   Ask Marcel and each tool, one file each, not made smaller, with the name of each source file above its code
 *   program/convert-child.js
 *                       the conversion child of ask-marcel-office-sync
 *   program/body-child.js
 *                       the program of ask-marcel-office-sync that converts the bodies of mails
 *   program/token.js    the token helper of auth. auth writes its path into the locator file, for the other programs
 *   node_modules/       Playwright, as in the other zips (playwright-folder.ts)
 *
 * There is no .cmd file for Windows. `cmd` reads an `&` of an address as the start of a second command, and an address can come
 * from a mail. So on Windows an agent starts Bun itself (references/bun.md of the skill).
 */
import type { BunPlugin } from 'bun';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BUN_CONFIG, BUN_LAUNCHER, BUN_START, BUN_TSCONFIG } from '../../src/domain/bun-start.ts';
import type { BuildReport } from './notices.ts';
import type { InsideTool } from './one-exe.ts';
import { oneExeEntryText, patchesOf } from './one-exe.ts';
import type { Patch } from './patches.ts';
import { patchPlugin } from './patches.ts';

export const BUN_ZIP = 'bun';

const START_CODE = path.join(import.meta.dir, '..', '..', 'src', 'composition', 'bun-start.ts');

// No .env file, and no download of a package that is not there.
export const CONFIG_TEXT = 'env = false\n\n[install]\nauto = "disable"\n';

// Where Bun is with Homebrew and other installers, beside its own folder.
const USUAL_PLACES = ['/opt/homebrew/bin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin'];

// The start file finds Bun as a terminal does, and at the usual places too: an app with windows can have a short PATH. An entry of
// the PATH that is not a full path (`.`, or nothing) means the folder where a person starts it, so a `bun` there never counts.
// Bun takes options and code to run first from its environment too: the start file gives it none.
export const launcherText = (needed: string): string => `#!/bin/sh
# Starts Ask Marcel with the Bun of this computer. The two options keep Bun away from settings files in the folder where you are.
file=$0
while [ -L "$file" ]; do
  link=$(readlink "$file")
  case $link in /*) file=$link ;; *) file=$(dirname "$file")/$link ;; esac
done
here=$(CDPATH='' cd -- "$(dirname -- "$file")" && pwd -P) || exit 1
case $here in *\\?* | *\\\\*)
  printf '%s\\n' "Ask Marcel did not start: Bun cannot run a file in a folder with ? or \\\\ in its name. Move the skill to another folder, or change that name: $here"
  exit 1 ;;
esac
bun=
set -f
IFS=:
for place in $PATH "\${BUN_INSTALL:-$HOME/.bun}/bin" ${USUAL_PLACES.join(' ')}; do
  case $place in /*) if [ -z "$bun" ] && [ -f "$place/bun" ] && [ -x "$place/bun" ]; then bun=$place/bun; fi ;; esac
done
unset IFS BUN_OPTIONS BUN_INSPECT_PRELOAD
if [ -z "$bun" ]; then
  echo "Ask Marcel did not start: this zip needs Bun ${needed} or newer, and there is no Bun on this computer. Install it from https://bun.sh, or use the normal zip of Ask Marcel, which needs no Bun."
  exit 1
fi
exec "$bun" "--config=$here/${BUN_CONFIG}" "--tsconfig-override=$here/${BUN_TSCONFIG}" "$here/${BUN_START}" "$@"
`;

const slashes = (file: string): string => JSON.stringify(file.replaceAll('\\', '/'));

// `Bun` is not there when another program runs the file, for example Node. The file must run in an older Bun too.
const startText = (needed: string): string =>
  [
    `import { startBun, wholePlaces } from ${slashes(START_CODE)};`,
    'const bun = globalThis.Bun;',
    `const onPath = bun?.which('bun', { PATH: wholePlaces(process.env.PATH) }) ?? bun?.which('bun', { PATH: ${JSON.stringify(USUAL_PLACES.join(':'))} }) ?? undefined;`,
    'const runtime = { version: bun?.version, execPath: process.execPath, options: process.execArgv, platform: process.platform, onPath };',
    `const started = startBun(runtime, import.meta.dirname, ${JSON.stringify(needed)});`,
    "if ('problem' in started) {",
    '  process.stdout.write(`${started.problem}\\n`);',
    '  process.exitCode = 1;',
    '} else {',
    '  globalThis.askMarcelBun = started.form;',
    "  await import('./program/main.js');",
    '}',
    '',
  ].join('\n');

// The PDF library asks for its fonts by the name of its package, and goes on without them. Bun would look for that name in the
// folders above the skill, which can belong to a project. In the compiled program the name is never found.
const FONTS = 'import.meta.resolve("pdfjs-dist/package.json")';
const NO_FONTS = '(() => { throw new Error("the fonts of pdfjs-dist are not here"); })()';

// `from`: the folder of a repository. `name`: what a reader sees above the code of its files, in place of our way to it.
export type Repository = { readonly from: string; readonly name: string };

const readable = (text: string, repositories: ReadonlyArray<Repository>): string =>
  repositories.reduce((code, { from, name }) => {
    const way = path.relative(process.cwd(), from).replaceAll('\\', '/');
    return way === '' ? code : code.split(`// ${way}/`).join(`// ${name}/`);
  }, text.split(FONTS).join(NO_FONTS));

export type BunZip = {
  // The folder `bin/` of the package, which is there.
  readonly bin: string;
  // Where the build can put its own files.
  readonly work: string;
  readonly main: string;
  readonly syncChild: string;
  readonly bodyChild?: string;
  readonly token: string;
  readonly tools: ReadonlyArray<InsideTool>;
  readonly repositories: ReadonlyArray<Repository>;
  readonly needed: string;
};

const fileOf = (name: string): string => `./${name}.js`;

type Built = { readonly text: string; readonly report: BuildReport };

// Our own files name each other as they lie in the zip. They are not there yet when the first one is built.
const besideEachOther = (files: ReadonlyArray<string>): BunPlugin => ({
  name: 'ask-marcel-own-files',
  setup: (build) => {
    build.onResolve({ filter: /^\.\/[\w/-]+\.js$/ }, ({ path: file }) => (files.includes(file) ? { path: file, external: true } : undefined));
  },
});

const buildPart = async (entry: string, own: ReadonlyArray<string>, patches: ReadonlyArray<Patch>, applied: Set<string>): Promise<Built> => {
  const built = await Bun.build({ entrypoints: [entry], target: 'bun', external: ['playwright'], plugins: [besideEachOther(own), patchPlugin(patches, applied)], metafile: true });
  const [output] = built.outputs;
  if (output === undefined || !built.success || built.metafile === undefined) throw new Error(`cannot build ${entry}: ${built.logs.map(String).join('\n')}`);
  if (built.outputs.length !== 1)
    throw new Error(`${entry} gives ${built.outputs.length} files, and the zip for Bun knows only its code: ${built.outputs.map((one) => one.path).join(', ')}`);
  return { text: await output.text(), report: built.metafile };
};

// Writes the files of `bin/`, without Playwright. The report names each file whose code is in them.
export const writeBunProgram = async (zip: BunZip): Promise<BuildReport> => {
  type Part = { readonly name: string; readonly entry: string };
  const patches = patchesOf(zip.tools);
  const applied = new Set<string>();
  const tools = zip.tools.map(({ tool, entry }) => ({ name: tool, entry }));
  const bodyChild = zip.bodyChild === undefined ? [] : [{ name: 'body-child', entry: zip.bodyChild }];
  const parts: ReadonlyArray<Part> = [
    { name: 'ask-marcel', entry: zip.main },
    { name: 'convert-child', entry: zip.syncChild },
    ...bodyChild,
    { name: 'token', entry: zip.token },
    ...tools,
  ];
  const files = parts.map(({ name }) => fileOf(name));
  mkdirSync(zip.work, { recursive: true });
  mkdirSync(path.join(zip.bin, 'program'), { recursive: true });
  const [start, main] = [path.join(zip.work, 'start.ts'), path.join(zip.work, 'main.ts')];
  writeFileSync(start, startText(zip.needed));
  writeFileSync(
    main,
    oneExeEntryText(
      fileOf('ask-marcel'),
      fileOf('convert-child'),
      zip.tools.map((tool) => ({ ...tool, entry: fileOf(tool.tool) })),
      zip.bodyChild === undefined ? undefined : fileOf('body-child')
    )
  );
  const all = [{ name: `../${path.parse(BUN_START).name}`, entry: start }, { name: 'main', entry: main }, ...parts];
  const reports = await Promise.all(
    all.map(async ({ name, entry }) => {
      const { text, report } = await buildPart(entry, ['./program/main.js', ...files], patches, applied);
      writeFileSync(path.join(zip.bin, 'program', `${name}.js`), readable(text, zip.repositories));
      return Object.entries(report.outputs).map(([output, inputs]) => [`${name}/${output}`, inputs] as const);
    })
  );
  const missing = patches.filter((patch) => !applied.has(patch.name));
  if (missing.length > 0) throw new Error(`the zip for Bun: the patch ${missing.map((patch) => patch.name).join(', ')} did not apply; review the patches`);
  writeFileSync(path.join(zip.bin, BUN_CONFIG), CONFIG_TEXT);
  writeFileSync(path.join(zip.bin, BUN_TSCONFIG), '{}\n');
  writeFileSync(path.join(zip.bin, 'package.json'), `${JSON.stringify({ name: 'ask-marcel', private: true, type: 'module' })}\n`);
  writeFileSync(path.join(zip.bin, BUN_LAUNCHER), launcherText(zip.needed));
  return { outputs: Object.fromEntries(reports.flat()) };
};
