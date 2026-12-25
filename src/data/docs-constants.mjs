export const WIN_CONFIG_CATEGORIES = [
  'system',
  'visibility',
  'peripheral',
  'power',
  'privacy',
  'network',
  'security',
  'nvidia',
  'affinities',
];

const LABEL_OVERRIDES = { nvidia: 'NVIDIA', 'windbg-init': 'WinDbg Init' };

export function getDirectoryLabel(directory) {
  const segment = directory.split('/').pop();
  return LABEL_OVERRIDES[segment] ?? toTitleCase(segment);
}

export function toTitleCase(value) {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
