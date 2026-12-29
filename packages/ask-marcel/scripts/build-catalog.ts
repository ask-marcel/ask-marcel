#!/usr/bin/env bun
/*
 * Writes catalog/index.json from the folders of catalog/. It stops with each problem, and then writes nothing.
 * The test scripts/catalog.test.ts goes red when the file does not fit the folders.
 *
 * Usage (from packages/ask-marcel): bun run scripts/build-catalog.ts
 */
import path from 'node:path';
import { catalogProblems, indexText, readCatalog } from './catalog.ts';

const root = path.join(import.meta.dir, '..', '..', '..', 'catalog');
const catalog = readCatalog(root);
const problems = catalogProblems(catalog);
if (problems.length > 0) throw new Error(`the catalogue has a problem:\n${problems.join('\n')}`);
await Bun.write(path.join(root, 'index.json'), indexText(catalog));
await Bun.write(Bun.stdout, `build-catalog: ${catalog.folders.length} plugins in catalog/index.json\n`);
