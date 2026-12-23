# Lessons

Append-only journal of the team. Entries: `[mistake]`, `[decision]`, `[gotcha]`.

- [gotcha] 2026-11-17: Stryker with the command runner and `incremental: true` keeps old survivors for files whose tests changed. Run `bunx stryker run --force` to get the true score of a file.
- [gotcha] 2026-11-17: Bun `toEqual` ignores `undefined` items in an array, so a mutant that adds such an item survives. Change the shape of the code (one pass for each state) so that the mutant cannot hide.
- [gotcha] 2026-11-17: `bunx prettier --write` does not use the project options (they are in `eslint.config.js`) and wraps the lines of existing tests. Use `bunx eslint --fix <file>`.
- [gotcha] 2026-11-17: On Windows, `Bun.spawn(['decant', ...])` finds a fake `decant.cmd` that is first on the PATH. A real run with a fake must write a marker file to prove which program ran.
- [gotcha] 2026-12-01: An exe of `bun build --compile` has no source files on disk (`import.meta.dir` is `B:\~BUN\root`). A tool that starts `process.execPath <script>` or reads a file next to its module breaks in the exe; check each tool for both before you bundle it, and run the exe with a PATH that has only the Windows folders.
- [decision] 2026-12-03: The project is renamed from auto-claw to auto-chef (the owner's decision): the package, the skill, the program, the workspace folder, the zip, the tag and the signing variables. The entries above keep the old name. The old commits keep it too: the ruleset forbids a history rewrite.
- [gotcha] 2026-12-03: In the Bash tool of this machine, a `\n` in a heredoc can reach a file as a real line break. Write test texts as an array of lines that a join puts together, or with the Write and Edit tools.
- [gotcha] 2026-12-17: `thread_id` in the message index of decant is a hash that decant makes, not the Graph conversation id. The conversation ids of a thread are in `conversation_ids` of `threads.jsonl`. `message_id` is the Graph id of the last sync, and it changes when the message moves.
- [decision] 2026-12-22: The project is renamed from auto-chef to ask-marcel (the owner's decision), and the workspace folder to `.marcel`. The program moves an old folder itself (`src/use-cases/move-workspace.ts`). The old name stays only where code reads an old workspace, in the entries above and in the changelog of 0.1.0.
