"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { BridePhotoTile } from "@/components/bride-photo-tile";
import { compressImage, pickExtension } from "@/lib/compress";
import { Pencil, Trash2 } from "lucide-react";
import type { Bride, BridePhoto } from "@/lib/types/database";

const NAME_MAX = 100;
const PHONE_MIN = 3;
const PHONE_MAX = 32;
const MAX_PHOTOS = 3;
const SIGNED_URL_TTL = 3600;

function useBrideId() {
  // Static export: useParams returns "_". Read from window.location.
  const [id, setId] = useState("");
  useEffect(() => {
    const match = window.location.pathname.match(/\/brides\/([^/]+)/);
    if (match) setId(match[1]);
  }, []);
  return id;
}

export default function BrideDetails() {
  const router = useRouter();
  const { user } = useAuth();
  const id = useBrideId();

  const [bride, setBride] = useState<Bride | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [photos, setPhotos] = useState<BridePhoto[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deletePhotoTarget, setDeletePhotoTarget] = useState<BridePhoto | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const salonId = user?.id;

  const fetchBride = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase
      .from("brides")
      .select("*")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!data) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setBride(data);
    setLoading(false);
  }, [id]);

  const fetchPhotos = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase
      .from("bride_photos")
      .select("*")
      .eq("bride_id", id)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    setPhotos(data || []);
  }, [id]);

  useEffect(() => {
    fetchBride();
  }, [fetchBride]);

  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  useEffect(() => {
    if (!photos.length) {
      setPhotoUrls({});
      return;
    }
    let cancelled = false;
    (async () => {
      const urls: Record<string, string> = {};
      for (const p of photos) {
        const { data } = await supabase.storage
          .from("bride-photos")
          .createSignedUrl(p.image_path, SIGNED_URL_TTL);
        if (data?.signedUrl) urls[p.id] = data.signedUrl;
      }
      if (!cancelled) setPhotoUrls(urls);
    })();
    return () => {
      cancelled = true;
    };
  }, [photos]);

  // Default-select the first photo so UX is ready for Slice 4's try-on CTA.
  useEffect(() => {
    if (!photos.length) {
      setSelectedPhotoId(null);
      return;
    }
    if (!selectedPhotoId || !photos.find((p) => p.id === selectedPhotoId)) {
      setSelectedPhotoId(photos[0].id);
    }
  }, [photos, selectedPhotoId]);

  const openEdit = () => {
    if (!bride) return;
    setEditName(bride.name);
    setEditPhone(bride.phone || "");
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!bride) return;
    const trimmedName = editName.trim();
    const trimmedPhone = editPhone.trim();
    if (trimmedName.length < 1 || trimmedName.length > NAME_MAX) {
      setEditError("Name must be 1–100 characters.");
      return;
    }
    if (
      trimmedPhone.length > 0 &&
      (trimmedPhone.length < PHONE_MIN || trimmedPhone.length > PHONE_MAX)
    ) {
      setEditError("Phone must be 3–32 characters.");
      return;
    }

    setSaving(true);
    setEditError(null);

    const { error } = await supabase
      .from("brides")
      .update({ name: trimmedName, phone: trimmedPhone || null })
      .eq("id", bride.id);

    if (error) {
      setEditError("Could not save. Please try again.");
      setSaving(false);
      return;
    }

    setBride({ ...bride, name: trimmedName, phone: trimmedPhone || null });
    setSaving(false);
    setEditOpen(false);
  };

  const handleDelete = async () => {
    if (!bride) return;
    setDeleting(true);
    await supabase
      .from("brides")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", bride.id);
    setDeleting(false);
    setDeleteOpen(false);
    router.replace("/brides");
  };

  const atCap = photos.length >= MAX_PHOTOS;

  const handleAddClick = () => {
    if (atCap || uploading) return;
    setUploadError(null);
    fileRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file || !bride || !salonId) return;

    if (atCap) {
      setUploadError("Photo limit reached. Delete one to add a new photo.");
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const compressed = await compressImage(file);
      const ext = pickExtension(file.name);
      const path = `${salonId}/${bride.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from("bride-photos")
        .upload(path, compressed, {
          contentType: compressed.type || "image/jpeg",
        });
      if (uploadErr) throw uploadErr;

      const { error: insertErr } = await supabase
        .from("bride_photos")
        .insert({ bride_id: bride.id, image_path: path });
      if (insertErr) throw insertErr;

      await fetchPhotos();
    } catch {
      setUploadError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const confirmDeletePhoto = async () => {
    if (!deletePhotoTarget) return;
    await supabase
      .from("bride_photos")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deletePhotoTarget.id);
    if (selectedPhotoId === deletePhotoTarget.id) setSelectedPhotoId(null);
    setDeletePhotoTarget(null);
    await fetchPhotos();
  };

  const canTryon = photos.length > 0 && !!selectedPhotoId;

  const handleStartTryon = () => {
    if (!bride || !selectedPhotoId) return;
    const photo = photos.find((p) => p.id === selectedPhotoId);
    if (!photo) return;
    sessionStorage.setItem(
      "pending_tryon",
      JSON.stringify({
        bride_id: bride.id,
        bride_name: bride.name,
        bride_photo_id: photo.id,
        bride_photo_path: photo.image_path,
      })
    );
    router.push("/tryon");
  };

  if (loading) {
    return (
      <>
        <TopBar title="" backLabel="Brides" onBack={() => router.push("/brides")} />
        <div className="flex-1 p-4">
          <div className="animate-shimmer h-7 w-44 rounded-md mb-3" />
          <div className="animate-shimmer h-4 w-32 rounded-md" />
        </div>
      </>
    );
  }

  if (notFound || !bride) {
    return (
      <>
        <TopBar title="Brides" backLabel="Brides" onBack={() => router.push("/brides")} />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="text-5xl text-text-tertiary">?</div>
          <p className="text-base font-semibold text-text-primary">Bride not found</p>
          <p className="text-sm text-text-secondary max-w-[260px]">
            She may have been deleted or the link is wrong.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        title={bride.name}
        backLabel="Brides"
        onBack={() => router.push("/brides")}
        subtitle={bride.name}
        action={
          <div className="flex gap-1">
            <button
              onClick={openEdit}
              aria-label="Edit bride"
              className="w-8 h-8 rounded-full bg-surface border border-border flex items-center justify-center cursor-pointer"
            >
              <Pencil size={14} className="text-text-primary" />
            </button>
            <button
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete bride"
              className="w-8 h-8 rounded-full bg-surface border border-border flex items-center justify-center cursor-pointer"
            >
              <Trash2 size={14} className="text-danger" />
            </button>
          </div>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
        data-testid="bride-photo-input"
      />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        <h1 className="text-xl font-bold text-text-primary mb-1">{bride.name}</h1>
        <div
          className={`text-sm mb-4 ${bride.phone ? "text-text-secondary" : "text-text-tertiary"}`}
        >
          {bride.phone || "No phone number"}
        </div>

        <div className="text-[12px] uppercase tracking-wider text-text-secondary mb-3">
          Photos · {photos.length} / {MAX_PHOTOS}
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          {photos.map((photo, i) => (
            <BridePhotoTile
              key={photo.id}
              signedUrl={photoUrls[photo.id] || null}
              index={i}
              selected={selectedPhotoId === photo.id}
              onSelect={() => setSelectedPhotoId(photo.id)}
              onDelete={() => setDeletePhotoTarget(photo)}
            />
          ))}

          {!atCap && (
            <button
              onClick={handleAddClick}
              disabled={uploading}
              aria-label="Add photo"
              className="aspect-[3/4] rounded-xl bg-accent-light/60 border border-dashed border-accent/40 flex items-center justify-center text-accent text-3xl cursor-pointer disabled:opacity-50 disabled:cursor-wait"
            >
              {uploading ? (
                <span className="w-6 h-6 border-[2.5px] border-accent border-r-accent/30 rounded-full animate-spin" />
              ) : (
                "+"
              )}
            </button>
          )}
        </div>

        {atCap ? (
          <p className="text-[12px] text-danger">
            Photo limit reached. Delete one to add a new photo.
          </p>
        ) : photos.length === 0 ? (
          <p className="text-[12px] text-text-tertiary">Add a photo to start a try-on.</p>
        ) : (
          <p className="text-[12px] text-text-secondary">
            Selected photo will be used for the try-on.
          </p>
        )}

        {uploadError && <p className="text-[12px] text-danger mt-2">{uploadError}</p>}

        <div className="mt-6">
          <Button onClick={handleStartTryon} disabled={!canTryon} data-testid="start-tryon">
            Try on dresses
          </Button>
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit bride"
        actions={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveEdit} loading={saving}>
              Save
            </Button>
          </>
        }
      >
        <label htmlFor="edit-name" className="block text-[13px] text-text-secondary mb-1.5">
          Name
        </label>
        <input
          id="edit-name"
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          maxLength={NAME_MAX}
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] mb-3 outline-none focus:border-accent"
        />
        <label htmlFor="edit-phone" className="block text-[13px] text-text-secondary mb-1.5">
          Phone <span className="text-[11px] text-text-tertiary ml-1">optional</span>
        </label>
        <input
          id="edit-phone"
          type="tel"
          value={editPhone}
          onChange={(e) => setEditPhone(e.target.value)}
          maxLength={PHONE_MAX}
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
        />
        {editError && <p className="text-[13px] text-danger mt-3">{editError}</p>}
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => (deleting ? null : setDeleteOpen(false))}
        title="Delete bride"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDelete} loading={deleting}>
              Delete
            </Button>
          </>
        }
      >
        Remove <strong>{bride.name}</strong> from your brides? Her past fittings will stay visible
        in the Fittings tab.
      </Modal>

      <Modal
        open={!!deletePhotoTarget}
        onClose={() => setDeletePhotoTarget(null)}
        title="Delete photo"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeletePhotoTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmDeletePhoto}>
              Delete
            </Button>
          </>
        }
      >
        Remove this photo from {bride.name}&apos;s gallery?
      </Modal>
    </>
  );
}
