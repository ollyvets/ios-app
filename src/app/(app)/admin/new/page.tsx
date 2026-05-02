"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Copy, Check } from "lucide-react";

const CREDIT_OPTIONS = [50, 100, 150, 200, 300, 500, 1000];
const DEFAULT_CREDITS = 100;

type CreatedResult = {
  salon_id: string;
  email: string;
  temp_password: string;
  warning?: string;
};

export default function AdminNewSalonPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [salonName, setSalonName] = useState("");
  const [credits, setCredits] = useState(DEFAULT_CREDITS);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedResult | null>(null);
  const [copied, setCopied] = useState(false);

  const canSubmit = email.trim().length > 0 && salonName.trim().length > 0 && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setFormError(null);
    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("admin-create-salon", {
      body: {
        email: email.trim().toLowerCase(),
        salon_name: salonName.trim(),
        tryons_limit: credits,
      },
    });
    setSubmitting(false);
    if (error || data?.error) {
      setFormError(data?.error ?? error?.message ?? "Could not create salon");
      return;
    }
    setResult(data as CreatedResult);
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        `Email: ${result.email}\nPassword: ${result.temp_password}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked — user can still select + copy manually.
    }
  }

  function handleDone() {
    setResult(null);
    router.replace("/admin/");
  }

  return (
    <>
      <TopBar title="Add salon" backLabel="Admin" onBack={() => router.push("/admin/")} />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="block">
            <span className="block text-[13px] text-text-secondary mb-1.5">Salon email</span>
            <input
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="admin-new-email"
              className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="block text-[13px] text-text-secondary mb-1.5">Salon name</span>
            <input
              type="text"
              required
              maxLength={80}
              value={salonName}
              onChange={(e) => setSalonName(e.target.value)}
              data-testid="admin-new-salon-name"
              className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
            />
          </label>

          <label className="block">
            <span className="block text-[13px] text-text-secondary mb-1.5">
              Initial try-on credits
            </span>
            <select
              value={credits}
              onChange={(e) => setCredits(Number(e.target.value))}
              data-testid="admin-new-credits"
              className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
            >
              {CREDIT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          {formError && (
            <div
              role="alert"
              className="bg-surface border border-danger/40 rounded-xl p-3.5 text-[13px] text-danger"
            >
              {formError}
            </div>
          )}

          <Button type="submit" disabled={!canSubmit} loading={submitting}>
            Create salon
          </Button>
        </form>
      </div>

      <Modal
        open={!!result}
        onClose={handleDone}
        title="Salon created"
        actions={
          <Button onClick={handleDone} className="w-full">
            Done
          </Button>
        }
      >
        {result && (
          <div className="flex flex-col gap-3 text-text-primary">
            <p className="text-[13px] text-text-secondary">
              Share these credentials with the salon owner out-of-band (WhatsApp, SMS). The password
              will not be shown again.
            </p>
            <div className="bg-bg border border-border rounded-xl p-3 font-mono text-[12px] break-all">
              <div>
                <span className="text-text-tertiary">Email:</span> {result.email}
              </div>
              <div>
                <span className="text-text-tertiary">Password:</span> {result.temp_password}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              data-testid="admin-new-copy"
              className="inline-flex items-center justify-center gap-2 h-10 rounded-[var(--radius-btn)] border border-border bg-surface text-[13px] font-medium text-text-primary cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={14} /> Copied
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy email + password
                </>
              )}
            </button>
            {result.warning && <p className="text-[12px] text-danger">Warning: {result.warning}</p>}
          </div>
        )}
      </Modal>
    </>
  );
}
