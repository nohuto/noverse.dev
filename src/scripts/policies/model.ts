import type {
  CategorySegment,
  MetaItem,
  Policy,
  PolicyElement,
  RawPolicy,
  StorageEntry,
  StorageRow,
  ValueType,
} from './types';

const formatPolicyRange = (element: PolicyElement) => {
  const minValue = element.MinValue ?? '0';
  return element.MaxValue
    ? `${minValue} - ${element.MaxValue}`
    : `${minValue}+`;
};

const getPolicyElementValueNames = (policy: RawPolicy) => [
  ...new Set(
    policy.Elements.map((element) => element.ValueName?.trim()).filter(Boolean),
  ),
];

export const getCategory = (policy: RawPolicy) =>
  policy.CategoryName || 'Uncategorized';

export const normalizeCategorySegment = (segment: string) =>
  segment.trim().toLowerCase();

export const makeCategoryKey = (path: Pick<CategorySegment, 'key'>[]) =>
  path.map((segment) => normalizeCategorySegment(segment.key)).join('\u001f');

export const getPrimaryPath = (policy: RawPolicy) => policy.KeyPath[0] || '';

// ADMX valueName "" is the key's default value
export const DEFAULT_VALUE_NAME = '(Default)';

export const getPolicyValue = (policy: RawPolicy) => {
  if (typeof policy.ValueName === 'string')
    return policy.ValueName || DEFAULT_VALUE_NAME;
  const valueNames = getPolicyElementValueNames(policy);
  return valueNames.length ? valueNames.join(', ') : '<ElementDefined>';
};

export const getPolicyShareId = (policy: RawPolicy) =>
  `${policy.File.replace(/\.admx$/i, '')}*${policy.PolicyName}`;

export const normalizePolicyShareId = (value: string) =>
  value.trim().toLowerCase();

const VALUE_REGISTRY_TYPES: Record<ValueType, string> = {
  Decimal: 'REG_DWORD',
  LongDecimal: 'REG_QWORD',
  String: 'REG_SZ',
  Delete: 'Delete',
};

const getValueRegistryType = (valueType: ValueType | undefined) =>
  (valueType && VALUE_REGISTRY_TYPES[valueType]) || 'Unknown';

const getElementRegistryType = (element: PolicyElement) => {
  const type = element.Type;
  if (type === 'Text') return element.Expandable ? 'REG_EXPAND_SZ' : 'REG_SZ';
  if (type === 'MultiText') return 'REG_MULTI_SZ';
  if (type === 'List') return element.Expandable ? 'REG_EXPAND_SZ' : 'REG_SZ';
  if (type === 'LongDecimal') return 'REG_QWORD';
  if (type === 'Decimal') return element.StoreAsText ? 'REG_SZ' : 'REG_DWORD';
  return getValueRegistryType(element.ValueType);
};

const formatPolicyMetaValue = (value: string | boolean) => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return value || '""';
};

const addPolicyMeta = (
  group: { meta: MetaItem[] },
  label: string,
  value: string | boolean | null | undefined,
) => {
  if (value === null || value === undefined) return;
  const text = formatPolicyMetaValue(value);
  const existing = group.meta.find((item) => item.label === label);
  if (!existing) group.meta.push({ label, values: [text] });
  else if (!existing.values.includes(text)) existing.values.push(text);
};

const addElementMeta = (
  entry: { meta: MetaItem[] },
  element: PolicyElement | null,
) => {
  const fields: [string, string | boolean | undefined][] = [
    ['Required', element?.Required],
    ['Max length', element?.MaxLength],
    ['Max strings', element?.MaxStrings],
    ['Expandable', element?.Expandable],
    ['Stored as text', element?.StoreAsText],
    ['Additive', element?.Additive],
    ['Explicit value names', element?.ExplicitValue],
    ['Value prefix', element?.ValuePrefix],
    ['Soft', element?.Soft],
    ['Client extension', element?.ClientExtension],
  ];
  fields.forEach(([label, value]) => addPolicyMeta(entry, label, value));
};

const getPathTail = (path = '') => path.split('\\').findLast(Boolean);

const getValueText = (
  valueType: ValueType | undefined,
  data: string | undefined,
) => (valueType === 'Delete' ? 'Delete' : (data ?? ''));

const getEntryValueLabel = (
  valueName: string,
  element: PolicyElement | null,
  paths: string[],
) => {
  if (valueName) return valueName;
  if (element?.Type === 'List') return '<ListEntries>';
  if (element?.Type === 'EnabledList' || element?.Type === 'DisabledList')
    return '<ListValue>';
  return getPathTail(paths[0]) || '<ElementDefined>';
};

const getElementPaths = (policy: RawPolicy, element: PolicyElement | null) =>
  element?.KeyPath?.length ? element.KeyPath : policy.KeyPath;

const makePathGroupKey = (paths: string[]) =>
  paths.join('\u001f').toLowerCase();

