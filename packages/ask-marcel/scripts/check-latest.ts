#!/usr/bin/env bun
/*
 * Goes red when latest.json and the public releases do not fit (scripts/latest-check.ts). The workflow branches.yml runs it one time
 * a day. It is no gate of a pull request.
 *
 * Usage (from packages/ask-marcel): gh api "repos/<owner>/<name>/releases?per_page=100" | bun --no-install scripts/check-latest.ts
 */
import path from 'node:path';
import { latestProblem } from './latest-check.ts';

const releases: unknown = await Bun.stdin.json();
if (!Array.isArray(releases)) throw new TypeError('GitHub did not give a list of releases.');
const problem = latestProblem(await Bun.file(path.join(import.meta.dir, '..', '..', '..', 'latest.json')).text(), releases, Date.now());
if (problem !== undefined) throw new Error(problem);
await Bun.write(Bun.stdout, 'check-latest: latest.json names the newest public release\n');
