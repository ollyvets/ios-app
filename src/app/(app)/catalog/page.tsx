"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { StickyAddCTA } from "@/components/sticky-add-cta";
import { Pencil, ImageOff, Search } from "lucide-react";
import type { Dress } from "@/lib/types/database";
import { compressImage, UPLOAD_EXT, UPLOAD_MIME } from "@/lib/compress";

const MAX_DRESSES = 100;
const NAME_MAX = 60;

export default function CatalogPage() {
  const { user, isDemo } = useAuth();
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Upload queue: one "Name this dress" modal per picked file.
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingIndex, setPendingIndex] = useState(0);
  const [pendingName, setPendingName] = useState("");
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [uploadingOne, setUploadingOne] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);

  // Edit + delete
  const [editTarget, setEditTarget] = useState<Dress | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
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

  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileRef.current) fileRef.current.value = "";
    if (!files.length || !salonId) return;

    const available = MAX_DRESSES - dresses.length;
    const toQueue = files.slice(0, available);
    setPendingFiles(toQueue);
    setPendingIndex(0);
    setPendingName("");
    setPendingError(null);
    setUploadError(
      files.length > available
        ? `Only ${available} can be added — catalog limit is ${MAX_DRESSES}.`
        : null
    );
  };

  // Generate + revoke an object URL for the current pending file so the
  // modal can preview it. One-off per file; cleaned up on index change.
  useEffect(() => {
    const file = pendingFiles[pendingIndex];
    if (!file) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFiles, pendingIndex]);

  const handleQueueSkipAll = () => {
    setPendingFiles([]);
    setPendingIndex(0);
    setPendingName("");
    setPendingError(null);
  };

  const handleQueueSave = async () => {
    const file = pendingFiles[pendingIndex];
    if (!file || !salonId) return;

    const trimmed = pendingName.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setPendingError("Name must be 1–60 characters.");
      return;
    }

    setUploadingOne(true);
    setPendingError(null);

    let failed = false;
    try {
      const compressed = await compressImage(file);
      const path = `${salonId}/${crypto.randomUUID()}.${UPLOAD_EXT}`;

      const { error: uploadErr } = await supabase.storage
        .from("dresses")
        .upload(path, compressed, { contentType: UPLOAD_MIME });
      if (uploadErr) throw uploadErr;

      const { error: insertErr } = await supabase
        .from("dresses")
        .insert({ salon_id: salonId, image_path: path, name: trimmed });
      if (insertErr) {
        try {
          await supabase.storage.from("dresses").remove([path]);
        } catch {
          /* best-effort */
        }
        throw insertErr;
      }
      toast.success(`Dress added: ${trimmed}`);
    } catch {
      failed = true;
    }

    setUploadingOne(false);

    // Advance queue regardless of failure — user shouldn't be stuck on a
    // single bad file. Surface the error as a banner after the queue.
    const nextIndex = pendingIndex + 1;
    if (failed) {
      setUploadError(`Upload failed for "${file.name}". The rest continued.`);
      toast.error(`Upload failed: ${file.name}`);
    }

    if (nextIndex >= pendingFiles.length) {
      setPendingFiles([]);
      setPendingIndex(0);
      setPendingName("");
      await fetchDresses();
    } else {
      setPendingIndex(nextIndex);
      setPendingName("");
      await fetchDresses();
    }
  };

  const openEdit = (dress: Dress) => {
    setEditTarget(dress);
    setEditName(dress.name);
    setEditError(null);
  };

  const handleEditSave = async () => {
    if (!editTarget) return;
    const trimmed = editName.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setEditError("Name must be 1–60 characters.");
      return;
    }
    if (trimmed === editTarget.name) {
      setEditTarget(null);
      return;
    }
    setSavingEdit(true);
    const { error } = await supabase
      .from("dresses")
      .update({ name: trimmed })
      .eq("id", editTarget.id);
    setSavingEdit(false);
    if (error) {
      setEditError("Could not save. Please try again.");
      return;
    }
    setDresses((prev) => prev.map((d) => (d.id === editTarget.id ? { ...d, name: trimmed } : d)));
    setEditTarget(null);
    toast.success("Name updated");
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    await supabase
      .from("dresses")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleteTarget.id);
    setDeleteTarget(null);
    fetchDresses();
    toast.success(`Dress deleted: ${name}`);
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

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return dresses;
    return dresses.filter((d) => d.name.toLowerCase().includes(q));
  }, [dresses, filter]);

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

  const currentPendingFile = pendingFiles[pendingIndex];
  const queueOpen = !!currentPendingFile;

  const hasDresses = !loading && dresses.length > 0;

  return (
    <>
      <TopBar title="Catalog" />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFiles}
        className="hidden"
        data-testid="catalog-file-input"
      />

      <div className={`flex-1 overflow-y-auto scrollbar-hide p-4 ${hasDresses ? "pb-24" : ""}`}>
        {!loading && dresses.length > 0 && (
          <div className="relative mb-3">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none"
            />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search dresses…"
              aria-label="Search dresses"
              data-testid="dress-search"
              className="w-full bg-surface border border-border rounded-[var(--radius-btn)] pl-9 pr-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent"
            />
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="bg-surface border border-danger/40 rounded-xl p-3.5 mb-3 text-[13px] text-danger"
          >
            {uploadError}
          </div>
        )}

        {!loading && dresses.length > 0 && (
          <p className="text-[13px] text-text-secondary mb-3">
            {filter
              ? `${filtered.length} of ${dresses.length}`
              : `${dresses.length} of ${MAX_DRESSES}`}{" "}
            dresses
          </p>
        )}

        {loading ? (
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="aspect-[3/4] animate-shimmer rounded-xl" />
            ))}
          </div>
        ) : dresses.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="text-6xl text-text-tertiary">👗</div>
            <p className="text-base font-semibold text-text-primary">No dresses yet</p>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed mb-2">
              Add your first dress to start generating AI try-ons for brides.
            </p>
            <button
              onClick={handleAdd}
              aria-label="Add dress"
              data-testid="catalog-empty-cta"
              className="h-12 px-6 rounded-[var(--radius-btn)] bg-accent text-white text-[15px] font-semibold cursor-pointer shadow-[0_6px_18px_rgba(201,132,127,0.35)] border-none"
            >
              Add your first dress
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-[13px] text-text-secondary text-center pt-6">
            No dresses match &ldquo;{filter.trim()}&rdquo;.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {filtered.map((dress) => {
              const url = imageUrls[dress.id];
              const isBroken = brokenIds.has(dress.id) || (urlsLoaded && !url);
              return (
                <div key={dress.id} data-testid="dress-card" className="flex flex-col gap-1">
                  <button
                    onClick={() => openEdit(dress)}
                    aria-label={`Edit ${dress.name}`}
                    className="aspect-[3/4] rounded-xl bg-accent-light/60 relative overflow-hidden border-none p-0 cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    {isBroken ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-text-tertiary">
                        <ImageOff size={20} />
                        <p className="text-[10px] px-2 text-center">Image missing</p>
                      </div>
                    ) : url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={url}
                        alt={dress.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        onError={() => markBroken(dress.id)}
                      />
                    ) : (
                      <div className="w-full h-full animate-shimmer" />
                    )}
                    <span className="absolute top-1.5 right-1.5 w-6 h-6 bg-white/90 rounded-full flex items-center justify-center">
                      <Pencil size={11} className="text-text-primary" />
                    </span>
                  </button>
                  <p
                    className="text-[11px] font-medium text-text-primary text-center leading-tight px-0.5 min-h-[26px] line-clamp-2"
                    data-testid="dress-name"
                  >
                    {dress.name}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {hasDresses && (
        <StickyAddCTA onClick={handleAdd} label="Add dress" testId="catalog-add-cta" />
      )}

      {/* Name-the-dress modal (queue). Backdrop tap is a no-op so the
          user can't accidentally drop the remaining files — they must
          press "Skip all" or "Save" deliberately. */}
      <Modal
        open={queueOpen}
        onClose={() => {}}
        title="Name this dress"
        actions={
          <>
            <Button variant="ghost" onClick={handleQueueSkipAll} disabled={uploadingOne}>
              Skip all
            </Button>
            <Button onClick={handleQueueSave} loading={uploadingOne} disabled={uploadingOne}>
              Save
            </Button>
          </>
        }
      >
        {pendingPreview && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={pendingPreview}
            alt="Dress preview"
            className="w-20 aspect-[3/4] object-cover rounded-lg mb-3"
          />
        )}
        <label htmlFor="pending-name" className="block text-[13px] text-text-secondary mb-1.5">
          Name
        </label>
        <input
          id="pending-name"
          type="text"
          value={pendingName}
          onChange={(e) => setPendingName(e.target.value)}
          maxLength={NAME_MAX}
          placeholder="e.g. Lace A-line, ivory"
          data-testid="pending-name-input"
          autoFocus
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
        />
        <div className="flex justify-between mt-1 text-[11px] text-text-tertiary">
          <span className={pendingError ? "text-danger" : ""}>{pendingError || "\u00a0"}</span>
          <span>
            {pendingName.length} / {NAME_MAX}
          </span>
        </div>
        {pendingFiles.length > 1 && (
          <p className="text-[12px] text-text-secondary mt-3">
            {pendingIndex + 1} of {pendingFiles.length} · &ldquo;Skip all&rdquo; cancels remaining
            uploads.
          </p>
        )}
      </Modal>

      {/* Rename modal (click a tile) */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Edit dress"
        actions={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button onClick={handleEditSave} loading={savingEdit} disabled={savingEdit}>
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
          data-testid="edit-name-input"
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
        />
        <div className="flex justify-between mt-1 text-[11px] text-text-tertiary">
          <span className={editError ? "text-danger" : ""}>{editError || "\u00a0"}</span>
          <span>
            {editName.length} / {NAME_MAX}
          </span>
        </div>

        <button
          onClick={() => {
            if (editTarget) {
              setDeleteTarget(editTarget);
              setEditTarget(null);
            }
          }}
          disabled={savingEdit}
          className="mt-4 text-[13px] text-danger font-semibold bg-transparent border-none cursor-pointer disabled:opacity-50"
        >
          Delete dress
        </button>
      </Modal>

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
        title="Delete dress"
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
        Remove {deleteTarget ? <strong>{deleteTarget.name}</strong> : "this dress"} from your
        catalog?
      </Modal>
    </>
  );
}
