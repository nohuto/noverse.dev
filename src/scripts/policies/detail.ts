import { storageGet, storageRemove, storageSet } from '../shell/storage';
import { createNode } from './dom';
import { DEFAULT_VALUE_NAME, getPolicyStorageGroups } from './model';
import type { Policy, StorageEntry, StorageRow } from './types';

const FIELDS_KEY = 'policy-detail-fields';

const quote = (text: string, special: RegExp) =>
  special.test(text) ? `"${text}"` : text;

const commandFor = (path: string, entry: StorageEntry, row?: StorageRow) => {
  const name =
    entry.valueName === DEFAULT_VALUE_NAME
      ? '/ve'
      : `/v ${quote(entry.valueName, /[\s"]/)}`;
  if (row?.registryType === 'Delete') return `reg delete "${path}" ${name} /f`;
  const rowType = row?.registryType;
  const type = !row
    ? '<type>'
    : !rowType || rowType === 'Unknown'
      ? 'REG_SZ'
      : rowType;
  const data = !row?.value
    ? '<value>'
    : row.label === 'Range'
      ? `<${row.value.replace(/\s/g, '')}>`
      : quote(row.value, /[\s"<>|&^]/);
  return `reg add "${path}" ${name} /t ${type} /d ${data} /f`;
};

const isInput = (row: StorageRow) => /^<Input\w+>$/.test(row.label);

const token = (className: string, text: string) =>
  createNode('span', `policy-code-${className}`, text);

const highlight = (line: string): (string | HTMLElement)[] =>
  line.startsWith('::')
    ? [token('comment', line)]
    : line
        .split(/(^reg\b|"[^"]*"|<[^>\s]*>|\b\d+\b)/)
        .flatMap((part, index) => {
          if (index % 2 === 0) return [part];
          if (part === 'reg') return [token('command', part)];
          if (part.startsWith('"')) return [token('string', part)];
          if (part.startsWith('<'))
            return [
              token('operator', '<'),
              part.slice(1, -1),
              token('operator', '>'),
            ];
          return [token('number', part)];
        });

const renderCommands = (groups: ReturnType<typeof getPolicyStorageGroups>) => {
  const lines: string[] = [];
  groups.forEach((group) =>
    group.keyPaths.forEach((path) =>
      group.entries.forEach((entry) => {
        const meta = entry.meta
          .map(({ label, values }) => `${label}: ${values.join(', ')}`)
          .join(' | ');
        (entry.rows.length ? entry.rows : [undefined]).forEach((row, index) => {
          if (lines.length) lines.push('');
          if (meta && !index) lines.push(`:: ${meta}`);
          if (
            row?.label &&
            row.label !== row.value &&
            row.label !== 'Range' &&
            !isInput(row)
          )
            lines.push(`:: ${row.label}`);
          lines.push(commandFor(path, entry, row));
        });
      }),
    ),
  );
  const pre = createNode('pre', 'policy-code');
  pre.append(
    ...lines.flatMap((line, index) => [index ? '\n' : '', ...highlight(line)]),
  );
  return pre;
};

const renderRegistry = (policy: Policy) => {
  const section = createNode('section', 'policy-section');
  const groups = getPolicyStorageGroups(policy);
  section.append(
    createNode('h3', 'sr-only', 'Registry'),
    groups.length
      ? renderCommands(groups)
      : createNode(
          'div',
          'policy-muted',
          'No ADMX elements exported for this policy',
        ),
  );
  return section;
};

export const renderPolicyDetail = (detailBody: HTMLElement, policy: Policy) => {
  const heading = createNode('div', 'policy-detail-heading');
  heading.appendChild(
    createNode('h2', null, policy.DisplayName || policy.PolicyName),
  );
  const fieldsToggle = createNode('button', 'policy-detail-toggle');
  fieldsToggle.type = 'button';
  fieldsToggle.setAttribute('aria-label', 'Policy fields');
  fieldsToggle.setAttribute('aria-controls', 'policy-detail-fields');
  heading.appendChild(fieldsToggle);
  detailBody.appendChild(heading);

  const fields = createNode('div', 'policy-detail-grid');
  fields.id = 'policy-detail-fields';
  const detailFields: [string, string | undefined][] = [
    ['Policy', policy.PolicyName],
    ['Scope', policy.Class],
    ['ADMX', policy.File],
    ['Namespace', policy.NameSpace],
    ['Supported', policy.Supported],
    ['Category', policy.categoryDisplayPath],
  ];
  if (policy.ClientExtension) {
    detailFields.splice(4, 0, ['Client Extension', policy.ClientExtension]);
  }
  detailFields.forEach(([label, value]) => {
    const row = createNode('div', 'policy-detail-field');
    row.appendChild(createNode('span', 'policy-field-label', label));
    row.appendChild(
      createNode('span', 'policy-field-value', value || 'Not specified'),
    );
    fields.appendChild(row);
  });
  let fieldsOpen = storageGet(FIELDS_KEY) === 'open';
  const showFields = () => {
    fields.hidden = !fieldsOpen;
    fieldsToggle.setAttribute('aria-expanded', String(fieldsOpen));
  };
  showFields();
  fieldsToggle.addEventListener('click', () => {
    fieldsOpen = !fieldsOpen;
    if (fieldsOpen) storageSet(FIELDS_KEY, 'open');
    else storageRemove(FIELDS_KEY);
    showFields();
  });
  detailBody.appendChild(fields);

  if (policy.ExplainText) {
    detailBody.appendChild(
      createNode('p', 'policy-explain', policy.ExplainText),
    );
  }

  detailBody.appendChild(renderRegistry(policy));
};
