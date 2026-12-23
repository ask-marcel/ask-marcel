/*
 * The entry of the one exe of the package. auto-chef.exe holds the Bun runtime one time, and the tools as
 * modules that load only when a command names them:
 *
 *   auto-chef.exe <command> ...                     auto-chef itself
 *   auto-chef.exe tool <name> <arguments> ...       the tool <name>, with the arguments it would get alone
 *   auto-chef.exe --decant-convert-child            the conversion child of decant (the patch `child`)
 *   auto-chef.exe token <arguments> ...             the token helper of auth, as `tool ask-marcel-office-auth token`
 *
 * auth inside a compiled exe records that exe as its own token helper in the shared locator file
 * (~/.ask-marcel/token-helper.json: `{ execPath, compiled: true }`). Each other program that signs in reads
 * that file and starts `<execPath> token ...`, so auto-chef.exe answers `token` as auth does.
 *
 * For `tool`, process.argv becomes [runtime, script, ...arguments], so that each tool reads its arguments as
 * a separate program does. `globalThis.autoChefInsideTools` names the tools inside: auto-chef starts them as
 * `auto-chef.exe tool <name>`, and read and write start their token helper the same way (the patches `locator` and `locator-decant`).
 */
import type { Patch } from './patches.ts';

// One tool inside the exe: its name, the main module of its repository, and the patches of its bundle.
export type InsideTool = { readonly tool: string; readonly entry: string; readonly patches: ReadonlyArray<Patch> };

const slashes = (file: string): string => JSON.stringify(file.replaceAll('\\', '/'));

export const oneExeEntryText = (main: string, decantChild: string, tools: ReadonlyArray<InsideTool>): string =>
  [
    '// Made by scripts/build-package.ts: the entry of auto-chef.exe (see scripts/package/one-exe.ts).',
    'const TOOLS = {',
    ...tools.map(({ tool, entry }) => `  ${JSON.stringify(tool)}: () => import(${slashes(entry)}),`),
    '};',
    'globalThis.autoChefInsideTools = Object.keys(TOOLS);',
    "const [runtime = '', script = '', first, name = '', ...rest] = process.argv;",
    "if (first === '--decant-convert-child') {",
    `  const { answerConversion } = await import(${slashes(decantChild)});`,
    '  await Bun.write(Bun.stdout, await answerConversion(await Bun.stdin.text()));',
    "} else if (first === 'tool') {",
    '  const start = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;',
    '  if (start === undefined) {',
    '    process.stderr.write(`auto-chef: no tool "${name}" in this exe. The tools: ${Object.keys(TOOLS).join(\', \')}\\n`);',
    '    process.exit(2);',
    '  }',
    '  process.argv = [runtime, script, ...rest];',
    '  await start();',
    "} else if (first === 'token' && Object.hasOwn(TOOLS, 'ask-marcel-office-auth')) {",
    "  await TOOLS['ask-marcel-office-auth']();",
    '} else {',
    `  await import(${slashes(main)});`,
    '}',
    '',
  ].join('\n');

// The patches of all the tools, each one time (two tools can share a patch).
export const patchesOf = (tools: ReadonlyArray<InsideTool>): ReadonlyArray<Patch> =>
  new Map(tools.flatMap(({ patches }) => patches).map((patch) => [patch.name, patch])).values().toArray();
