import type { FoundTool, Tools } from './ports/tools.ts';

// The programs of the package: a run starts ask-marcel-office-sync, and the agents start ask-marcel-office-read and -write,
// which get their tokens from ask-marcel-office-auth.
export const PACKAGE_TOOLS: ReadonlyArray<string> = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];

export type ToolsFound = { readonly found: ReadonlyArray<FoundTool>; readonly missing: ReadonlyArray<string> };

// A lookup that fails counts as a missing tool: the run cannot start the program in the two cases.
export const findTools = async (tools: Tools, names: ReadonlyArray<string>): Promise<ToolsFound> => {
  const looked = await Promise.all(names.map(async (name) => ({ name, found: await tools.find(name) })));
  const placed = looked.map(({ name, found }) => ({ name, tool: found.ok ? found.value : undefined }));
  return {
    found: placed.flatMap(({ tool }) => (tool === undefined ? [] : [tool])),
    missing: placed.filter(({ tool }) => tool === undefined).map(({ name }) => name),
  };
};
