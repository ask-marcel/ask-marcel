// The processes that a program started, from the output of `ps -A -o pid=,ppid=`: one line for each process, with
// its id and the id of its parent. A process whose parent ended is no longer in the tree.

const LINE = /^ *(\d+) +(\d+) *$/gm;

// The children of the process first, then their children.
export const descendantsOf = (root: number, ps: string): ReadonlyArray<number> => {
  const links = ps
    .matchAll(LINE)
    .map(([, pid, parent]) => ({ pid: Number(pid), parent: Number(parent) }))
    .toArray();
  const known = new Set<number>();
  let parents: ReadonlySet<number> = new Set([root]);
  while (parents.size > 0) {
    const children = links.filter((link) => parents.has(link.parent) && !known.has(link.pid)).map((link) => link.pid);
    for (const child of children) known.add(child);
    parents = new Set(children);
  }
  return [...known].filter((pid) => pid !== root);
};
