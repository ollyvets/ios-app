"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import type { Dress } from "@/lib/types/database";

const MAX_SELECTION = 10;
const SIGNED_URL_TTL = 3600;

type PendingTryon = {
  bride_id: string;
  bride_name: string;
  bride_photo_id: string;
  bride_photo_path: string;
};

export default function TryOnPage() {
  const router = useRouter();
  const { user, profile, demoPin, loading: authLoading } = useAuth();
  const salonId = user?.id;
  const remaining = profile ? profile.tryons_limit - profile.tryons_used : 999;

  const [pending, setPending] = useState<PendingTryon | null>(null);
  const [bridePhotoUrl, setBridePhotoUrl] = useState<string | null>(null);
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [lowCreditsModal, setLowCreditsModal] = useState(false);
  const [noCreditsModal, setNoCreditsModal] = useState(false);

  // Entry point: /tryon is always reached via a bride's "Try On" CTA which
  // stashes pending_tryon in sessionStorage. Demo users now have real auth
  // sessions (Slice 6) and go through the same flow — no band-aid redirect.
  useEffect(() => {
    if (authLoading) return;
    const raw = sessionStorage.getItem("pending_tryon");
    if (!raw) {
      router.replace("/brides");
      return;
    }
    try {
      setPending(JSON.parse(raw) as PendingTryon);
    } catch {
      sessionStorage.removeItem("pending_tryon");
      router.replace("/brides");
    }
  }, [authLoading, router]);

  useEffect(() => {
    if (!pending || !salonId) return;
    (async () => {
      const { data } = await supabase
        .from("dresses")
        .select("*")
        .eq("salon_id", salonId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      setDresses(data || []);
      setLoading(false);
    })();
  }, [pending, salonId]);

  useEffect(() => {
    if (!pending) return;
    (async () => {
      const { data } = await supabase.storage
        .from("bride-photos")
        .createSignedUrl(pending.bride_photo_path, SIGNED_URL_TTL);
      if (data?.signedUrl) setBridePhotoUrl(data.signedUrl);
    })();
  }, [pending]);

  useEffect(() => {
    if (!dresses.length) {
      setImageUrls({});
      return;
    }
    let cancelled = false;
    (async () => {
      const urls: Record<string, string> = {};
      for (const dress of dresses) {
        const { data } = await supabase.storage
          .from("dresses")
          .createSignedUrl(dress.image_path, SIGNED_URL_TTL);
        if (data?.signedUrl) urls[dress.id] = data.signedUrl;
      }
      if (!cancelled) setImageUrls(urls);
    })();
    return () => {
      cancelled = true;
    };
  }, [dresses]);

  const toggleDress = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_SELECTION) next.add(id);
      return next;
    });
  };

  const handleGenerate = async () => {
    if (!pending || selected.size === 0) return;
    if (remaining <= 0) {
      setNoCreditsModal(true);
      return;
    }
    if (selected.size > remaining) {
      setLowCreditsModal(true);
      return;
    }

    setGenerating(true);

    // Server-side FASHN submission: generate-fitting now creates the fitting
    // row + fitting_images rows AND submits all FASHN jobs before returning.
    // Browser's only remaining job is to poll the fitting-details page for
    // completion (resume polling survives tab close; the reconcile cron is the
    // server-side safety net).
    const { data, error: fnError } = await supabase.functions.invoke("generate-fitting", {
      body: {
        salon_id: salonId,
        bride_id: pending.bride_id,
        bride_photo_path: pending.bride_photo_path,
        dress_ids: Array.from(selected),
        demo_pin: demoPin,
      },
    });

    if (fnError || data?.error || !data?.fitting_id) {
      setGenerating(false);
      setGenerateError(
        data?.error || fnError?.message || "Something went wrong. Please try again."
      );
      return;
    }

    sessionStorage.removeItem("pending_tryon");
    sessionStorage.setItem("fitting_origin", "bride");
    router.replace(`/fittings/${data.fitting_id}/`);
  };

  const canGenerate = !!pending && selected.size > 0;

  if (!pending) return null;

  return (
    <>
      <TopBar
        title="Pick dresses"
        subtitle="Pick dresses"
        backLabel={pending.bride_name}
        onBack={() => router.replace(`/brides/${pending.bride_id}`)}
      />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        <div className="flex items-center gap-3 bg-accent-light/60 rounded-xl px-3 py-2 mb-4">
          {bridePhotoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={bridePhotoUrl}
              alt={`${pending.bride_name} photo`}
              className="w-8 h-10 object-cover rounded-md"
            />
          ) : (
            <div className="w-8 h-10 animate-shimmer rounded-md" />
          )}
          <div className="text-[13px] leading-tight">
            Trying on for <span className="font-semibold">{pending.bride_name}</span>
            <div className="text-[11px] text-text-tertiary">This photo will be used.</div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="aspect-[3/4] animate-shimmer rounded-[10px]" />
            ))}
          </div>
        ) : dresses.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="text-6xl text-text-tertiary">👗</div>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed">
              You need at least one dress in your catalog before creating a fitting.
            </p>
            <Button className="!w-auto px-6" onClick={() => router.push("/catalog")}>
              Go to Catalog
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-text-primary mb-2.5">Select dresses</p>
            <div className="grid grid-cols-3 gap-2 mb-2">
              {dresses.map((dress) => {
                const isSelected = selected.has(dress.id);
                return (
                  <div key={dress.id} className="flex flex-col gap-1">
                    <button
                      onClick={() => toggleDress(dress.id)}
                      aria-pressed={isSelected}
                      aria-label={`${dress.name}${isSelected ? ", selected" : ""}`}
                      data-testid="tryon-dress-tile"
                      className={`aspect-[3/4] rounded-[10px] relative cursor-pointer border-[2.5px] transition-colors overflow-hidden bg-transparent p-0 ${
                        isSelected ? "border-accent" : "border-transparent"
                      }`}
                    >
                      {imageUrls[dress.id] ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={imageUrls[dress.id]}
                          alt={dress.name}
                          className="w-full h-full object-cover rounded-[8px]"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full animate-shimmer rounded-[8px]" />
                      )}
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 bg-accent rounded-full flex items-center justify-center">
                          <Check size={11} className="text-white" />
                        </span>
                      )}
                    </button>
                    <p className="text-[11px] font-medium text-text-primary text-center leading-tight px-0.5 min-h-[26px] line-clamp-2">
                      {dress.name}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="text-[13px] text-text-secondary mb-5">
              {selected.size} of {MAX_SELECTION} selected
            </p>

            <div className="mt-6">
              {generateError && (
                <div className="mb-3 rounded-xl bg-[#fff0ef] border border-[#f0c2bf] px-3.5 py-2.5 text-[13px] text-[#8a2a25] leading-relaxed">
                  {generateError}
                </div>
              )}
              <Button
                onClick={handleGenerate}
                disabled={!canGenerate || generating}
                loading={generating}
              >
                Generate {selected.size > 0 ? `(${selected.size})` : ""}
              </Button>
              <p className="text-[13px] text-text-tertiary text-center mt-4">
                Try-ons left: {remaining}
              </p>
            </div>
          </>
        )}
      </div>

      <Modal
        open={lowCreditsModal}
        onClose={() => setLowCreditsModal(false)}
        title="Not Enough Try-Ons"
        actions={<Button onClick={() => setLowCreditsModal(false)}>OK</Button>}
      >
        <p>
          You do not have enough try-ons for all selected dresses. Please unselect some dresses to
          continue.
        </p>
        <p className="mt-3">
          <a href="mailto:support@ibride.online" className="text-accent font-semibold no-underline">
            Contact us by email
          </a>
        </p>
      </Modal>

      <Modal
        open={noCreditsModal}
        onClose={() => setNoCreditsModal(false)}
        title="No Try-Ons Left"
        actions={<Button onClick={() => setNoCreditsModal(false)}>OK</Button>}
      >
        <p>You have no try-ons left. Please contact us by email to get more.</p>
        <p className="mt-3">
          <a href="mailto:support@ibride.online" className="text-accent font-semibold no-underline">
            support@ibride.online
          </a>
        </p>
      </Modal>
    </>
  );
}