export const getPolicyStorageGroups = (policy: RawPolicy) => {
  const groups: { keyPaths: string[]; entries: StorageEntry[] }[] = [];
  const groupByPath = new Map<string, (typeof groups)[number]>();
  const ensureGroup = (paths: string[]) => {
    const key = makePathGroupKey(paths);
    if (!groupByPath.has(key)) {
      const group: (typeof groups)[number] = {
        keyPaths: paths,
        entries: [],
      };
      groupByPath.set(key, group);
      groups.push(group);
    }
    return groupByPath.get(key)!;
  };
  const addEntry = (
    paths: string[],
    valueName: string,
    element: PolicyElement | null,
    rows: StorageRow[],
  ) => {
    const group = ensureGroup(paths);
    const label = getEntryValueLabel(valueName, element, paths);
    let entry = group.entries.find((item) => item.valueName === label);
    if (!entry) {
      entry = {
        valueName: label,
        meta: [],
        rows: [],
      };
      group.entries.push(entry);
    }
    addElementMeta(entry, element);
    entry.rows.push(...rows);
  };
  const addValueListEntries = (
    list: PolicyElement[] | undefined,
    label: string,
  ) => {
    list?.forEach((listItem) => {
      const listValueName = listItem.ValueName?.trim() || '';
      addEntry(getElementPaths(policy, listItem), listValueName, listItem, [
        {
          type: 'Value list',
          registryType: getValueRegistryType(listItem.ValueType),
          label,
          value: getValueText(listItem.ValueType, listItem.Data),
        },
      ]);
    });
  };
  const hasPolicyValue = policy.ValueName !== undefined;
  const policyValueName = policy.ValueName?.trim() || '';
  const policyValueLabel = policyValueName || DEFAULT_VALUE_NAME;

  if (hasPolicyValue)
    addEntry(getElementPaths(policy, null), policyValueLabel, null, []);

  policy.Elements.forEach((element) => {
    const type = element.Type;
    const paths = getElementPaths(policy, element);
    if (
      (type === 'EnabledValue' || type === 'DisabledValue') &&
      hasPolicyValue
    ) {
      addEntry(paths, policyValueLabel, element, [
        {
          type,
          registryType: getElementRegistryType(element),
          label: type === 'EnabledValue' ? 'Enabled' : 'Disabled',
          value: getValueText(element.ValueType, element.Data),
        },
      ]);
      return;
    }

    const rawValueName = element.ValueName?.trim() || '';
    if (type === 'Enum' && element.Items?.length) {
      const rows = element.Items.map((item) => ({
        type: 'Enum',
        registryType: getValueRegistryType(item.ValueType),
        label: item.DisplayName || '<Option>',
        value: getValueText(item.ValueType, item.Data),
      }));
      addEntry(paths, rawValueName || policyValueName, element, rows);
      element.Items.forEach((item) =>
        addValueListEntries(
          item.ValueList,
          `When ${item.DisplayName || '<Option>'}`,
        ),
      );
      return;
    }
    if (type === 'Boolean') {
      addEntry(paths, rawValueName || policyValueName, element, [
        {
          type: 'Boolean',
          registryType: getValueRegistryType(element.TrueType),
          label: 'True',
          value: getValueText(element.TrueType, element.TrueValue),
        },
        {
          type: 'Boolean',
          registryType: getValueRegistryType(element.FalseType),
          label: 'False',
          value: getValueText(element.FalseType, element.FalseValue),
        },
      ]);
      addValueListEntries(element.TrueList, 'When True');
      addValueListEntries(element.FalseList, 'When False');
      return;
    }
    if (type === 'Decimal' || type === 'LongDecimal') {
      addEntry(paths, rawValueName || policyValueName, element, [
        {
          type,
          registryType: getElementRegistryType(element),
          label: 'Range',
          value: formatPolicyRange(element),
        },
      ]);
      return;
    }
    if (type === 'EnabledList' || type === 'DisabledList') {
      addEntry(paths, rawValueName, element, [
        {
          type,
          registryType: getElementRegistryType(element),
          label: type === 'EnabledList' ? 'Enabled' : 'Disabled',
          value: getValueText(element.ValueType, element.Data),
        },
      ]);
      return;
    }
    const fallbackValueName =
      type === 'List' && !rawValueName ? '' : rawValueName || policyValueName;
    addEntry(paths, fallbackValueName, element, [
      {
        type,
        registryType: getElementRegistryType(element),
        label: type === 'List' ? '<InputEntries>' : '<InputValue>',
        value: '',
      },
    ]);
  });

  const policyPathKey = makePathGroupKey(policy.KeyPath);
  return groups.sort((left, right) => {
    const leftMain = makePathGroupKey(left.keyPaths) === policyPathKey;
    const rightMain = makePathGroupKey(right.keyPaths) === policyPathKey;
    if (leftMain === rightMain) return 0;
    return leftMain ? -1 : 1;
  });
};

export const splitSearchTerms = (value: string) => {
  return [...value.matchAll(/"([^"]+)"|(\S+)/g)].map(
    ([, quoted, bare]) => quoted ?? bare!,
  );
};

export const categoryMatches = (policy: Policy, categoryKey: string) => {
  if (!categoryKey) return true;
  return (
    policy.categoryPathKey === categoryKey ||
    policy.categoryPathKey.startsWith(`${categoryKey}\u001f`)
  );
};

export const preparePolicySearchFields = (policy: Policy) => {
  if (policy.searchFields.registry) return;
  const registry = new Set(policy.KeyPath);
  registry.add(getPolicyValue(policy));
  const details: string[] = [];
  for (const { keyPaths, entries } of getPolicyStorageGroups(policy)) {
    for (const path of keyPaths) registry.add(path);
    for (const { valueName, meta, rows } of entries) {
      registry.add(valueName);
      for (const item of meta) details.push(item.label, ...item.values);
      for (const { type, registryType, label, value } of rows)
        details.push(type, registryType, value ? `${label}: ${value}` : label);
    }
  }
  policy.searchFields.registry = [...registry];
  policy.searchFields.details = [
    policy.Supported,
    policy.ExplainText,
    details.join(' '),
  ]
    .filter((value) => value !== null && value !== undefined && value !== '')
    .map(String);
  policy.searchFieldsLower.registry = policy.searchFields.registry.map(
    (value) => value.toLowerCase(),
  );
  policy.searchFieldsLower.details = policy.searchFields.details.map((value) =>
    value.toLowerCase(),
  );
};
