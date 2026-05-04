"use client";

// Admin-only debug page for the gpt-image-2 try-on pipeline. Pick any salon
// in staging, then any bride photo + dress that belongs to it, run the test
// edge fn, and eyeball the result. Used during slice-1 quality validation
// before wiring the new provider into the live tryon flow.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";

type Salon = { id: string; salon_name: string };
type Bride = { id: string; name: string };
type BridePhoto = { id: string; image_path: string; created_at: string };
type Dress = { id: string; name: string; image_path: string };

type CaptionsBlob = {
  bride: Record<string, string>;
  dress: Record<string, string>;
};

type TryonResult = {
  prompt: string;
  b64_png: string;
  captions: CaptionsBlob;
};

export default function AdminTryonTestPage() {
  const router = useRouter();

  const [salons, setSalons] = useState<Salon[]>([]);
  const [salonId, setSalonId] = useState<string>("");
  const [brides, setBrides] = useState<Bride[]>([]);
  const [brideId, setBrideId] = useState<string>("");
  const [photos, setPhotos] = useState<BridePhoto[]>([]);
  const [bridePhotoId, setBridePhotoId] = useState<string>("");
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [dressId, setDressId] = useState<string>("");

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryonResult | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("salon_profiles")
        .select("id, salon_name")
        .order("salon_name", { ascending: true });
      if (cancelled) return;
      setSalons(data ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setBrides([]);
    setBrideId("");
    setPhotos([]);
    setBridePhotoId("");
    setDresses([]);
    setDressId("");
    if (!salonId) return;
    let cancelled = false;
    (async () => {
      const [b, d] = await Promise.all([
        supabase
          .from("brides")
          .select("id, name")
          .eq("salon_id", salonId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false }),
        supabase
          .from("dresses")
          .select("id, name, image_path")
          .eq("salon_id", salonId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false }),
      ]);
      if (cancelled) return;
      setBrides(b.data ?? []);
      setDresses(d.data ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [salonId]);

  useEffect(() => {
    setPhotos([]);
    setBridePhotoId("");
    if (!brideId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("bride_photos")
        .select("id, image_path, created_at")
        .eq("bride_id", brideId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      setPhotos(data ?? []);
      if (data?.length) setBridePhotoId(data[0].id);
    })();
    return () => {
      cancelled = true;
    };
  }, [brideId]);

  const canRun = !!brideId && !!bridePhotoId && !!dressId && !running;

  async function handleRun() {
    if (!canRun) return;
    setError(null);
    setResult(null);
    setElapsedSec(null);
    setRunning(true);
    const t0 = performance.now();
    const { data, error: fnErr } = await supabase.functions.invoke("tryon-openai-test", {
      body: { bride_id: brideId, bride_photo_id: bridePhotoId, dress_id: dressId },
    });
    setRunning(false);
    setElapsedSec(Math.round((performance.now() - t0) / 100) / 10);
    if (fnErr || data?.error) {
      setError(data?.error ?? fnErr?.message ?? "Try-on failed");
      return;
    }
    setResult(data as TryonResult);
  }

  return (
    <>
      <TopBar title="Admin — Tryon test" backLabel="Admin" onBack={() => router.push("/admin/")} />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4 flex flex-col gap-3">
        <Select
          label="Salon"
          value={salonId}
          onChange={setSalonId}
          options={salons.map((s) => ({ value: s.id, label: s.salon_name }))}
          testId="tryon-test-salon"
        />
        <Select
          label="Bride"
          value={brideId}
          onChange={setBrideId}
          options={brides.map((b) => ({ value: b.id, label: b.name }))}
          disabled={!salonId}
          testId="tryon-test-bride"
        />
        <Select
          label="Bride photo"
          value={bridePhotoId}
          onChange={setBridePhotoId}
          options={photos.map((p, i) => ({ value: p.id, label: `Photo ${i + 1}` }))}
          disabled={!brideId}
          testId="tryon-test-bride-photo"
        />
        <Select
          label="Dress"
          value={dressId}
          onChange={setDressId}
          options={dresses.map((d) => ({ value: d.id, label: d.name }))}
          disabled={!salonId}
          testId="tryon-test-dress"
        />

        <Button onClick={handleRun} disabled={!canRun} loading={running}>
          {running ? "Running (30–60s)…" : "Run try-on"}
        </Button>

        {error && (
          <div
            role="alert"
            className="bg-surface border border-danger/40 rounded-xl p-3.5 text-[13px] text-danger"
          >
            {error}
          </div>
        )}

        {elapsedSec !== null && !error && (
          <div className="text-[12px] text-text-tertiary">Took {elapsedSec}s</div>
        )}

        {result && (
          <div className="flex flex-col gap-3">
            <img
              src={`data:image/png;base64,${result.b64_png}`}
              alt="Generated try-on"
              data-testid="tryon-test-result-image"
              className="w-full rounded-xl border border-border"
            />
            <details className="bg-surface border border-border rounded-xl p-3 text-[12px]">
              <summary className="cursor-pointer text-text-secondary">Captions</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words text-text-primary">
                {JSON.stringify(result.captions, null, 2)}
              </pre>
            </details>
            <details className="bg-surface border border-border rounded-xl p-3 text-[12px]">
              <summary className="cursor-pointer text-text-secondary">Prompt</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words text-text-primary">
                {result.prompt}
              </pre>
            </details>
          </div>
        )}
      </div>
    </>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
  disabled,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <label className="block">
      <span className="block text-[13px] text-text-secondary mb-1.5">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || options.length === 0}
        data-testid={testId}
        className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent disabled:opacity-50"
      >
        <option value="">— select —</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
