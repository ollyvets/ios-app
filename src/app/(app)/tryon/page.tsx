"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Check, ImagePlus } from "lucide-react";
import type { Dress } from "@/lib/types/database";

const MAX_SELECTION = 10;

export default function TryOnPage() {
  const router = useRouter();
  const { user, profile, isDemo, demoPin } = useAuth();
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bridePhoto, setBridePhoto] = useState<File | null>(null);
  const [bridePreview, setBridePreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [lowCreditsModal, setLowCreditsModal] = useState(false);
  const [noCreditsModal, setNoCreditsModal] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const salonId = user?.id;
  const remaining = profile
    ? profile.tryons_limit - profile.tryons_used
    : 999;

  const fetchDresses = useCallback(async () => {
    if (!salonId && !isDemo) return;
    if (isDemo) {
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from("dresses")
      .select("*")
      .eq("salon_id", salonId!)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    setDresses(data || []);
    setLoading(false);
  }, [salonId, isDemo]);

  useEffect(() => {
    fetchDresses();
  }, [fetchDresses]);

  const toggleDress = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < MAX_SELECTION) {
        next.add(id);
      }
      return next;
    });
  };

  const handleBridePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBridePhoto(file);
    setBridePreview(URL.createObjectURL(file));
  };

  const handleGenerate = async () => {
    if (!bridePhoto || selected.size === 0) return;

    if (remaining <= 0) {
      setNoCreditsModal(true);
      return;
    }
    if (selected.size > remaining) {
      setLowCreditsModal(true);
      return;
    }

    setGenerating(true);

    // Upload bride photo
    const ext = bridePhoto.name.split(".").pop() || "jpg";
    const bridePhotoPath = `${salonId || "demo"}/${crypto.randomUUID()}.${ext}`;
    await supabase.storage
      .from("bride-photos")
      .upload(bridePhotoPath, bridePhoto, { contentType: bridePhoto.type });

    // Store generation params for processing page to use
    sessionStorage.setItem(
      "pending_generation",
      JSON.stringify({
        salon_id: salonId,
        bride_photo_path: bridePhotoPath,
        dress_ids: Array.from(selected),
        demo_pin: demoPin,
      })
    );

    router.replace("/fittings/processing");
  };

  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!dresses.length) return;
    const loadUrls = async () => {
      const urls: Record<string, string> = {};
      for (const dress of dresses) {
        const { data } = await supabase.storage
          .from("dresses")
          .createSignedUrl(dress.image_path, 3600);
        if (data?.signedUrl) urls[dress.id] = data.signedUrl;
      }
      setImageUrls(urls);
    };
    loadUrls();
  }, [dresses]);

  const canGenerate = selected.size > 0 && bridePhoto !== null;

  return (
    <>
      <TopBar title="New Try-On" />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleBridePhoto}
        className="hidden"
      />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {loading ? (
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="aspect-[3/4] animate-shimmer rounded-[10px]" />
            ))}
          </div>
        ) : dresses.length === 0 && !isDemo ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="text-6xl text-text-tertiary">👗</div>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed">
              You need at least one dress in your catalog before creating a fitting.
            </p>
            <Button
              className="!w-auto px-6"
              onClick={() => router.push("/catalog")}
            >
              Go to Catalog
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-text-primary mb-2.5">
              Select dresses
            </p>
            <div className="grid grid-cols-3 gap-2 mb-2">
              {dresses.map((dress) => {
                const isSelected = selected.has(dress.id);
                return (
                  <button
                    key={dress.id}
                    onClick={() => toggleDress(dress.id)}
                    className={`aspect-[3/4] rounded-[10px] relative cursor-pointer border-[2.5px] transition-colors overflow-hidden bg-transparent p-0 ${
                      isSelected ? "border-accent" : "border-transparent"
                    }`}
                  >
                    {imageUrls[dress.id] ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={imageUrls[dress.id]}
                        alt="Dress"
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
                );
              })}
            </div>
            <p className="text-[13px] text-text-secondary mb-5">
              {selected.size} of {MAX_SELECTION} selected
            </p>

            <div className="h-px bg-border my-5" />

            <p className="text-sm font-semibold text-text-primary mb-2.5">
              Bride photo
            </p>

            {bridePreview ? (
              <div className="flex items-center gap-2 px-3.5 py-3 bg-[#edf7f1] rounded-[var(--radius-btn)] text-sm text-success font-medium mb-1">
                <Check size={16} />
                Photo selected
                <button
                  onClick={() => {
                    setBridePhoto(null);
                    setBridePreview(null);
                  }}
                  className="ml-auto text-text-tertiary text-xs bg-transparent border-none cursor-pointer"
                >
                  Change
                </button>
              </div>
            ) : (
              <button
                onClick={() => fileRef.current?.click()}
                className="w-full h-14 border-2 border-dashed border-border rounded-[var(--radius-btn)] bg-transparent flex items-center justify-center gap-2 text-[15px] font-medium text-text-secondary cursor-pointer transition-colors"
              >
                <ImagePlus size={18} />
                Select bride photo
              </button>
            )}

            <div className="mt-6">
              <Button
                onClick={handleGenerate}
                disabled={!canGenerate || generating}
                loading={generating}
              >
                Generate
              </Button>
              <p className="text-[13px] text-text-tertiary text-center mt-4">
                Try-ons left: {remaining}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Low credits */}
      <Modal
        open={lowCreditsModal}
        onClose={() => setLowCreditsModal(false)}
        title="Not Enough Try-Ons"
        actions={
          <>
            <Button onClick={() => setLowCreditsModal(false)}>OK</Button>
          </>
        }
      >
        <p>
          You do not have enough try-ons for all selected dresses. Please
          unselect some dresses to continue.
        </p>
        <p className="mt-3">
          <a href="mailto:support@ibride.online" className="text-accent font-semibold no-underline">
            Contact us by email
          </a>
        </p>
      </Modal>

      {/* No credits */}
      <Modal
        open={noCreditsModal}
        onClose={() => setNoCreditsModal(false)}
        title="No Try-Ons Left"
        actions={
          <Button onClick={() => setNoCreditsModal(false)}>OK</Button>
        }
      >
        <p>
          You have no try-ons left. Please contact us by email to get more.
        </p>
        <p className="mt-3">
          <a href="mailto:support@ibride.online" className="text-accent font-semibold no-underline">
            support@ibride.online
          </a>
        </p>
      </Modal>
    </>
  );
}
