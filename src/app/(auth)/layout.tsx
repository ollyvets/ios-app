"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, signingIn, isDemo } = useAuth();
  const router = useRouter();

  // Suppress the redirect while a signIn() call is still finishing. The
  // SIGNED_IN event fires mid-flow (before the suspension check + optional
  // signOut), and redirecting on it would unmount the login page before
  // signIn can surface an "Account suspended" error.
  useEffect(() => {
    if (loading || signingIn) return;
    if (user || isDemo) router.replace("/home");
  }, [user, loading, signingIn, isDemo, router]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg">
        <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
      </div>
    );
  }

  // While signIn is in flight, keep children mounted even if the session
  // has landed — login page's error state depends on not remounting.
  if ((user || isDemo) && !signingIn) return null;

  return <>{children}</>;
}
