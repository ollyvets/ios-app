"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";

const SIGNED_URL_TTL = 3600;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export function TopBarAvatar() {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, isDemo } = useAuth();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!profile?.avatar_path) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.storage
        .from("salon-assets")
        .createSignedUrl(profile.avatar_path!, SIGNED_URL_TTL);
      if (!cancelled && data?.signedUrl) setUrl(data.signedUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.avatar_path]);

  // Nothing to show for demo (no profile row), and no point rendering
  // when the user is already on the Profile screen.
  if (isDemo || !profile) return null;
  if (pathname.startsWith("/settings")) return null;

  return (
    <button
      onClick={() => router.push("/settings")}
      aria-label="Profile"
      data-testid="topbar-avatar"
      className="w-8 h-8 rounded-full overflow-hidden border border-border bg-accent-light flex items-center justify-center text-[11px] font-semibold text-accent cursor-pointer shrink-0 p-0"
    >
      {url ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={url} alt="Profile avatar" className="w-full h-full object-cover" />
      ) : (
        <span>{initials(profile.salon_name)}</span>
      )}
    </button>
  );
}
