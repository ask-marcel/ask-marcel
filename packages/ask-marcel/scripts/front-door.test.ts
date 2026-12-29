import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The pages that a new reader opens first. Release texts send to `#remove-ask-marcel` of the README, so this heading
// must stay there, with a way to the table of the jobs.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const docs = readdirSync(path.join(ROOT, 'docs')).filter((file) => file.endsWith('.md'));
const pages = ['README.md', 'SECURITY.md', ...docs.map((file) => `docs/${file}`)];
const textOf = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
const anchorOf = (heading: string): string =>
  heading
    .toLowerCase()
    .replaceAll(/[^\w\- ]/g, '')
    .replaceAll(' ', '-');
const anchorsOf = (file: string): ReadonlyArray<string> => Array.from(textOf(file).matchAll(/^#+ (.+)$/gm), ([, heading = '']) => anchorOf(heading));
const linksOf = (file: string): ReadonlyArray<string> =>
  Array.from(textOf(file).matchAll(/(?:\]\(|href="|src="|srcset=")([^)"]+)/g), ([, link = '']) => link).filter((link) => !link.startsWith('https://'));

const isGood = (page: string, link: string): boolean => {
  const [file = '', anchor] = link.split('#', 2);
  const target = file === '' ? page : path.join(path.dirname(page), file);
  return existsSync(path.join(ROOT, target)) && (anchor === undefined || anchorsOf(target).includes(anchor));
};

describe('the README and the pages of docs/', () => {
  it('each link to a file or a heading of this repository finds it', () => {
    const links = pages.flatMap((page) => linksOf(page).map((link) => [page, link] as const));

    expect(links.length).toBeGreaterThan(20);
    expect(links.filter(([page, link]) => !isGood(page, link))).toEqual([]);
  });

  it('the README leads to each page', () => {
    const links = new Set(linksOf('README.md').map((link) => link.split('#', 1)[0]));

    for (const page of pages.slice(1)) expect([page, links.has(page)]).toEqual([page, true]);
  });

  it('the address that the release texts name for the removal stays, with a way to the table', () => {
    const removal = textOf('README.md').split('\n## Remove Ask Marcel\n', 2)[1]?.split('\n## ', 1)[0] ?? '';

    expect(removal).toContain('docs/remove.md#stop-the-background-update-by-hand');
  });
});
