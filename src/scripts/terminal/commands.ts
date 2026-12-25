const aliases: Readonly<Record<string, string>> = Object.freeze({
  h: 'help',
  '?': 'help',
  usage: 'help',
  cmds: 'help',
  commands: 'help',
  cls: 'clear',
  dir: 'ls',
  ll: 'ls',
  la: 'ls',
  cprod: 'cd product',
  cproj: 'cd projects',
  cdiff: 'cd diff',
  cpolicies: 'cd policies',
  cdocs: 'cd docs',
  cabout: 'about',
  quit: 'exit',
  '..': 'cd ..',
});
const aliasNames = Object.keys(aliases).sort((a, b) => a.localeCompare(b));

export const parseCommand = (input: string) => {
  const [name = '', ...args] = input.trim().split(/\s+/);
  const head = name.toLowerCase();
  if (!Object.hasOwn(aliases, head)) return { command: head, args };
  const [command = '', ...prefix] = aliases[head]!.split(' ');
  return { command, args: prefix.concat(args) };
};

export const completeCommand = (
  raw: string,
  sources: {
    dirs: readonly string[];
    commandNames: readonly string[];
    themeNames: readonly string[];
    backgroundNames: readonly string[];
  },
) => {
  if (!raw) return '';
  const hasTrailingSpace = /\s$/.test(raw);
  const parts = raw.trim().split(/\s+/);
  const [head] = parts;
  if (!head) return '';
  if (head === 'cd') {
    const [, prefix, seed] = raw.match(/^(cd\s+(?:\.[/\\])?)(\S+)$/) ?? [];
    if (!seed) return '';
    const match = sources.dirs.find((dir) => dir.startsWith(seed));
    return match ? prefix + match : '';
  }
  if (
    (head === 'theme' || head === 'bg') &&
    (parts.length > 1 || hasTrailingSpace)
  ) {
    const seed = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const options =
      head === 'theme' ? sources.themeNames : sources.backgroundNames;
    const match = options.find((option) => option.startsWith(seed));
    return match ? `${head} ${match}` : '';
  }
  if (parts.length > 1) return '';
  const commandMatch = sources.commandNames.find((option) =>
    option.startsWith(head),
  );
  if (commandMatch) return commandMatch;
  return aliasNames.find((option) => option.startsWith(head)) || '';
};
