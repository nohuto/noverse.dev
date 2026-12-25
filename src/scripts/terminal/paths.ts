import { pageRoutes } from '../../data/navigation';

export const directories: string[] = [
  ...pageRoutes.map(({ slug }) => slug).filter((slug) => slug !== 'terminal'),
  'docs',
];

export const resolvePath = (input: string) => {
  const segments: string[] = [];
  for (const segment of input
    .trim()
    .replaceAll('\\', '/')
    .replace(/^~(?:\/|$)/, '')
    .split('/')) {
    if (segment === '..') segments.pop();
    else if (segment && segment !== '.') segments.push(segment);
  }
  if (segments[0] === 'terminal') segments.shift();
  const [first = 'terminal'] = segments;
  if (first === 'docs') return `/${segments.join('/')}/`;
  if (segments.length > 1) return null;
  return pageRoutes.find(({ slug }) => slug === first)?.path ?? null;
};
