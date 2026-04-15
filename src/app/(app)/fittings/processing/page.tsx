"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ProcessingPage() {
  const router = useRouter();
  const calledRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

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
      const { data, error: fnError } = await supabase.functions.invoke(
        "generate-fitting",
        { body: params }
      );

      if (fnError || !data?.fitting_id) {
        setError("Generation failed. Please try again.");
        return;
      }

      router.replace(`/fittings/${data.fitting_id}`);
    })();
  }, [router]);

  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-8">
      <div className="w-40 h-40 bg-accent-light rounded-full flex items-center justify-center text-7xl mx-auto mb-7">
        ✨
      </div>
      {error ? (
        <>
          <h2 className="text-[22px] font-bold text-text-primary mb-2.5">
            Something went wrong
          </h2>
          <p className="text-[15px] text-text-secondary mb-7 leading-relaxed">
            {error}
          </p>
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
          <p className="text-[15px] text-text-secondary mb-7 leading-relaxed">
            Generation may take up to 45 seconds.
          </p>
          <div className="w-full h-1.5 bg-border rounded-full overflow-hidden mb-5">
            <div className="h-full bg-accent rounded-full w-[40%] animate-indeterminate" />
          </div>
          <p className="text-[13px] text-text-tertiary leading-relaxed">
            We&apos;re working our magic — your looks are on the way!
          </p>
        </>
      )}
    </div>
  );
}
