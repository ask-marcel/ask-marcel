import { err, ok } from '../domain/result.ts';
import type { FoundTool, Tools } from '../use-cases/ports/tools.ts';

const OWN_EXE = 'C:/auto-chef/bin/auto-chef.exe';

// A tool of the package: inside auto-chef.exe, started as `auto-chef.exe tool <name>`, with its version from VERSION.json.
export const packagedTool = (tool: string): FoundTool => ({ tool, path: OWN_EXE, place: 'package', version: '1.0.0', command: [OWN_EXE, 'tool', tool] });

// A tool that only the PATH has: its own program, whose version auto-chef does not know.
export const toolOnPath = (tool: string): FoundTool => ({ tool, path: `C:/tools/${tool}.exe`, place: 'path', version: 'unknown', command: [`C:/tools/${tool}.exe`] });

// A machine with the named tools in the package folder, the named tools on the PATH, and the named
// tools whose lookup fails.
export const createToolsFake = (packaged: ReadonlyArray<string>, onPath: ReadonlyArray<string> = [], failing: ReadonlyArray<string> = []): Tools => ({
  find: async (tool) => {
    if (failing.includes(tool)) return err({ kind: 'lookup-failed', tool, message: `cannot look for ${tool}` });
    if (packaged.includes(tool)) return ok(packagedTool(tool));
    return ok(onPath.includes(tool) ? toolOnPath(tool) : undefined);
  },
});
