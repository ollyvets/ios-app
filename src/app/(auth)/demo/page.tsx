"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";

export default function DemoPinPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { enterDemo } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setError("");
    setLoading(true);

    const { error: err } = await enterDemo(pin.trim());
    if (err) {
      setError(err);
      setLoading(false);
    } else {
      router.replace("/home");
    }
  };

  return (
    <div className="h-full flex flex-col justify-center px-6 pb-10 bg-bg">
      <div className="w-[72px] h-[72px] bg-accent-light rounded-[20px] flex items-center justify-center text-4xl mx-auto mb-5">
        🔑
      </div>
      <h1 className="text-[28px] font-bold text-text-primary text-center leading-tight">
        Demo Access
      </h1>
      <p className="text-sm text-text-secondary text-center mt-1.5 mb-10">
        Enter your demo PIN to explore the app
      </p>

      <form onSubmit={handleSubmit}>
        <div className="mb-4">
          <input
            type="text"
            placeholder="Enter PIN code"
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value.toUpperCase())}
            className="w-full h-[52px] border-[1.5px] border-border rounded-[var(--radius-btn)] px-4 text-base text-text-primary bg-surface outline-none transition-colors focus:border-accent text-center tracking-[0.2em] font-mono"
          />
        </div>

        {error && (
          <p className="text-[13px] text-danger mt-2.5 text-center">{error}</p>
        )}

        <Button type="submit" loading={loading} className="mt-5">
          Enter
        </Button>
      </form>

      <button
        onClick={() => router.push("/login")}
        className="mt-4 text-sm text-text-secondary text-center underline cursor-pointer bg-transparent border-none w-full"
      >
        Back to login
      </button>
    </div>
  );
}
