import type { PolicyPayload } from './types';

const POLICY_DATA_URL =
  'https://raw.githubusercontent.com/nohuto/admx-parser/main/assets/policies.json';
const POLICY_CATEGORY_DATA_URL =
  'https://raw.githubusercontent.com/nohuto/admx-parser/main/assets/policyCategories.json';

export const loadPolicyPayload = async (): Promise<PolicyPayload> => {
  const [policyResponse, categoryJson] = await Promise.all([
    fetch(POLICY_DATA_URL),
    fetch(POLICY_CATEGORY_DATA_URL)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
  ]);
  if (!policyResponse.ok)
    throw new Error(`Policy data request failed (${policyResponse.status})`);
  return {
    data: await policyResponse.json(),
    categories: categoryJson?.categories ?? {},
    categoryWarning: categoryJson ? '' : 'Category details unavailable',
  };
};
