"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Trash2, ImageOff } from "lucide-react";
import type { Dress } from "@/lib/types/database";
import { compressImage, pickExtension } from "@/lib/compress";
import { formatDressDate } from "@/lib/format";

const MAX_DRESSES = 50;

export default function CatalogPage() {
  const { user, isDemo } = useAuth();
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Dress | null>(null);
  const [limitModal, setLimitModal] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const salonId = user?.id;

  const fetchDresses = useCallback(async () => {
    if (!salonId) return;
    const { data } = await supabase
      .from("dresses")
      .select("*")
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    setDresses(data || []);
    setLoading(false);
  }, [salonId]);

  useEffect(() => {
    fetchDresses();
  }, [fetchDresses]);

  const handleAdd = () => {
    if (dresses.length >= MAX_DRESSES) {
      setLimitModal(true);
      return;
    }
    fileRef.current?.click();
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !salonId) return;

    const available = MAX_DRESSES - dresses.length;
    const toUpload = files.slice(0, available);

    setUploading(true);
    setUploadError(null);
    setUploadProgress({ done: 0, total: toUpload.length });

    let failures = 0;
    for (let i = 0; i < toUpload.length; i++) {
      const file = toUpload[i];
      const compressed = await compressImage(file);
      const ext = pickExtension(file.name);
      const path = `${salonId}/${crypto.randomUUID()}.${ext}`;

      // Step 1: upload the file. Any failure — storage-js returning an
      // error, throwing, or a network drop — must block the DB insert,
      // since an orphan row with no backing object is the exact bug here.
      let uploadOk = false;
      try {
        const { error: uploadErr } = await supabase.storage
          .from("dresses")
          .upload(path, compressed, {
            contentType: compressed.type || "image/jpeg",
          });
        uploadOk = !uploadErr;
      } catch {
        uploadOk = false;
      }
      if (!uploadOk) {
        failures++;
        setUploadProgress({ done: i + 1, total: toUpload.length });
        continue;
      }

      // Step 2: insert the DB row. If this fails, best-effort-remove the
      // storage file so we don't leak an unreferenced object.
      let insertOk = false;
      try {
        const { error: insertErr } = await supabase.from("dresses").insert({
          salon_id: salonId,
          image_path: path,
        });
        insertOk = !insertErr;
      } catch {
        insertOk = false;
      }
      if (!insertOk) {
        try {
          await supabase.storage.from("dresses").remove([path]);
        } catch {
          /* best-effort; a tiny storage orphan is strictly better than a DB orphan */
        }
        failures++;
      }

      setUploadProgress({ done: i + 1, total: toUpload.length });
    }

    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    if (failures > 0) {
      setUploadError(
        failures === toUpload.length
          ? "Upload failed. Please try again."
          : `Upload failed for ${failures} of ${toUpload.length} dresses. The rest uploaded.`
      );
    }
    fetchDresses();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await supabase
      .from("dresses")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteTarget.id);
    setDeleteTarget(null);
    fetchDresses();
  };

  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [urlsLoaded, setUrlsLoaded] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!dresses.length) {
      setImageUrls({});
      setUrlsLoaded(true);
      return;
    }
    setUrlsLoaded(false);
    let cancelled = false;
    (async () => {
      const urls: Record<string, string> = {};
      for (const dress of dresses) {
        const { data } = await supabase.storage
          .from("dresses")
          .createSignedUrl(dress.image_path, 3600);
        if (data?.signedUrl) urls[dress.id] = data.signedUrl;
      }
      if (cancelled) return;
      setImageUrls(urls);
      setUrlsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [dresses]);

  const markBroken = (id: string) =>
    setBrokenIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });

  if (isDemo) {
    return (
      <>
        <TopBar title="Catalog" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="text-6xl text-text-tertiary">👗</div>
          <p className="text-sm text-text-secondary max-w-[260px]">
            Catalog management is not available in demo mode.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        title="Catalog"
        action={
          <button
            onClick={handleAdd}
            className="text-[15px] font-semibold text-accent cursor-pointer bg-transparent border-none"
          >
            + Add
          </button>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFiles}
        className="hidden"
        data-testid="catalog-file-input"
      />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {uploading && (
          <div className="bg-surface border border-border rounded-xl p-3.5 mb-3">
            <p className="text-[13px] text-text-secondary mb-2">
              Uploading {uploadProgress.done} of {uploadProgress.total}...
            </p>
            <div className="h-1.5 bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-accent rounded-full transition-[width] duration-400"
                style={{
                  width: `${(uploadProgress.done / uploadProgress.total) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {uploadError && !uploading && (
          <div
            role="alert"
            className="bg-surface border border-danger/40 rounded-xl p-3.5 mb-3 text-[13px] text-danger"
          >
            {uploadError}
          </div>
        )}

        {!loading && dresses.length > 0 && (
          <p className="text-[13px] text-text-secondary mb-3">
            {dresses.length} of {MAX_DRESSES} dresses
          </p>
        )}

        {loading ? (
          <>
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-shimmer rounded-xl h-[200px] mb-3" />
            ))}
          </>
        ) : dresses.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="text-6xl text-text-tertiary">👗</div>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed">
              No dresses yet. Add your first dress to start creating fittings.
            </p>
          </div>
        ) : (
          dresses.map((dress) => {
            const url = imageUrls[dress.id];
            const isBroken = brokenIds.has(dress.id) || (urlsLoaded && !url);
            return (
              <div
                key={dress.id}
                data-testid="dress-card"
                className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] mb-3 overflow-hidden"
              >
                <div className="w-full relative">
                  {isBroken ? (
                    <div className="w-full h-[200px] bg-bg flex flex-col items-center justify-center gap-2 text-text-tertiary border-b border-border">
                      <ImageOff size={28} />
                      <p className="text-[12px] px-4 text-center">
                        Image missing. This dress record can be deleted below.
                      </p>
                    </div>
                  ) : url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={url}
                      alt="Dress"
                      className="w-full h-auto block"
                      loading="lazy"
                      onError={() => markBroken(dress.id)}
                    />
                  ) : (
                    <div className="w-full h-[200px] animate-shimmer" />
                  )}
                </div>
                <div className="flex items-center justify-between px-3.5 py-3">
                  <span className="text-[13px] text-text-secondary">
                    {formatDressDate(dress.created_at)}
                  </span>
                  <button
                    onClick={() => setDeleteTarget(dress)}
                    aria-label="Delete dress"
                    className="w-9 h-9 flex items-center justify-center rounded-lg bg-transparent border-none cursor-pointer transition-colors active:bg-bg"
                  >
                    <Trash2 size={18} className="text-text-tertiary" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Limit modal */}
      <Modal
        open={limitModal}
        onClose={() => setLimitModal(false)}
        title="Catalog Full"
        actions={<Button onClick={() => setLimitModal(false)}>OK</Button>}
      >
        Catalog limit reached. Delete dresses to add new ones.
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Dress"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDelete}>
              Delete
            </Button>
          </>
        }
      >
        Remove this dress from your catalog?
      </Modal>
    </>
  );
}
