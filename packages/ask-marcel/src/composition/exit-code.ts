// What a script that starts a command reads back, the same numbers as ask-marcel-office-sync.
export const EXIT_DONE = 0;
export const EXIT_STOPPED = 1;
export const EXIT_BAD_OPTIONS = 2;
// `backup`: the owner must say yes to the folder first. `collect`: a plugin failed. `check`: the workspace is not ready. `write plan`: a line is refused. `write apply`: a
// line is not done.
export const EXIT_DONE_WITH_FAILURES = 3;

export type CollectOutcome = { readonly ok: boolean; readonly storeBusy: boolean; readonly sources: ReadonlyArray<{ readonly status: 'done' | 'failed' | 'busy' }> };

// A store that was not updated stops the run. A failed plugin does not: the plan names it as a source that was not read.
// A busy store does not stop the run either: the plan uses the store as it is, and the cursor does not move.
export const exitCodeOfCollect = (outcome: CollectOutcome): number => {
  if (outcome.storeBusy) return EXIT_DONE_WITH_FAILURES;
  if (!outcome.ok) return EXIT_STOPPED;
  return outcome.sources.some((source) => source.status === 'failed') ? EXIT_DONE_WITH_FAILURES : EXIT_DONE;
};

// The batch holds the good lines also when one is refused: the answer names each refused line.
export const exitCodeOfWritePlan = (summary: { readonly refused: ReadonlyArray<unknown> }): number => (summary.refused.length === 0 ? EXIT_DONE : EXIT_DONE_WITH_FAILURES);

// A line that is not done (stayed, failed, unknown, partial, refused) needs the owner: the answer names each one.
export const exitCodeOfWriteApply = (summary: { readonly notDone: ReadonlyArray<unknown> }): number => (summary.notDone.length === 0 ? EXIT_DONE : EXIT_DONE_WITH_FAILURES);

// A line that is not back, or a line that possibly changed Microsoft 365 with no undo, is for the owner to look at.
export const exitCodeOfWriteUndo = (summary: { readonly lines: ReadonlyArray<{ readonly complete: boolean }>; readonly noUndo: ReadonlyArray<unknown> }): number =>
  summary.noUndo.length === 0 && summary.lines.every((line) => line.complete) ? EXIT_DONE : EXIT_DONE_WITH_FAILURES;

// Nothing was written yet: the zip has no password, and the folder is in a cloud. Only this answer has `ask`.
export const exitCodeOfBackup = (summary: object): number => ('ask' in summary ? EXIT_DONE_WITH_FAILURES : EXIT_DONE);
