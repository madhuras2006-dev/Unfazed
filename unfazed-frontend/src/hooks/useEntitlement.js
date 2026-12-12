import { useCallback } from 'react';
import { useEntitlements } from '../context/EntitlementContext.jsx';

/**
 * useEntitlement('noteTemplates') -> { allowed, limit, used, loading, plan, showUpgrade, refresh }
 * Components ask "is this allowed?" and never look at plan names. The answer comes from the server's
 * entitlement service. (The server enforces it again on every request.)
 */
export default function useEntitlement(featureKey) {
  const { data, loading, refresh } = useEntitlements();
  const f = data?.features?.[featureKey];

  const showUpgrade = useCallback(() => {
    window.dispatchEvent(new CustomEvent('unfazed:upgrade', {
      detail: { feature: featureKey, message: f?.message, limit: f?.limit, used: f?.used, currentPlan: data?.plan?.displayName, requiredPlan: f?.upgrade },
    }));
  }, [featureKey, f, data]);

  return {
    // while loading we do not block: the server is the real gatekeeper
    allowed: f ? f.allowed : true,
    limit: f?.limit ?? null,
    used: f?.used ?? null,
    loading,
    plan: data?.plan || null,
    showUpgrade,
    refresh,
  };
}
