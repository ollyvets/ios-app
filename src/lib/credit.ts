import type { SalonProfile } from "@/lib/types/database";

export type CreditSource = Pick<SalonProfile, "tryons_limit" | "tryons_used">;

export function creditsRemaining(profile: CreditSource): number {
  return Math.max(0, profile.tryons_limit - profile.tryons_used);
}

export function hasCredits(profile: CreditSource, needed: number = 1): boolean {
  return creditsRemaining(profile) >= needed;
}

export function usagePercent(profile: CreditSource): number {
  if (profile.tryons_limit <= 0) return 0;
  const pct = (profile.tryons_used / profile.tryons_limit) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function canReserve(profile: CreditSource, count: number): boolean {
  if (count <= 0) return false;
  return profile.tryons_used + count <= profile.tryons_limit;
}
