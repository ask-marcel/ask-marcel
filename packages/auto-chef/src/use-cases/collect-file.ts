import { ok } from '../domain/result.ts';
import type { Collect, CollectSummary } from './collect.ts';
import type { Files } from './ports/files.ts';
import { writeFiles } from './write-files.ts';

// The text of the file while a collect runs. It is not a collect summary, so `changes`, `plan` and `done` refuse it.
const NOT_DONE = 'the collect is not done\n';
const STEP = 'writeCollect';

type Deps = { readonly files: Files; readonly outFile: string; readonly render: (summary: CollectSummary) => string; readonly collect: Collect };

// `collect --out <file>`: the program writes the summary itself. A shell that writes the output to a file can change the
// text: Windows PowerShell 5.1 reads it in the code page of the console, and damages each letter that is not ASCII. The
// file loses the summary of the last collect first, so that a collect that stops never leaves an old one to read.
export const createCollectToFile =
  ({ files, outFile, render, collect }: Deps): Collect =>
  async (plugins) => {
    const started = await writeFiles(files, STEP, [[outFile, NOT_DONE]]);
    if (!started.ok) return started;
    const summary = await collect(plugins);
    if (!summary.ok) return summary;
    const written = await writeFiles(files, STEP, [[outFile, `${render(summary.value)}\n`]]);
    return written.ok ? ok(summary.value) : written;
  };
