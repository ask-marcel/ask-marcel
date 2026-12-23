/*
 * The field `tested` of VERSION.json. The zip holds VERSION.json, so the field cannot change after the test of the zip:
 * it names the rule of the release, not a result. The release workflow publishes nothing before the smoke test of each
 * zip passes, so the sentence is true for each public zip. `run` is the address of that run. A zip of another build
 * (a local one, or a rehearsal of the workflow) says that the build tested nothing.
 */
export type Tested = { readonly tested: string; readonly run?: string };

const RUN = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/;

// `system`: the system of the smoke test, for example `macOS arm64`. `run`: the address of the release run, or undefined.
export const testedOf = (system: string, run: string | undefined): Tested => {
  if (run === undefined) return { tested: 'not by the build' };
  if (!RUN.test(run)) throw new Error(`--release-run needs the address of a GitHub Actions run, not "${run}"`);
  return { tested: `published only after the smoke test on ${system} in this release run`, run };
};
