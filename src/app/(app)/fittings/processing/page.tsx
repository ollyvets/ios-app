"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const POLL_INTERVAL = 2000;
const MAX_POLL_TIME = 300_000; // 5 minutes

export default function ProcessingPage() {
  const router = useRouter();
  const calledRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ completed: 0, failed: 0, total: 0 });
  const [phase, setPhase] = useState<"submitting" | "generating">("submitting");

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const raw = sessionStorage.getItem("pending_generation");
    if (!raw) {
      router.replace("/fittings");
      return;
    }
    sessionStorage.removeItem("pending_generation");

    const params = JSON.parse(raw);

    (async () => {
      // 1. Create fitting + records (~3s)
      const { data, error: fnError } = await supabase.functions.invoke("generate-fitting", {
        body: params,
      });

      if (fnError) {
        setError(fnError.message || "Network error. Please try again.");
        return;
      }
      if (data?.error || !data?.fitting_id) {
        setError(data?.error || "Generation failed. Please try again.");
        return;
      }

      const fittingId = data.fitting_id;
      const salonId = data.salon_id;
      const demoPin = data.demo_pin;
      const total = data.images?.length || 0;

      setProgress((p) => ({ ...p, total }));

      // 2. Submit FASHN jobs in parallel (~3s each) — wait for all to complete
      if (data.images && Array.isArray(data.images)) {
        const submitPromises = data.images.map(
          (img: { fitting_image_id: string; dress_id: string; garment_url: string }) =>
            supabase.functions
              .invoke("submit-tryon", {
                body: {
                  fitting_image_id: img.fitting_image_id,
                  fitting_id: fittingId,
                  garment_url: img.garment_url,
                  bride_photo_url: data.bride_photo_url,
                },
              })
              .catch((err: unknown) => {
                console.error(`submit-tryon failed for ${img.dress_id}:`, err);
              })
        );
        await Promise.allSettled(submitPromises);
      }

      setPhase("generating");

      // 3. Poll via poll-tryon until all done. No initial sleep — in mock
      // mode the first poll completes, and in real FASHN the extra call
      // returns "processing" in <200ms and costs nothing.
      const startTime = Date.now();
      while (Date.now() - startTime < MAX_POLL_TIME) {
        const { data: pollData, error: pollError } = await supabase.functions.invoke("poll-tryon", {
          body: { fitting_id: fittingId, salon_id: salonId, demo_pin: demoPin },
        });

        if (!pollError && pollData) {
          setProgress({ completed: pollData.completed, failed: pollData.failed, total });

          if (pollData.processing === 0) {
            sessionStorage.setItem("fitting_origin", "bride");
            router.replace(`/fittings/${fittingId}/`);
            return;
          }
        }

        await sleep(POLL_INTERVAL);
      }

      // Timed out — send user to results page anyway
      sessionStorage.setItem("fitting_origin", "bride");
      router.replace(`/fittings/${fittingId}/`);
    })();
  }, [router]);

  const done = progress.completed + progress.failed;
  const pct = progress.total > 0 ? Math.round((done / progress.total) * 100) : 0;

  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-8">
      <div
        className={`w-40 h-40 bg-accent-light rounded-full flex items-center justify-center text-7xl mx-auto mb-7${!error ? " animate-pulse-glow" : ""}`}
      >
        ✨
      </div>
      {error ? (
        <>
          <h2 className="text-[22px] font-bold text-text-primary mb-2.5">Something went wrong</h2>
          <p className="text-[15px] text-text-secondary mb-7 leading-relaxed">{error}</p>
          <p className="text-[13px] text-text-tertiary leading-relaxed mb-4">
            <a
              href="mailto:support@ibride.online"
              className="text-accent font-semibold no-underline"
            >
              Contact support
            </a>
          </p>
          <button
            onClick={() => router.replace("/tryon")}
            className="px-6 py-2.5 bg-accent text-white rounded-[var(--radius-btn)] text-sm font-semibold border-none cursor-pointer"
          >
            Try Again
          </button>
        </>
      ) : (
        <>
          <h2 className="text-[22px] font-bold text-text-primary mb-2.5">
            Creating your fittings...
          </h2>
          <p className="text-[15px] text-text-secondary mb-2 leading-relaxed">
            {phase === "submitting"
              ? "Submitting..."
              : progress.total > 0
                ? `Look ${progress.completed} of ${progress.total} ready...`
                : "Generating..."}
          </p>
          <div className="w-full h-1.5 progress-track rounded-full overflow-hidden mb-5 relative">
            {phase === "generating" && progress.total > 0 ? (
              <div
                className="h-full bg-accent rounded-full transition-all duration-700 ease-out"
                style={{ width: `${pct}%` }}
              />
            ) : (
              <div className="h-full bg-accent rounded-full w-[40%] animate-indeterminate" />
            )}
          </div>
          <p className="text-[13px] text-text-tertiary leading-relaxed">
            We&apos;re working our magic — your looks are on the way!
          </p>
        </>
      )}
    </div>
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
