import { wildcardMatch } from '../shell/wildcard';
import { preparePolicySearchFields } from './model';
import type { Policy, SearchOptions } from './types';

export const compileSearchTerm = (term: string, options: SearchOptions) => {
  const value = options.caseSensitive ? term : term.toLowerCase();
  const matches = (field: string) => {
    if (options.wildcards) return wildcardMatch(value, field, options.whole);
    return options.whole ? field === value : field.includes(value);
  };

  return (policy: Policy) => {
    const fields = options.caseSensitive
      ? policy.searchFields
      : policy.searchFieldsLower;
    if (options.names && fields.names.some(matches)) return true;
    if (!options.registry && !options.details) return false;
    preparePolicySearchFields(policy);
    return (
      (options.registry && fields.registry!.some(matches)) ||
      (options.details && fields.details!.some(matches))
    );
  };
};
