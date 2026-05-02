"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { error: err, onboarded } = await signIn(email, password);
    if (err) {
      // Genericize auth-level failures (wrong password, bad email) so we
      // don't tell an attacker which part was wrong. Surface admin-set
      // statuses (suspended) verbatim so real users know who to contact.
      setError(/suspended/i.test(err) ? err : "Incorrect login or password.");
      setLoading(false);
    } else {
      // First-time users land on Profile for a brief welcome + salon setup;
      // repeat users go straight to Home.
      router.replace(onboarded ? "/home" : "/settings");
    }
  };

  return (
    <div className="h-full flex flex-col justify-center px-6 pb-10 bg-bg">
      <div className="w-[72px] h-[72px] bg-accent-light rounded-[20px] flex items-center justify-center text-4xl mx-auto mb-5">
        💍
      </div>
      <h1 className="text-[28px] font-bold text-text-primary text-center leading-tight">
        Bridal Studio
      </h1>
      <p className="text-sm text-text-secondary text-center mt-1.5 mb-10">AI Fitting Suite</p>

      <form onSubmit={handleLogin}>
        <div className="mb-4">
          <div className="relative flex items-center">
            <input
              type="text"
              placeholder="Login"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-[52px] border-[1.5px] border-border rounded-[var(--radius-btn)] px-4 pr-12 text-base text-text-primary bg-surface outline-none transition-colors focus:border-accent"
            />
          </div>
        </div>

        <div className="mb-4">
          <div className="relative flex items-center">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-[52px] border-[1.5px] border-border rounded-[var(--radius-btn)] px-4 pr-12 text-base text-text-primary bg-surface outline-none transition-colors focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 text-lg cursor-pointer select-none text-text-tertiary bg-transparent border-none"
            >
              {showPassword ? "🙈" : "👁"}
            </button>
          </div>
        </div>

        {error && <p className="text-[13px] text-danger mt-2.5">{error}</p>}

        <Button type="submit" loading={loading} className="mt-5">
          Log In
        </Button>
      </form>

      <button
        onClick={() => router.push("/demo")}
        className="mt-4 text-sm text-text-secondary text-center underline cursor-pointer bg-transparent border-none w-full"
      >
        Enter with demo PIN
      </button>
    </div>
  );
}
