"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isAdmin, isDemo } = useAuth();
  const router = useRouter();

  // Parent (app) layout already handles unauthenticated redirects. This
  // layer only filters non-admins once the admin-lookup resolves.
  //
  // isAdmin === null means "not yet resolved" — the admins self-select is
  // async and races auth.getSession() setting loading=false. Bouncing while
  // null would kick real admins to /home on every hard load of /admin/.
  useEffect(() => {
    if (loading) return;
    if (isDemo || !user) return;
    if (isAdmin === null) return;
    if (!isAdmin) router.replace("/home/");
  }, [loading, user, isAdmin, isDemo, router]);

  if (loading || isAdmin === null || (user && !isAdmin)) {
    return (
      <div className="h-full flex items-center justify-center bg-bg">
        <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}
