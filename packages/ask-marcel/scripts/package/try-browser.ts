/*
 * Opens a page of our own in the Edge or Chrome of the computer, with the Playwright of the package and in the way of the
 * sign-in: a profile folder of its own. It opens no page of the internet. Each try gets other folders for the temporary files
 * and the profile, because a browser can refuse one with odd signs in its name.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export type BrowserTrial = {
  // The program that runs Playwright, with its options, and variables of its own.
  readonly command: ReadonlyArray<string>;
  readonly more?: Readonly<Record<string, string>>;
  readonly playwright: string;
  readonly folder: string;
  readonly channels: ReadonlyArray<string>;
};

const codeOf = ({ playwright, folder, channels }: BrowserTrial): string => `
const { chromium } = await import(${JSON.stringify(playwright)});
for (const channel of ${JSON.stringify(channels)}) try {
  const context = await chromium.launchPersistentContext(${JSON.stringify(path.join(folder, 'profile '))} + channel, { channel, headless: true, timeout: 30000 });
  const page = await context.newPage();
  await page.setContent('<title>opened</title>');
  console.log(channel, await page.title());
  await context.close();
  process.exit(0);
} catch (error) { console.log(channel, String(error.message)); }
process.exit(1);`;

export type BrowserAnswer = { readonly isOpened: boolean; readonly hasNone: boolean; readonly output: string };

export const tryBrowser = async (trial: BrowserTrial): Promise<BrowserAnswer> => {
  mkdirSync(trial.folder, { recursive: true });
  const script = path.join(trial.folder, 'open.mjs');
  await Bun.write(script, codeOf(trial));
  const env = { ...process.env, TEMP: trial.folder, TMP: trial.folder, TMPDIR: trial.folder, ...trial.more };
  const done = Bun.spawnSync([...trial.command, script], { cwd: trial.folder, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: 120_000 });
  const output = `${done.stdout.toString()}${done.stderr.toString()}`.trim();
  return { isOpened: done.exitCode === 0, hasNone: trial.channels.every((channel) => output.includes(`Chromium distribution '${channel}' is not found`)), output };
};
