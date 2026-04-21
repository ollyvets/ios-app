export const LOW_CREDIT_THRESHOLD = 0.1;

const STORAGE_KEY_PREFIX = "lowcredit_warned_at_limit:";

export function lowCreditStorageKey(profileId: string): string {
  return `${STORAGE_KEY_PREFIX}${profileId}`;
}

// Pure predicate: should we toast a low-credit warning now?
// Fires once per {profile, limit}: if the user buys more credits (limit
// increases), we re-arm and can warn again when remaining dips below 10%.
// Skips demo users — their real cap lives on demo_pins.credits_total and
// the profile counter is cosmetic for them.
export function shouldWarnLowCredit(opts: {
  used: number;
  limit: number;
  isDemo: boolean;
  lastWarnedAtLimit: number | null;
}): boolean {
  if (opts.isDemo) return false;
  if (opts.limit <= 0) return false;
  const remaining = opts.limit - opts.used;
  if (remaining <= 0) return false;
  if (remaining / opts.limit >= LOW_CREDIT_THRESHOLD) return false;
  if (opts.lastWarnedAtLimit !== null && opts.lastWarnedAtLimit >= opts.limit) return false;
  return true;
}
