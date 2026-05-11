"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Download, Share2, AlertTriangle } from "lucide-react";
import type { Fitting, FittingImage } from "@/lib/types/database";

type FittingWithBride = Fitting & { bride: { name: string } | null };

function useFittingId() {
  // Static export serves placeholder HTML — useParams returns "_" instead of real ID.
  // Read from window.location directly.
  const [id, setId] = useState("");
  useEffect(() => {
    const match = window.location.pathname.match(/\/fittings\/([^/]+)/);
    if (match) setId(match[1]);
  }, []);
  return id;
}

// Consumes the fitting_origin hint set by the caller (bride detail page or
// tryon Generate). sessionStorage rather than a query string because
// `serve --trailing-slash` strips the query on normalization in CI, so
// `?from=bride` never survives the round trip through the static export.
function useFittingOrigin() {
  const [origin, setOrigin] = useState<string>("");
  useEffect(() => {
    const v = sessionStorage.getItem("fitting_origin") || "";
    setOrigin(v);
    if (v) sessionStorage.removeItem("fitting_origin");
  }, []);
  return origin;
}

export default function FittingDetails() {
  const id = useFittingId();
  const origin = useFittingOrigin();
  const router = useRouter();
  const [fitting, setFitting] = useState<FittingWithBride | null>(null);
  const [images, setImages] = useState<FittingImage[]>([]);
  const [loading, setLoading] = useState(true);

  // When the user arrived from a bride page (or processing), back goes to the
  // bride; otherwise, back to the global /fittings list. The bride_id falls
  // back to the fitting itself so deep links + refreshes still work.
  const backToBride = origin === "bride" && !!fitting?.bride_id;
  const backTarget = backToBride ? `/brides/${fitting!.bride_id}` : "/fittings";
  const backLabel = backToBride && fitting?.bride?.name ? fitting.bride.name : "Fittings";
  const goBack = () => router.push(backTarget);

  const fetchDetails = useCallback(async () => {
    if (!id) return null;
    // Left-join brides to show her name in the subtitle. Soft-deleted
    // brides still return a row — that's intentional: historical fittings
    // should show who they were for at the time.
    const [{ data: f }, { data: imgs }] = await Promise.all([
      supabase
        .from("fittings")
        .select("*, bride:brides(name)")
        .eq("id", id)
        .single<FittingWithBride>(),
      supabase
        .from("fitting_images")
        .select("*")
        .eq("fitting_id", id)
        .order("created_at", { ascending: true }),
    ]);
    setFitting(f);
    setImages(imgs || []);
    setLoading(false);
    return f;
  }, [id]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  // If fitting is still processing, poll until done
  useEffect(() => {
    if (!fitting || fitting.status !== "processing") return;

    const interval = setInterval(async () => {
      // Trigger server-side poll to check FASHN + download results.
      // poll-tryon derives demo state from demo_pins.auth_user_id = salon_id;
      // no demo_pin passthrough needed.
      await supabase.functions.invoke("poll-tryon", {
        body: {
          fitting_id: id,
          salon_id: fitting.salon_id,
        },
      });
      // Re-fetch from DB
      const f = await fetchDetails();
      if (f && f.status !== "processing") {
        clearInterval(interval);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [fitting, id, fetchDetails]);

  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const successful = images.filter(
      (img) => img.status === "completed" && img.generated_image_path
    );
    if (!successful.length) return;
    const loadUrls = async () => {
      const urls: Record<string, string> = {};
      for (const img of successful) {
        const { data } = await supabase.storage
          .from("fitting-results")
          .createSignedUrl(img.generated_image_path!, 3600);
        if (data?.signedUrl) urls[img.id] = data.signedUrl;
      }
      setImageUrls(urls);
    };
    loadUrls();
  }, [images]);

  const getImageUrl = (imgId: string) => imageUrls[imgId] || "";

  const downloadImage = async (url: string, index: number) => {
    const response = await fetch(url);
    const blob = await response.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fitting-${index + 1}.jpg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const shareImage = async (url: string) => {
    if (!navigator.share) return;
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const file = new File([blob], "fitting.jpg", { type: "image/jpeg" });
      await navigator.share({ files: [file] });
    } catch {
      // User cancelled share
    }
  };

  const handleDownloadAll = async () => {
    const successful = images.filter(
      (img) => img.status === "completed" && img.generated_image_path
    );
    for (let i = 0; i < successful.length; i++) {
      await downloadImage(getImageUrl(successful[i].id), i);
    }
  };

  const handleShareAll = async () => {
    if (!navigator.share) return;
    const successful = images.filter(
      (img) => img.status === "completed" && img.generated_image_path
    );
    const files: File[] = [];
    for (const img of successful) {
      const response = await fetch(getImageUrl(img.id));
      const blob = await response.blob();
      files.push(new File([blob], `fitting-${files.length + 1}.jpg`, { type: "image/jpeg" }));
    }
    try {
      await navigator.share({ files });
    } catch {
      // User cancelled
    }
  };

  const successfulImages = images.filter(
    (img) => img.status === "completed" && img.generated_image_path
  );
  const processingImages = images.filter((img) => img.status === "processing");
  const failedImages = images.filter((img) => img.status === "failed");
  const isFullFailure = fitting && fitting.status === "failed";
  const isPartialFailure = fitting && fitting.status === "partial_failed";

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  if (loading) {
    return (
      <>
        <TopBar title="" backLabel={backLabel} onBack={goBack} />
        <div className="flex-1 p-4">
          {[1, 2].map((i) => (
            <div key={i} className="animate-shimmer rounded-[var(--radius-card)] h-[280px] mb-3" />
          ))}
        </div>
      </>
    );
  }

  if (isFullFailure) {
    return (
      <>
        <TopBar title="" backLabel={backLabel} onBack={goBack} />
        <div className="flex-1 flex flex-col items-center text-center pt-10 px-6 gap-3">
          <div className="text-6xl text-danger">⚠️</div>
          <h2 className="text-[22px] font-bold text-danger">Generation Failed</h2>
          <p className="text-sm text-text-secondary leading-relaxed max-w-[270px]">
            {fitting.error_message ||
              "We could not generate this fitting. Please contact us by email."}
          </p>
          <a
            href="mailto:support@ibride.online"
            className="mt-2 px-7 h-12 bg-accent text-white rounded-[var(--radius-btn)] text-[15px] font-semibold flex items-center gap-1.5 no-underline"
          >
            Contact Support
          </a>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        title=""
        backLabel={backLabel}
        onBack={goBack}
        subtitle={
          fitting
            ? fitting.bride?.name
              ? `${fitting.bride.name} · ${formatDate(fitting.created_at)}`
              : formatDate(fitting.created_at)
            : ""
        }
      />

      {/* Sticky progress banner while generating */}
      {fitting?.status === "processing" && images.length > 0 && (
        <div
          className="bg-surface border-b border-border px-4 py-3 shrink-0"
          data-testid="fitting-progress-banner"
        >
          <p className="text-[13px] font-semibold text-text-primary mb-1.5">
            {processingImages.length === images.length
              ? "Starting…"
              : `Look ${successfulImages.length + failedImages.length} of ${images.length} ready…`}
          </p>
          <div className="w-full h-1.5 progress-track rounded-full overflow-hidden mb-1.5 relative">
            {successfulImages.length + failedImages.length > 0 ? (
              <div
                className="h-full bg-accent rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${Math.round(
                    ((successfulImages.length + failedImages.length) / images.length) * 100
                  )}%`,
                }}
              />
            ) : (
              <div className="h-full bg-accent rounded-full w-[40%] animate-indeterminate" />
            )}
          </div>
          <p className="text-[11px] text-text-tertiary leading-relaxed">
            You can close this tab — we&apos;ll finish in the background.
          </p>
        </div>
      )}

      {/* Sticky bulk bar (only once everything is done) */}
      {successfulImages.length > 0 && processingImages.length === 0 && (
        <div className="bg-surface border-b border-border px-4 py-2.5 flex gap-2.5 shrink-0">
          <button
            onClick={handleDownloadAll}
            className="flex-1 h-10 border-[1.5px] border-border rounded-[10px] bg-transparent text-sm font-semibold text-text-primary flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download size={14} /> Download All
          </button>
          <button
            onClick={handleShareAll}
            className="flex-1 h-10 border-[1.5px] border-border rounded-[10px] bg-transparent text-sm font-semibold text-text-primary flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Share2 size={14} /> Share All
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {/* Partial failure banner */}
        {isPartialFailure && failedImages.length > 0 && (
          <div className="bg-[#fff8e7] border border-[#f5c842] rounded-xl p-3.5 text-[13px] text-[#7a5c00] mb-3 flex items-start gap-2 leading-relaxed">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            Some photos could not be generated. Please create another fitting for the failed
            dresses.
          </div>
        )}

        {/* Generated images */}
        {successfulImages.map((img, i) => (
          <div
            key={img.id}
            className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] mb-3 overflow-hidden"
          >
            <div className="w-full">
              {getImageUrl(img.id) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={getImageUrl(img.id)}
                  alt={`Fitting look ${i + 1}`}
                  className="w-full h-auto block"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-[280px] animate-shimmer" />
              )}
            </div>
            <div className="flex p-2.5 gap-2">
              <button
                onClick={() => downloadImage(getImageUrl(img.id), i)}
                className="flex-1 h-9 border-[1.5px] border-border rounded-lg bg-transparent text-[13px] font-medium text-text-secondary flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download size={13} /> Download
              </button>
              <button
                onClick={() => shareImage(getImageUrl(img.id))}
                className="flex-1 h-9 border-[1.5px] border-border rounded-lg bg-transparent text-[13px] font-medium text-text-secondary flex items-center justify-center gap-1 cursor-pointer"
              >
                <Share2 size={13} /> Share
              </button>
            </div>
          </div>
        ))}

        {/* Processing image placeholders */}
        {processingImages.map((img) => (
          <div
            key={img.id}
            className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] mb-3 overflow-hidden"
          >
            <div className="w-full h-[280px] animate-shimmer flex items-center justify-center">
              <span className="text-sm text-text-tertiary font-medium">Generating...</span>
            </div>
          </div>
        ))}

        {/* Failed image placeholders */}
        {failedImages.map((img) => (
          <div
            key={img.id}
            className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] mb-3 overflow-hidden"
          >
            <div className="w-full h-[280px] bg-[#f5f5f5] flex flex-col items-center justify-center gap-2 text-text-tertiary px-6">
              <span className="text-[40px]">⚠️</span>
              <span className="text-[13px]">Generation failed</span>
              {img.error_message && (
                <span className="text-[11px] text-text-tertiary text-center leading-snug">
                  {img.error_message}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
