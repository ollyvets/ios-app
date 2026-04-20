"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";

const NAME_MIN = 1;
const NAME_MAX = 100;
const PHONE_MIN = 3;
const PHONE_MAX = 32;

export default function NewBridePage() {
  const router = useRouter();
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const salonId = user?.id;

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();
  const nameValid = trimmedName.length >= NAME_MIN && trimmedName.length <= NAME_MAX;
  const phoneValid =
    trimmedPhone.length === 0 ||
    (trimmedPhone.length >= PHONE_MIN && trimmedPhone.length <= PHONE_MAX);
  const canSave = !!salonId && nameValid && phoneValid && !saving;

  const handleSave = async () => {
    if (!canSave || !salonId) return;
    setSaving(true);
    setError(null);

    const { data, error: insertError } = await supabase
      .from("brides")
      .insert({
        salon_id: salonId,
        name: trimmedName,
        phone: trimmedPhone || null,
      })
      .select("id")
      .single();

    if (insertError || !data) {
      setError("Could not save. Please try again.");
      setSaving(false);
      return;
    }

    toast.success(`Bride added: ${trimmedName}`);
    router.replace(`/brides/${data.id}`);
  };

  return (
    <>
      <TopBar title="New bride" backLabel="Brides" onBack={() => router.push("/brides")} />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        <label htmlFor="bride-name" className="block text-[13px] text-text-secondary mb-1.5">
          Name
        </label>
        <input
          id="bride-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Bride's name"
          maxLength={NAME_MAX}
          autoFocus
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3.5 py-3 text-[15px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent mb-4"
        />

        <label htmlFor="bride-phone" className="block text-[13px] text-text-secondary mb-1.5">
          Phone <span className="text-[11px] text-text-tertiary ml-1">optional</span>
        </label>
        <input
          id="bride-phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+1 555 234 0988"
          maxLength={PHONE_MAX}
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3.5 py-3 text-[15px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent mb-4"
        />

        {error && <p className="text-[13px] text-danger mb-3">{error}</p>}

        <Button onClick={handleSave} disabled={!canSave} loading={saving}>
          Save
        </Button>
      </div>
    </>
  );
}
