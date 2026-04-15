"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

export default function SettingsPage() {
  const router = useRouter();
  const { profile, isDemo, signOut } = useAuth();
  const [logoutModal, setLogoutModal] = useState(false);

  const used = profile?.tryons_used ?? 0;
  const limit = profile?.tryons_limit ?? 0;
  const remaining = limit - used;
  const pct = limit > 0 ? (used / limit) * 100 : 0;

  const handleLogout = async () => {
    await signOut();
    router.replace("/login");
  };

  return (
    <>
      <TopBar title="Settings" />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {/* Usage */}
        <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-2">
          Usage
        </p>
        <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-4 mb-1">
          <p className="text-base font-bold text-text-primary mb-2.5">
            {isDemo ? "Demo mode" : `Used: ${used} of ${limit}`}
          </p>
          {!isDemo && (
            <>
              <div className="h-1.5 bg-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent rounded-full transition-[width] duration-400"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[13px] text-text-secondary mt-2">
                Try-ons left: {remaining}
              </p>
            </>
          )}
        </div>

        {/* Account */}
        <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-5">
          Account
        </p>
        <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] overflow-hidden mb-1">
          <button
            onClick={() => setLogoutModal(true)}
            className="w-full flex items-center px-4 py-3.5 cursor-pointer bg-transparent border-none"
          >
            <span className="flex-1 text-[15px] text-danger text-left">
              Log Out
            </span>
          </button>
        </div>

        {/* Support */}
        <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-5">
          Support
        </p>
        <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] overflow-hidden mb-1">
          <div className="flex items-center px-4 py-3.5 gap-3">
            <span className="flex-1 text-[15px] text-text-primary">
              Email Support
            </span>
            <a
              href="mailto:support@ibride.online"
              className="text-[13px] text-accent font-semibold no-underline"
            >
              support@ibride.online
            </a>
          </div>
        </div>

        <p className="text-xs text-text-tertiary text-center mt-6 pb-2">
          Version 1.0.0 MVP
        </p>
      </div>

      <Modal
        open={logoutModal}
        onClose={() => setLogoutModal(false)}
        title="Log Out"
        actions={
          <>
            <Button variant="ghost" onClick={() => setLogoutModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleLogout}>
              Log Out
            </Button>
          </>
        }
      >
        Are you sure you want to log out?
      </Modal>
    </>
  );
}
