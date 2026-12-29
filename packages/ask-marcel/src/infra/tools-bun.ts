import { existsSync } from 'node:fs';
import path from 'node:path';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Tools } from '../use-cases/ports/tools.ts';

// The program of the package: ask-marcel.exe on Windows, ask-marcel on Linux and Mac.
const OWN_PROGRAMS: ReadonlySet<string> = new Set(['ask-marcel.exe', 'ask-marcel']);

// The program of the package, or undefined. Under `bun run src/main.ts` the program is bun, whose folder can hold
// the global bins of bun: that folder is not a package.
export const ownProgramOf = (execPath: string): string | undefined => (OWN_PROGRAMS.has(path.basename(execPath).toLowerCase()) ? execPath : undefined);

// The program of a tool in the folder of the package, with the extension of the program of the package (.exe on
// Windows, none on Linux and Mac), or undefined.
export const packagedPathOf = (ownProgram: string | undefined, tool: string): string | undefined => {
  if (ownProgram === undefined) return undefined;
  const program = path.join(path.dirname(ownProgram), `${tool}${path.extname(ownProgram)}`);
  return existsSync(program) ? program : undefined;
};

// The version of each tool in VERSION.json, as `<version> (<commit>)`. A text that is not JSON gives none.
export const toolVersionsOf = (text: string): Readonly<Record<string, string>> => {
  const tools = jsonFieldsOf(JSON.stringify(jsonFieldsOf(text).tools ?? {}));
  return Object.fromEntries(
    Object.entries(tools).flatMap(([tool, entry]) => {
      if (typeof entry !== 'object' || entry === null) return [];
      const { version, commit } = entry as Record<string, unknown>;
      return [[tool, `${typeof version === 'string' ? version : 'unknown'} (${String(commit)})`]];
    })
  );
};

// Where the tools of the package are: `inside` names the tools that the program of the package holds; a tool that
// is not inside can be its own program in the same folder. `start`: the words that start the package, when they are more than
// its program (the zip for Bun).
export type ToolPlaces = { readonly ownProgram: string | undefined; readonly inside: ReadonlyArray<string>; readonly start?: ReadonlyArray<string> };

export type BunToolsOptions = ToolPlaces & { readonly versions: Readonly<Record<string, string>> };

// The command that starts a tool: ask-marcel.exe tool <name> for a tool inside it, the exe of the tool in its
// folder, else the bare name, which the PATH resolves.
export const commandOf = (places: ToolPlaces, tool: string): ReadonlyArray<string> => {
  if (places.ownProgram !== undefined && places.inside.includes(tool)) return [...(places.start ?? [places.ownProgram]), 'tool', tool];
  return [packagedPathOf(places.ownProgram, tool) ?? tool];
};

// The tools inside ask-marcel.exe, then the exes in its folder, then the PATH. `Bun.which` reads the PATH the way the shell does,
// and answers null for a program that is not there without a throw, so no error comes from here.
export const createBunTools = (options: BunToolsOptions): Tools => ({
  find: async (tool) => {
    const [program = tool, ...rest] = commandOf(options, tool);
    if (program !== tool) {
      const file = options.start?.[0] === program ? (options.ownProgram ?? program) : program;
      return ok({ tool, path: file, place: 'package', version: options.versions[tool] ?? 'unknown', command: [program, ...rest] });
    }
    const onPath = Bun.which(tool);
    return ok(onPath === null ? undefined : { tool, path: onPath, place: 'path', version: 'unknown', command: [onPath] });
  },
});
