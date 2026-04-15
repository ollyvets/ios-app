"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, isDemo } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && (user || isDemo)) {
      router.replace("/home");
    }
  }, [user, loading, isDemo, router]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-bg">
        <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
      </div>
    );
  }

  if (user || isDemo) return null;

  return <>{children}</>;
}
