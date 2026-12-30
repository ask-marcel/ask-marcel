/*
 * The entry of the one exe of the package. ask-marcel.exe holds the Bun runtime one time, and the tools as
 * modules that load only when a command names them:
 *
 *   ask-marcel.exe <command> ...                     ask-marcel itself
 *   ask-marcel.exe tool <name> <arguments> ...       the tool <name>, with the arguments it would get alone
 *   ask-marcel.exe --sync-convert-child            the conversion child of ask-marcel-office-sync (the patch `child`)
 *   ask-marcel.exe --sync-body-child               the program of ask-marcel-office-sync that converts the bodies of mails (sync-tool.ts)
 *   ask-marcel.exe token <arguments> ...             the token helper of auth, as `tool ask-marcel-office-auth token`
 *
 * auth inside a compiled exe records that exe as its own token helper in the shared locator file
 * (~/.ask-marcel/token-helper.json: `{ execPath, compiled: true }`). Each other program that signs in reads
 * that file and starts `<execPath> token ...`, so ask-marcel.exe answers `token` as auth does.
 *
 * For `tool`, process.argv becomes [runtime, script, ...arguments], so that each tool reads its arguments as
 * a separate program does. `globalThis.askMarcelInsideTools` names the tools inside: ask-marcel starts them as
 * `ask-marcel.exe tool <name>`, and read and write start their token helper the same way (the patches `locator` and `locator-sync`).
 * A tool that starts in the work folder gets the zone of the profile there, for `today` (src/composition/tool-zone.ts).
 * `globalThis.askMarcelToolCall` gives the line that a person copies to start a tool (the patch `names`).
 *
 * The zip for Bun has the same entry, and no compiled program: its start file sets `globalThis.askMarcelBun` (see bun-zip.ts).
 */
import path from 'node:path';
import type { Patch } from './patches.ts';

// One tool inside the exe: its name, the main module of its repository, and the patches of its bundle.
export type InsideTool = { readonly tool: string; readonly entry: string; readonly patches: ReadonlyArray<Patch> };

const SRC = path.join(import.meta.dir, '..', '..', 'src');
const TOOL_CALL = path.join(SRC, 'domain', 'tool-call.ts');
const TOOL_ZONE = path.join(SRC, 'composition', 'tool-zone.ts');
const FILES = path.join(SRC, 'infra', 'files-bun.ts');

const slashes = (file: string): string => JSON.stringify(file.replaceAll('\\', '/'));

// `bodyChild`: the file of ask-marcel-office-sync with the program for the bodies of mails. The sync tool starts it with the words of
// `globalThis.askMarcelSyncBodyChild`, which must be there before a tool loads: an exe has no such file beside it.
export const oneExeEntryText = (main: string, syncChild: string, tools: ReadonlyArray<InsideTool>, bodyChild?: string): string =>
  [
    '// Made by scripts/build-package.ts: the entry of ask-marcel.exe (see scripts/package/one-exe.ts).',
    `import { toolCallOf } from ${slashes(TOOL_CALL)};`,
    'const TOOLS = {',
    ...tools.map(({ tool, entry }) => `  ${JSON.stringify(tool)}: () => import(${slashes(entry)}),`),
    '};',
    'globalThis.askMarcelInsideTools = Object.keys(TOOLS);',
    'const [program = process.execPath, ...words] = globalThis.askMarcelBun?.person ?? [];',
    'globalThis.askMarcelToolCall = (tool) => toolCallOf({ program, words, tool, platform: process.platform });',
    "globalThis.askMarcelSyncBodyChild = [process.execPath, ...(globalThis.askMarcelBun?.command.slice(1) ?? []), '--sync-body-child'];",
    "const [runtime = '', script = '', first, name = '', ...rest] = process.argv;",
    "if (first === '--sync-convert-child') {",
    `  const { answerConversion } = await import(${slashes(syncChild)});`,
    '  await Bun.write(Bun.stdout, await answerConversion(await Bun.stdin.text()));',
    ...(bodyChild === undefined
      ? []
      : ["} else if (first === '--sync-body-child') {", `  const { runBodyChild } = await import(${slashes(bodyChild)});`, '  await runBodyChild();']),
    "} else if (first === 'tool') {",
    '  const start = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined;',
    '  if (start === undefined) {',
    '    process.stderr.write(`ask-marcel: no tool "${name}" in this exe. The tools: ${Object.keys(TOOLS).join(\', \')}\\n`);',
    '    process.exit(2);',
    '  }',
    `  const [{ toolZoneIn, TOOL_ZONE }, { createBunFiles }] = await Promise.all([import(${slashes(TOOL_ZONE)}), import(${slashes(FILES)})]);`,
    '  const zone = await toolZoneIn(createBunFiles(), process.cwd(), process.env[TOOL_ZONE]);',
    '  if (zone !== undefined) process.env[TOOL_ZONE] = zone;',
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
