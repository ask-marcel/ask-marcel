import type { BuildReport } from './notices.ts';
import type { Patch } from './patches.ts';
import { patchPlugin } from './patches.ts';

// `target` is the Bun target of the platform, for example bun-windows-x64, bun-linux-x64 or bun-darwin-arm64.
export type Exe = { readonly entry: string; readonly outfile: string; readonly target: Bun.Build.CompileTarget; readonly patches: ReadonlyArray<Patch> };

// One program with the Bun runtime inside, so that the machine needs no Bun. Bun builds the program of each
// platform on this machine. Playwright stays outside the program (bin/node_modules). Every patch must apply, or
// the build stops. The report names each file that is in the program.
export const compileExe = async (exe: Exe): Promise<BuildReport> => {
  const applied = new Set<string>();
  const built = await Bun.build({
    entrypoints: [exe.entry],
    compile: { target: exe.target, outfile: exe.outfile },
    external: ['playwright', 'playwright-core'],
    plugins: [patchPlugin(exe.patches, applied)],
    minify: true,
    metafile: true,
  });
  if (!built.success) throw new Error(`cannot build ${exe.outfile}: ${built.logs.map(String).join('\n')}`);
  const missing = exe.patches.filter((patch) => !applied.has(patch.name));
  if (missing.length > 0) throw new Error(`${exe.outfile}: the patch ${missing.map((patch) => patch.name).join(', ')} did not apply; review the patches`);
  if (built.metafile === undefined) throw new Error(`${exe.outfile}: the bundler gave no report of the files inside`);
  return built.metafile;
};
