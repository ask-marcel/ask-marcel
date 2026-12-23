/*
 * No real sign-in in `bun test`.
 *
 * The program of the package starts the tools of the office CLI, and they read and write the mail and the files of the
 * person who is signed in on this computer. A test that starts the program for real, or that forgets a fake, must
 * never come to that sign-in, whatever it forgets.
 *
 * Wired two times: in `bunfig.toml` under `[test] preload`, for each `bun test` here and in CI, and as `--preload` in the
 * command of `stryker.conf.json`, because the sandbox of the mutation tests has no `bunfig.toml`.
 *
 * - The token helper is a program that does not exist, so no tool gets a token from it.
 * - The variables that hold a token are gone.
 * - The home folder is one that does not exist, so a tool finds no sign-in there.
 * - Bun keeps no cache of the programs that a test starts: it would make the home folder.
 *
 * A program that a test starts without `env` gets the environment from before this file. So hand over `process.env`,
 * or a copy of it, to each program that a test starts and that can start a tool.
 */
import { tmpdir } from 'node:os';
import path from 'node:path';

// Not made: a folder that is not there is empty, and a run that is killed leaves nothing.
const home = path.join(tmpdir(), `ask-marcel-no-home-${process.pid}`);

for (const name of Object.keys(process.env)) if (name.startsWith('ASKMARCEL_TOKEN_')) delete process.env[name];
process.env['ASKMARCEL_TOKEN_COMMAND'] = path.join(home, 'no-token-helper');
process.env['HOME'] = home;
process.env['USERPROFILE'] = home;
process.env['BUN_RUNTIME_TRANSPILER_CACHE_PATH'] = '0';
