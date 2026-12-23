#!/usr/bin/env bun
/*
 * Word limits of the skill text (the owner's rules, 30 Nov and 1 Dec 2026): the agent reads these files at
 * the start of each run, so none of them can grow with no stop. A new rule must replace an old one.
 *
 *   skills/ask-marcel/INSTRUCTIONS.md   4,000 words (the neutral text that every agent reads)
 *   skills/ask-marcel/SKILL.md            500 words (the entry file, kept thin)
 *   skills/ask-marcel/INSTALL.md          500 words (what an agent does with the zip)
 *   skills/ask-marcel/references/*.md   2,000 words each
 *
 * A word is a run of characters with no space between them, as `wc -w` counts it.
 *
 * Usage (from packages/ask-marcel):
 *   bun run scripts/check-skill-words.ts             # the skill folder of this repository
 *   bun run scripts/check-skill-words.ts --selftest  # planted files: the gate must fail on a file over its limit
 *
 * Exit codes:
 *   0  each file is at or under its limit
 *   1  a file is over its limit, the skill folder has no SKILL.md, or the self-test did not see the gate fail
 */
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const MAIN_LIMITS: ReadonlyArray<{ readonly name: string; readonly limit: number }> = [
  { name: 'INSTRUCTIONS.md', limit: 4000 },
  { name: 'SKILL.md', limit: 500 },
  { name: 'INSTALL.md', limit: 500 },
];
const REFERENCE_LIMIT = 2000;

type Measured = { readonly file: string; readonly words: number; readonly limit: number };

const wordsOf = async (file: string): Promise<number> => {
  const text = await Bun.file(file).text();
  return text.split(/\s+/).filter((word) => word !== '').length;
};

const measure = async (skill: string): Promise<ReadonlyArray<Measured>> => {
  const references = path.join(skill, 'references');
  const mains = MAIN_LIMITS.map(({ name, limit }) => ({ file: path.join(skill, name), limit }));
  const present = await Promise.all(mains.map(async (main) => ({ ...main, there: await Bun.file(main.file).exists() })));
  const referenceNames = readdirSync(references, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.md'));
  const all = [
    ...present.filter(({ there }) => there).map(({ file, limit }) => ({ file, limit })),
    ...referenceNames.map((entry) => ({ file: path.join(references, entry.name), limit: REFERENCE_LIMIT })),
  ];
  return Promise.all(all.map(async ({ file, limit }) => ({ file, limit, words: await wordsOf(file) })));
};

const check = async (skill: string): Promise<boolean> => {
  const measured = await measure(skill);
  const over = measured.filter(({ words, limit }) => words > limit);
  for (const { file, words, limit } of measured) console.log(`  ${file}  ${words} / ${limit} words`);
  for (const { file, words, limit } of over) console.error(`skill-words: ${file} has ${words} words, over its limit of ${limit}. Replace an old rule; do not add one.`);
  return over.length === 0;
};

// Each main file and one reference at its limit pass; each of them one word over its limit fails.
const selftest = async (): Promise<boolean> => {
  const root = mkdtempSync(path.join(tmpdir(), 'skill-words-'));
  try {
    mkdirSync(path.join(root, 'references'));
    const plant = (name: string, words: number): void => writeFileSync(path.join(root, name), 'word '.repeat(words));
    const all = [...MAIN_LIMITS, { name: path.join('references', 'plan.md'), limit: REFERENCE_LIMIT }];
    for (const { name, limit } of all) plant(name, limit);
    let passed = await check(root);
    for (const { name, limit } of all) {
      plant(name, limit + 1);
      passed &&= !(await check(root));
      plant(name, limit);
    }
    return passed;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const skill = path.join(process.cwd(), '..', '..', 'skills', 'ask-marcel');
const hasSkill = await Bun.file(path.join(skill, 'SKILL.md')).exists();
if (!hasSkill && !process.argv.includes('--selftest')) console.error(`skill-words: no SKILL.md in ${skill}`);
const passed = process.argv.includes('--selftest') ? await selftest() : hasSkill && (await check(skill));
console.log(passed ? 'skill-words: ok' : 'skill-words: FAILED');
process.exit(passed ? 0 : 1);
