/*
 * Build-time patches of the bundled tools. The tool repositories do not change: each patch replaces one
 * text in the bundle that `bun build --compile` makes, and the build stops when that text is not found
 * exactly once, because then the tool changed and the patch needs a new review.
 *
 * The package is one exe, ask-marcel.exe, that also holds ask-marcel-office-sync and the three office tools
 * (`ask-marcel.exe tool <name> ...`, see one-exe.ts):
 *
 *   playwright-auth
 *                auth loads Playwright with `import('playwright')` for the sign-in. An exe cannot hold
 *                Playwright, so the exe loads it from bin/node_modules, next to the exe. The same patch
 *                as the build script of the ask-marcel skill. ask-marcel-office-sync opens no browser: it gets its token
 *                from the token helper, as read and write do.
 *   locator, locator-sync
 *                read and write find the token helper (ask-marcel-office-auth token) in a locator file
 *                or on the PATH. ask-marcel-office-sync holds its own copy of read and write, built to JavaScript. The
 *                locator file is shared with each other program that signs in, so inside the one exe the
 *                two patches make all of them start the same exe:
 *                `ask-marcel.exe tool ask-marcel-office-auth token ...`. ASKMARCEL_TOKEN_COMMAND still wins.
 *   names        A message of the tools names the sign-in command, for example `ask-marcel-office-auth login`. Nobody
 *                who has only the zip can run that name, so inside the one exe the message gives the whole
 *                line for a terminal: `"<path>/ask-marcel" tool ask-marcel-office-auth login` (see one-exe.ts).
 *                The copy of read and write in ask-marcel-office-sync keeps the short name in its own hints.
 *   child        ask-marcel-office-sync converts each file in a child process that it starts as
 *                `<runtime> <folder>/convert-child.ts`. An exe has no such file, so the child is the
 *                same exe with the flag --sync-convert-child (see one-exe.ts).
 *   browser-installer
 *                auth installs the browser with a script of Playwright, and the exe is then the runtime of that
 *                script and of the scripts that it starts. As a runtime, the exe reads the settings files of Bun in
 *                the folder where it starts: compile.ts switches that off only for our own code. So it starts in
 *                the folder of Playwright. INIT_CWD keeps the folder of the user: from it, Playwright takes a relative
 *                PLAYWRIGHT_BROWSERS_PATH.
 *   playwright-place
 *                auth asks two places for the folder of playwright-core. The exe finds Playwright only beside itself, in
 *                bin/node_modules. When it is not there, auth says that it is missing.
 *
 * The zip for Bun (bun-zip.ts) has the same patches. There, Bun is the program, so what starts Ask Marcel again gets the words of
 * `globalThis.askMarcelBun`, and Playwright is found from the folder of our files: the two patches with BUN_ in their name.
 */
import type { BunPlugin } from 'bun';

export type Patch = { readonly name: string; readonly file: RegExp; readonly from: string; readonly to: string };

// The words between Bun and the command, in the zip for Bun. The one exe has none.
const START_WORDS = '...(globalThis.askMarcelBun?.command.slice(1) ?? [])';
const START_WORDS_TS = '...((globalThis as { askMarcelBun?: { command: ReadonlyArray<string> } }).askMarcelBun?.command.slice(1) ?? [])';

const FROM_EXE = 'require("node:path").join(require("node:path").dirname(process.execPath),"node_modules","playwright","index.mjs")';

