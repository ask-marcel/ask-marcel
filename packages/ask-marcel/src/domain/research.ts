// The text of one `## <name>` section of the rules of a plugin. The section ends at the next `## ` heading. An
// empty section is no section.
export const sectionOf = (rules: string, heading: string): string | undefined => {
  const lines = rules.split('\n');
  const start = lines.indexOf(heading);
  if (start === -1) return undefined;
  const after = lines.slice(start + 1);
  const end = after.findIndex((line) => line.startsWith('## '));
  const text = after
    .slice(0, end === -1 ? after.length : end)
    .join('\n')
    .trim();
  return text === '' ? undefined : text;
};

// The text of the `## Research` section of the rules: the commands or the MCP tools that an agent
// can call for research, their limits and an example.
export const researchOf = (rules: string): string | undefined => sectionOf(rules, '## Research');
