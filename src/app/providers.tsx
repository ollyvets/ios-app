"use client";

import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth-context";
import { FittingsWatcher } from "@/lib/fittings-watcher";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <FittingsWatcher />
      {children}
      <Toaster
        position="top-center"
        richColors
        duration={2800}
        toastOptions={{ className: "text-[14px]" }}
      />
    </AuthProvider>
  );
}
