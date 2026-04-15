"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import type { Dress } from "@/lib/types/database";

const MAX_DRESSES = 50;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB

async function compressImage(file: File): Promise<Blob> {
  if (file.size <= MAX_IMAGE_SIZE) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      const scale = Math.sqrt(MAX_IMAGE_SIZE / file.size);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => resolve(blob || file),
        "image/jpeg",
        0.85
      );
    };
    img.src = url;
  });
}

export default function CatalogPage() {
  const { user, isDemo } = useAuth();
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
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
    setUploadProgress({ done: 0, total: toUpload.length });

    for (let i = 0; i < toUpload.length; i++) {
      const file = toUpload[i];
      const compressed = await compressImage(file);
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${salonId}/${crypto.randomUUID()}.${ext}`;

      await supabase.storage.from("dresses").upload(path, compressed, {
        contentType: compressed.type || "image/jpeg",
      });

      await supabase.from("dresses").insert({
        salon_id: salonId,
        image_path: path,
      });

      setUploadProgress({ done: i + 1, total: toUpload.length });
    }

    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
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
          dresses.map((dress) => (
            <div
              key={dress.id}
              className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] mb-3 overflow-hidden"
            >
              <div className="w-full relative">
                {imageUrls[dress.id] ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={imageUrls[dress.id]}
                    alt="Dress"
                    className="w-full h-auto block"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-[200px] animate-shimmer" />
                )}
              </div>
              <div className="flex items-center justify-between px-3.5 py-3">
                <span className="text-[13px] text-text-secondary">
                  {new Date(dress.created_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <button
                  onClick={() => setDeleteTarget(dress)}
                  className="w-9 h-9 flex items-center justify-center rounded-lg bg-transparent border-none cursor-pointer transition-colors active:bg-bg"
                >
                  <Trash2 size={18} className="text-text-tertiary" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Limit modal */}
      <Modal
        open={limitModal}
        onClose={() => setLimitModal(false)}
        title="Catalog Full"
        actions={
          <Button onClick={() => setLimitModal(false)}>OK</Button>
        }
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
