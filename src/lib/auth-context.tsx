"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "./supabase";
import { lowCreditStorageKey, shouldWarnLowCredit } from "./low-credit-warning";
import type { SalonProfile } from "./types/database";

function maybeWarnLowCredit(profile: SalonProfile) {
  if (typeof window === "undefined") return;
  const isDemo = !!sessionStorage.getItem("demo_pin");
  const key = lowCreditStorageKey(profile.id);
  const raw = localStorage.getItem(key);
  const parsed = raw !== null ? parseInt(raw, 10) : NaN;
  const lastWarnedAtLimit = Number.isFinite(parsed) ? parsed : null;
  if (
    !shouldWarnLowCredit({
      used: profile.tryons_used,
      limit: profile.tryons_limit,
      isDemo,
      lastWarnedAtLimit,
    })
  ) {
    return;
  }
  const remaining = profile.tryons_limit - profile.tryons_used;
  toast.warning(`Low credits — ${remaining} of ${profile.tryons_limit} left`, {
    duration: 6000,
  });
  localStorage.setItem(key, String(profile.tryons_limit));
}

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: SalonProfile | null;
  loading: boolean;
  // True from the moment signInWithPassword is called until the final
  // signIn decision is made (suspension check, sign-out, etc.). AuthLayout
  // uses this to suppress its default user-is-set → /home redirect, so
  // an intermediate SIGNED_IN event doesn't unmount the login page
  // before signIn can surface a "suspended" error.
  signingIn: boolean;
  isDemo: boolean;
  // null = admin check not yet resolved. Consumers that gate on admin
  // access (the /admin layout) must wait for a non-null value before
  // deciding — otherwise the default false value races the async lookup
  // and bounces real admins to /home.
  isAdmin: boolean | null;
  demoPin: string | null;
  signIn: (
    email: string,
    password: string
  ) => Promise<{ error: string | null; onboarded: boolean }>;
  signOut: () => Promise<void>;
  enterDemo: (pin: string) => Promise<{ error: string | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<SalonProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [demoPin, setDemoPin] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data } = await supabase.from("salon_profiles").select("*").eq("id", userId).single();
    setProfile(data);
    if (data) maybeWarnLowCredit(data);
  }, []);

  // Admin membership lives in a separate `admins` table. The self-select RLS
  // policy returns 1 row for admins and 0 for everyone else, so row presence
  // is the signal.
  const fetchIsAdmin = useCallback(async (userId: string) => {
    const { data } = await supabase
      .from("admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    setIsAdmin(!!data);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await fetchProfile(user.id);
    }
  }, [user, fetchProfile]);

  useEffect(() => {
    // Demo users now have real Supabase sessions (Slice 6); `demo_pin` is
    // purely a UX flag to keep catalog/profile screens in demo mode. Both
    // flows go through supabase.auth.getSession().
    const savedPin = sessionStorage.getItem("demo_pin");
    if (savedPin) {
      setIsDemo(true);
      setDemoPin(savedPin);
    }

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        fetchProfile(s.user.id);
        fetchIsAdmin(s.user.id);
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        fetchProfile(s.user.id);
        fetchIsAdmin(s.user.id);
      } else {
        setProfile(null);
        // Signed-out state is "known non-admin", not "unknown".
        setIsAdmin(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [fetchProfile, fetchIsAdmin]);

  const signIn = async (email: string, password: string) => {
    setSigningIn(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        // Default onboarded=true so an auth failure never accidentally strands
        // the user on /settings — the login page only honors onboarded when
        // error is null anyway.
        return { error: error?.message ?? "Sign-in failed", onboarded: true };
      }
      // Fetch onboarded_at + suspended_at inline so the caller can route
      // deterministically. Suspended salons are signed out immediately so the
      // session never lands in local storage — their next attempt also bounces.
      const { data: prof } = await supabase
        .from("salon_profiles")
        .select("onboarded_at, suspended_at")
        .eq("id", data.user.id)
        .maybeSingle();
      if (prof?.suspended_at) {
        await supabase.auth.signOut();
        return {
          error: "Account suspended. Please contact support.",
          onboarded: true,
        };
      }
      return { error: null, onboarded: !!prof?.onboarded_at };
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    setIsDemo(false);
    setDemoPin(null);
    sessionStorage.removeItem("demo_pin");
    await supabase.auth.signOut();
    setProfile(null);
    setIsAdmin(false);
  };

  const enterDemo = async (pin: string) => {
    const { data, error } = await supabase.functions.invoke("validate-demo-pin", {
      body: { pin },
    });

    if (error || !data?.valid) {
      return { error: data?.error || "Invalid PIN" };
    }

    // Slice 6: validate-demo-pin now returns real session tokens for a
    // synthetic auth user. Install the session so every query carries
    // auth.uid() and passes RLS. onAuthStateChange picks it up and
    // fetches the matching salon_profiles row.
    if (data.session?.access_token && data.session?.refresh_token) {
      const { error: setErr } = await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      if (setErr) return { error: setErr.message };
    }

    setIsDemo(true);
    setDemoPin(pin);
    sessionStorage.setItem("demo_pin", pin);
    return { error: null };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        signingIn,
        isDemo,
        isAdmin,
        demoPin,
        signIn,
        signOut,
        enterDemo,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
