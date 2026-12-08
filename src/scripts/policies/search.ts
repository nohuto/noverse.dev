import { wildcardMatch } from '../shell/wildcard';
import { preparePolicySearchFields } from './model';
import type { Policy, SearchOptions } from './types';

export const createPolicyMatcher = (searchOptions: SearchOptions) => {
  const getSearchFields = (policy: Policy, { lowercase = false } = {}) => {
    if (searchOptions.registry || searchOptions.details)
      preparePolicySearchFields(policy);
    const source = lowercase ? policy.searchFieldsLower : policy.searchFields;
    const fields: string[] = [];
    if (searchOptions.names) fields.push(...source.names);
    if (searchOptions.registry) fields.push(...(source.registry || []));
    if (searchOptions.details) fields.push(...(source.details || []));
    return fields;
  };

  const compileSearchTerm = (term: string) => ({
    value: searchOptions.caseSensitive ? term : term.toLowerCase(),
  });

  const termMatchesPolicy = (
    policy: Policy,
    matcher: ReturnType<typeof compileSearchTerm>,
  ) => {
    const fields = getSearchFields(policy, {
      lowercase: !searchOptions.caseSensitive,
    });
    if (!fields.length) return false;
    if (searchOptions.wildcards)
      return fields.some((field) =>
        wildcardMatch(matcher.value, field, searchOptions.whole),
      );
    return searchOptions.whole
      ? fields.some((field) => field === matcher.value)
      : fields.some((field) => field.includes(matcher.value));
  };

  return { compileSearchTerm, termMatchesPolicy };
};
