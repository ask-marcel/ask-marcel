// The name of a public version of Ask Marcel: `test-2` for a test version, `0.1.0` for a normal one. Only `releaseOf` makes one.
export type Release = string & { readonly __brand: 'Release' };

const TEST = /^test-([1-9]\d{0,3})$/;
const NUMBERS = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

// Four numbers, the most important first. A test version is before every normal version, also before 0.0.0.
const rankOf = (name: string): ReadonlyArray<number> | undefined => {
  const test = TEST.exec(name);
  if (test !== null) return [0, 0, 0, Number(test[1])];
  const numbers = NUMBERS.exec(name);
  return numbers === null ? undefined : [1, ...numbers.slice(1).map(Number)];
};

export const releaseOf = (name: unknown): Release | undefined => (typeof name === 'string' && rankOf(name) !== undefined ? (name as Release) : undefined);

export const isTest = (release: Release): boolean => TEST.test(release);

export const isNewer = (release: Release, than: Release): boolean => {
  const [ours, theirs] = [rankOf(release) ?? [], rankOf(than) ?? []];
  const at = ours.findIndex((value, index) => value !== theirs[index]);
  return at !== -1 && Number(ours[at]) > Number(theirs[at]);
};
