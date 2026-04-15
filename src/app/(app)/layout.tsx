"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { BottomNav } from "@/components/bottom-nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isDemo } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user && !isDemo) {
      router.replace("/login");
    }
  }, [user, loading, isDemo, router]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg">
        <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user && !isDemo) return null;

  return (
    <div className="h-full flex flex-col bg-bg">
      <div className="flex-1 overflow-hidden flex flex-col pb-[var(--nav-h)]">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