export const PLAYWRIGHT_SOURCE: Patch = { name: 'playwright-auth', file: /playwright-loader\.ts$/, from: "import('playwright')", to: `import(${FROM_EXE})` };
export const LOCATOR: Patch = {
  name: 'locator',
  file: /token-helper-locator\.ts$/,
  from: 'const recorded = await fromLocatorFile(deps, paths);',
  to: [
    "if ((globalThis as { askMarcelInsideTools?: ReadonlyArray<string> }).askMarcelInsideTools?.includes('ask-marcel-office-auth') === true) {",
    `    return ok({ command: deps.execPath, args: [${START_WORDS_TS}, 'tool', 'ask-marcel-office-auth', 'token'] });`,
    '  }',
    '  const recorded = await fromLocatorFile(deps, paths);',
  ].join('\n'),
};
export const LOCATOR_BUNDLE: Patch = {
  name: 'locator-sync',
  file: /@ask-marcel[\\/]office-(?:read|write)[\\/]dist[\\/]index\.js$/,
  from: 'const recorded = await fromLocatorFile(deps, paths);',
  to: [
    'if (globalThis.askMarcelInsideTools?.includes("ask-marcel-office-auth") === true) {',
    `    return { ok: true, value: { command: deps.execPath, args: [${START_WORDS}, "tool", "ask-marcel-office-auth", "token"] } };`,
    '  }',
    '  const recorded = await fromLocatorFile(deps, paths);',
  ].join('\n'),
};
export const NAMES: Patch = {
  name: 'names',
  file: /[\\/]domain[\\/]bin-names\.ts$/,
  from: 'names.bins[role])',
  // A function, because `$` has a meaning in a replacement text, and a path can hold it.
  to: [
    '() => {',
    '    const call = (globalThis as { askMarcelToolCall?: (tool: string) => string }).askMarcelToolCall;',
    "    return role === 'auth' && call !== undefined ? call(names.bins[role]) : names.bins[role];",
    '  })',
  ].join('\n'),
};
export const CHILD: Patch = {
  name: 'child',
  file: /convert-in-child\.ts$/,
  from: 'options.spawn([process.execPath, CHILD_SCRIPT],',
  to: `options.spawn([process.execPath, ${START_WORDS_TS}, '--sync-convert-child'],`,
};
export const BROWSER_INSTALLER: Patch = {
  name: 'browser-installer',
  file: /browser-installer\.ts$/,
  from: "runner.run(execPath, [join(core, 'cli.js'), ...args], {",
  to: "((process.env['INIT_CWD'] ??= process.cwd()), process.chdir(core), runner).run(execPath, [join(core, 'cli.js'), ...args], {",
};
// `folder`: the code that gives the folder which has node_modules in it.
const playwrightIn = (folder: string): Patch => ({
  name: 'playwright-place',
  file: /playwright-browsers\.ts$/,
  from: 'export const findPlaywrightCore = (places: ReadonlyArray<string>): string | undefined => {',
  to: [
    'export const findPlaywrightCore = (_places: ReadonlyArray<string>): string | undefined => {',
    `  const beside = join(${folder}, 'node_modules', 'playwright-core');`,
    "  return createRequire(process.execPath)('node:fs').existsSync(join(beside, 'package.json')) ? beside : undefined;",
    '};',
    'export const findInPlaces = (places: ReadonlyArray<string>): string | undefined => {',
  ].join('\n'),
});
export const PLAYWRIGHT_PLACE = playwrightIn('dirname(process.execPath)');
// Our files are in bin/program, so node_modules is one folder up.
export const BUN_PLAYWRIGHT_PLACE = playwrightIn('dirname(import.meta.dir)');
export const BUN_PLAYWRIGHT_SOURCE: Patch = { ...PLAYWRIGHT_SOURCE, to: 'import(join(import.meta.dir, "..", "node_modules", "playwright", "index.mjs"))' };

// The loader of a file: TypeScript for the sources, JavaScript for a built package.
const loaderOf = (path: string): 'ts' | 'js' => (path.endsWith('.ts') ? 'ts' : 'js');

// A Bun plugin that applies the patches and records each one it applied.
export const patchPlugin = (patches: ReadonlyArray<Patch>, applied: Set<string>): BunPlugin => ({
  name: 'ask-marcel-package-patches',
  setup: (build) => {
    for (const patch of patches) {
      build.onLoad({ filter: patch.file }, async (args) => {
        const text = await Bun.file(args.path).text();
        if (text.split(patch.from).length !== 2) throw new Error(`patch ${patch.name}: the text is not in ${args.path} exactly once; review the patch`);
        applied.add(patch.name);
        return { loader: loaderOf(args.path), contents: text.split(patch.from).join(patch.to) };
      });
    }
  },
});
