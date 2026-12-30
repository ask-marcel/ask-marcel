import { describe, expect, it } from 'bun:test';
import { testsFor } from './test-order.ts';

type Files = Readonly<Record<string, string>>;

const orderIn = (files: Files, file: string): ReadonlyArray<string> | undefined => testsFor([file], new Map(Object.entries(files))).get(file);

const FILES: Files = {
  'src/domain/a.ts': "import { b } from './b.ts';",
  'src/domain/b.ts': "import { a } from './a.ts';",
  'src/use-cases/z.test.ts': "import { a } from '../domain/a.ts';",
  'src/domain/b.test.ts': "import { b } from './b.ts';",
  'src/test-helpers/world.ts': "import type { B } from '../domain/b.ts';",
  'src/use-cases/a.test.ts': "import { world } from '../test-helpers/world.ts';",
  'src/domain/alone.test.ts': "import { c } from './c.ts';",
  'src/infra/a.test.ts': "import { a } from '../domain/a.ts';",
};

describe('the order of the tests for a changed file', () => {
  it('begins with those that import it, then those that come to it through other files, the closest first, and ends with the rest', () => {
    expect(orderIn(FILES, 'src/domain/a.ts')).toStrictEqual(['src/use-cases/z.test.ts', 'src/domain/b.test.ts', 'src/use-cases/a.test.ts', 'src/domain/alone.test.ts']);
  });

  it('has every test of the core one time, for a file that no test comes to as well', () => {
    const core = ['src/domain/alone.test.ts', 'src/domain/b.test.ts', 'src/use-cases/a.test.ts', 'src/use-cases/z.test.ts'];

    expect(orderIn(FILES, 'src/domain/c.ts')).toStrictEqual(core);
    expect(orderIn(FILES, 'src/domain/b.ts')?.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(core);
  });

  it('is the same in whatever order the files were read', () => {
    const turned = Object.fromEntries(Object.entries(FILES).toReversed());

    expect(orderIn(turned, 'src/domain/a.ts')).toStrictEqual(orderIn(FILES, 'src/domain/a.ts'));
  });
});
