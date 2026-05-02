"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { compressImage, UPLOAD_EXT, UPLOAD_MIME } from "@/lib/compress";
import { StickyAddCTA } from "@/components/sticky-add-cta";
import { toast } from "sonner";
import { Pencil, Camera, Sparkles, ArrowRight, Heart, PartyPopper } from "lucide-react";

const NAME_MIN = 1;
const NAME_MAX = 80;
const SIGNED_URL_TTL = 3600;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, profile, isDemo, isAdmin, signOut, refreshProfile } = useAuth();

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [nameOpen, setNameOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const [logoutModal, setLogoutModal] = useState(false);
  const [finishingOnboarding, setFinishingOnboarding] = useState(false);

  // `isFirstRun` freezes on the *initial* value of onboarded_at so the
  // welcome banner + Continue CTA don't disappear mid-screen when we stamp
  // onboarded_at on the Continue-to-Home tap. The effect below captures it
  // once the profile first loads.
  const [isFirstRun, setIsFirstRun] = useState<boolean | null>(null);

  // Adaptive quick-start: snapshot dress + bride counts once when first-run
  // Profile mounts so the card doesn't flicker while a user is mid-flow.
  // State stays frozen until the user navigates away and comes back
  // (component remounts), which is exactly when we want the next step to
  // appear.
  type QuickStart = "add-dress" | "add-bride" | "done";
  const [quickStart, setQuickStart] = useState<QuickStart | null>(null);

  const avatarRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  const salonId = user?.id;
  const used = profile?.tryons_used ?? 0;
  const limit = profile?.tryons_limit ?? 0;
  const remaining = limit - used;
  const pct = limit > 0 ? (used / limit) * 100 : 0;

  // Signed URLs refresh whenever the underlying path changes.
  useEffect(() => {
    if (!profile?.avatar_path) {
      setAvatarUrl(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.storage
        .from("salon-assets")
        .createSignedUrl(profile.avatar_path!, SIGNED_URL_TTL);
      if (!cancelled && data?.signedUrl) setAvatarUrl(data.signedUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.avatar_path]);

  useEffect(() => {
    if (!profile?.cover_path) {
      setCoverUrl(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase.storage
        .from("salon-assets")
        .createSignedUrl(profile.cover_path!, SIGNED_URL_TTL);
      if (!cancelled && data?.signedUrl) setCoverUrl(data.signedUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.cover_path]);

  // Freeze the first-run decision when the profile first loads. After
  // Continue-to-Home stamps onboarded_at, the banner stays hidden on
  // subsequent visits without this snapshot flickering during the stamp.
  useEffect(() => {
    if (isFirstRun === null && profile) {
      setIsFirstRun(!profile.onboarded_at);
    }
  }, [profile, isFirstRun]);

  // Snapshot the adaptive quick-start state once for first-run users. Two
  // count-only queries keep this cheap. State is frozen — it only refreshes
  // when the component remounts (i.e. the user navigates back to Profile).
  useEffect(() => {
    if (!isFirstRun || quickStart !== null || !salonId) return;
    let cancelled = false;
    (async () => {
      const [{ count: dressCount }, { count: brideCount }] = await Promise.all([
        supabase
          .from("dresses")
          .select("id", { count: "exact", head: true })
          .eq("salon_id", salonId)
          .is("deleted_at", null),
        supabase
          .from("brides")
          .select("id", { count: "exact", head: true })
          .eq("salon_id", salonId)
          .is("deleted_at", null),
      ]);
      if (cancelled) return;
      const dresses = dressCount ?? 0;
      const brides = brideCount ?? 0;
      setQuickStart(dresses === 0 ? "add-dress" : brides === 0 ? "add-bride" : "done");
    })();
    return () => {
      cancelled = true;
    };
  }, [isFirstRun, quickStart, salonId]);

  const handleLogout = async () => {
    await signOut();
    router.replace("/login");
  };

  const handleContinueToHome = async () => {
    if (!profile) return;
    setFinishingOnboarding(true);
    // Stamp onboarded_at even if the UPDATE fails — we'd rather skip the
    // banner next time than loop the user through it on a transient error.
    const { error } = await supabase
      .from("salon_profiles")
      .update({ onboarded_at: new Date().toISOString() })
      .eq("id", profile.id);
    if (error) {
      console.warn("Failed to stamp onboarded_at, continuing anyway:", error.message);
    }
    await refreshProfile();
    router.replace("/home");
  };

  const openNameModal = () => {
    if (!profile) return;
    setEditName(profile.salon_name);
    setNameError(null);
    setNameOpen(true);
  };

  const handleSaveName = async () => {
    if (!profile) return;
    const trimmed = editName.trim();
    if (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX) {
      setNameError(`Name must be ${NAME_MIN}–${NAME_MAX} characters.`);
      return;
    }
    setSavingName(true);
    const { error } = await supabase
      .from("salon_profiles")
      .update({ salon_name: trimmed })
      .eq("id", profile.id);
    setSavingName(false);
    if (error) {
      setNameError("Could not save. Please try again.");
      return;
    }
    await refreshProfile();
    setNameOpen(false);
  };

  const uploadAsset = useCallback(
    async (kind: "avatar" | "cover", file: File) => {
      if (!salonId || !profile) return;

      const isAvatar = kind === "avatar";
      if (isAvatar) setAvatarBusy(true);
      else setCoverBusy(true);
      setUploadError(null);

      const oldPath = isAvatar ? profile.avatar_path : profile.cover_path;
      try {
        const compressed = await compressImage(file);
        const newPath = `${salonId}/${kind}-${crypto.randomUUID()}.${UPLOAD_EXT}`;

        const { error: uploadErr } = await supabase.storage
          .from("salon-assets")
          .upload(newPath, compressed, { contentType: UPLOAD_MIME });
        if (uploadErr) throw uploadErr;

        const { error: updateErr } = await supabase
          .from("salon_profiles")
          .update(isAvatar ? { avatar_path: newPath } : { cover_path: newPath })
          .eq("id", profile.id);
        if (updateErr) {
          // Row update failed — remove the orphan file we just uploaded so
          // it doesn't pile up in storage.
          try {
            await supabase.storage.from("salon-assets").remove([newPath]);
          } catch {
            /* best-effort */
          }
          throw updateErr;
        }

        await refreshProfile();

        // Old path cleanup — best-effort, we don't block on this.
        if (oldPath) {
          supabase.storage
            .from("salon-assets")
            .remove([oldPath])
            .catch(() => {
              /* best-effort */
            });
        }
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        setUploadError(`Could not update ${isAvatar ? "avatar" : "cover photo"}: ${detail}`);
        toast.error(`${isAvatar ? "Avatar" : "Cover"} upload failed`);
      } finally {
        if (isAvatar) setAvatarBusy(false);
        else setCoverBusy(false);
      }
    },
    [salonId, profile, refreshProfile]
  );

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (avatarRef.current) avatarRef.current.value = "";
    if (!file) return;
    await uploadAsset("avatar", file);
  };

  const handleCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (coverRef.current) coverRef.current.value = "";
    if (!file) return;
    await uploadAsset("cover", file);
  };

  if (isDemo) {
    return (
      <>
        <TopBar title="Profile" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="text-6xl text-text-tertiary">👤</div>
          <p className="text-sm text-text-secondary max-w-[260px]">
            Profile editing is not available in demo mode.
          </p>
        </div>
      </>
    );
  }

  // Block render until the profile row is hydrated. Otherwise the name
  // button renders with a fallback, tests can click it before
  // openNameModal's `!profile` guard ever stops being true, and every
  // downstream interaction (rename modal, avatar upload) silently no-ops.
  if (!profile) {
    return (
      <>
        <TopBar title="Profile" />
        <div className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar title="Profile" />

      <input
        ref={avatarRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarFile}
        data-testid="avatar-input"
      />
      <input
        ref={coverRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCoverFile}
        data-testid="cover-input"
      />

      <div
        className={`flex-1 overflow-y-auto scrollbar-hide ${isFirstRun ? "pb-24" : ""}`}
        data-testid="profile-scroll"
      >
        {isFirstRun && (
          <div
            data-testid="welcome-banner"
            data-quick-start={quickStart ?? "loading"}
            className="m-4 p-4 rounded-[var(--radius-card)] border border-accent/25 bg-gradient-to-br from-accent-light to-[#f6e6e3] flex gap-3"
          >
            {quickStart === "done" ? (
              <PartyPopper size={22} className="text-accent shrink-0 mt-0.5" />
            ) : (
              <Sparkles size={22} className="text-accent shrink-0 mt-0.5" />
            )}
            <div>
              {quickStart === "add-bride" ? (
                <>
                  <p className="text-[14px] font-bold text-text-primary">
                    Great, your first dress is in
                  </p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-1">
                    Now add a bride to try it on — you can add her photo next.
                  </p>
                </>
              ) : quickStart === "done" ? (
                <>
                  <p className="text-[14px] font-bold text-text-primary">You&apos;re ready</p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-1">
                    Tap Continue to start generating try-ons.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[14px] font-bold text-text-primary">
                    Welcome to Bridal Studio
                  </p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-1">
                    Let&apos;s get you set up — add a salon name, upload a cover, and add your first
                    dress so you can start try-ons.
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Cover */}
        <button
          onClick={() => coverRef.current?.click()}
          disabled={coverBusy}
          aria-label="Change cover photo"
          data-testid="cover-button"
          className="relative w-full h-[120px] block cursor-pointer border-none p-0 bg-accent-light/40 disabled:opacity-60"
        >
          {coverUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={coverUrl} alt="Cover" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-accent-light to-accent/40 flex items-center justify-center gap-1.5 text-white text-[13px] font-medium">
              <Camera size={14} /> Tap to add cover photo
            </div>
          )}
          {coverUrl && (
            <span className="absolute top-2 right-2 bg-black/55 text-white text-[11px] font-medium px-2.5 py-1 rounded-lg">
              Edit cover
            </span>
          )}
          {coverBusy && (
            <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
              <span className="w-6 h-6 border-[2.5px] border-white border-r-white/30 rounded-full animate-spin" />
            </span>
          )}
        </button>

        {/* Avatar + name header */}
        <div className="px-4 -mt-12 flex items-end gap-3">
          <button
            onClick={() => avatarRef.current?.click()}
            disabled={avatarBusy}
            aria-label="Change avatar"
            data-testid="avatar-button"
            className="w-24 h-24 rounded-full relative bg-accent-light border-[4px] border-surface shadow-[var(--shadow-card)] flex items-center justify-center overflow-hidden text-accent text-2xl font-bold cursor-pointer p-0 disabled:opacity-60"
          >
            {avatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <span>{initials(profile?.salon_name || "?")}</span>
            )}
            <span className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full bg-surface border border-border flex items-center justify-center">
              {avatarBusy ? (
                <span className="w-3 h-3 border-[2px] border-accent border-r-accent/30 rounded-full animate-spin" />
              ) : (
                <Pencil size={10} className="text-text-primary" />
              )}
            </span>
          </button>
        </div>

        <div className="px-4 mt-3 mb-4">
          <button
            onClick={openNameModal}
            aria-label="Edit salon name"
            data-testid="name-button"
            className="inline-flex items-center gap-2 text-xl font-bold text-text-primary bg-transparent border-none p-0 cursor-pointer"
          >
            {profile?.salon_name || "Studio"}
            <Pencil size={14} className="text-text-tertiary" />
          </button>
          <div className="text-[13px] text-text-secondary mt-1">
            {limit > 0 ? `${limit} try-ons · ${used} used` : "—"}
          </div>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mx-4 mb-3 bg-surface border border-danger/40 rounded-xl p-3.5 text-[13px] text-danger"
          >
            {uploadError}
          </div>
        )}

        <div className="px-4">
          {isFirstRun && quickStart === "add-dress" && (
            <>
              <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-2">
                Quick start
              </p>
              <button
                onClick={() => router.push("/catalog/")}
                data-testid="first-run-add-dress"
                aria-label="Add your first dress"
                className="w-full bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-3.5 mb-1 flex items-center gap-3.5 cursor-pointer border-none text-left active:scale-[0.99] transition-transform"
              >
                <div className="w-[52px] h-[52px] rounded-xl bg-gradient-to-br from-accent-light to-[#dcc5c3] text-accent flex items-center justify-center text-2xl shrink-0">
                  👗
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-bold text-text-primary">Add your first dress</p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-0.5">
                    Upload a dress photo so you can generate try-ons for brides.
                  </p>
                </div>
                <span className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center shrink-0">
                  <ArrowRight size={16} />
                </span>
              </button>
            </>
          )}

          {isFirstRun && quickStart === "add-bride" && (
            <>
              <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-2">
                Quick start
              </p>
              <button
                onClick={() => router.push("/brides/new/")}
                data-testid="first-run-add-bride"
                aria-label="Add your first bride"
                className="w-full bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-3.5 mb-1 flex items-center gap-3.5 cursor-pointer border-none text-left active:scale-[0.99] transition-transform"
              >
                <div className="w-[52px] h-[52px] rounded-xl bg-gradient-to-br from-accent-light to-[#dcc5c3] text-accent flex items-center justify-center shrink-0">
                  <Heart size={22} className="text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-bold text-text-primary">Add your first bride</p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-0.5">
                    Add a bride so you can try dresses on her photo.
                  </p>
                </div>
                <span className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center shrink-0">
                  <ArrowRight size={16} />
                </span>
              </button>
            </>
          )}

          {/* Usage */}
          <p
            className={`text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 ${
              isFirstRun && (quickStart === "add-dress" || quickStart === "add-bride")
                ? "mt-5"
                : "mt-2"
            }`}
          >
            Usage
          </p>
          <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-4 mb-1">
            <p className="text-base font-bold text-text-primary mb-2.5">
              Used: {used} of {limit}
            </p>
            <div className="h-1.5 bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-accent rounded-full transition-[width] duration-400"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[13px] text-text-secondary mt-2">Try-ons left: {remaining}</p>
          </div>

          {/* Support */}
          <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-5">
            Support
          </p>
          <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] overflow-hidden mb-1">
            <div className="flex items-center px-4 py-3.5 gap-3">
              <span className="flex-1 text-[15px] text-text-primary">Email Support</span>
              <a
                href="mailto:support@ibride.online"
                className="text-[13px] text-accent font-semibold no-underline"
              >
                support@ibride.online
              </a>
            </div>
          </div>

          {/* Account */}
          <p className="text-xs font-bold text-text-tertiary uppercase tracking-wide mb-1.5 mt-5">
            Account
          </p>
          {isAdmin && (
            <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] overflow-hidden mb-3">
              <button
                onClick={() => router.push("/admin/")}
                data-testid="settings-admin-link"
                className="w-full flex items-center px-4 py-3.5 cursor-pointer bg-transparent border-none"
              >
                <span className="flex-1 text-[15px] text-text-primary text-left">Admin panel</span>
                <span className="text-base text-text-tertiary">›</span>
              </button>
            </div>
          )}

          <div className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] overflow-hidden mb-1">
            <button
              onClick={() => setLogoutModal(true)}
              className="w-full flex items-center px-4 py-3.5 cursor-pointer bg-transparent border-none"
            >
              <span className="flex-1 text-[15px] text-danger text-left">Log Out</span>
            </button>
          </div>

          <p className="text-xs text-text-tertiary text-center mt-6 pb-2">Version 1.0.0 MVP</p>
        </div>
      </div>

      {isFirstRun && (
        <StickyAddCTA
          onClick={handleContinueToHome}
          label="Continue to Home"
          icon={<ArrowRight size={18} />}
          testId="continue-to-home"
          disabled={finishingOnboarding}
        />
      )}

      <Modal
        open={nameOpen}
        onClose={() => setNameOpen(false)}
        title="Salon name"
        actions={
          <>
            <Button variant="ghost" onClick={() => setNameOpen(false)} disabled={savingName}>
              Cancel
            </Button>
            <Button onClick={handleSaveName} loading={savingName} disabled={savingName}>
              Save
            </Button>
          </>
        }
      >
        <label htmlFor="salon-name-input" className="block text-[13px] text-text-secondary mb-1.5">
          Name
        </label>
        <input
          id="salon-name-input"
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          maxLength={NAME_MAX}
          data-testid="salon-name-input"
          className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3 py-2.5 text-[15px] outline-none focus:border-accent"
        />
        <div className="flex justify-between mt-1 text-[11px] text-text-tertiary">
          <span className={nameError ? "text-danger" : ""}>{nameError || "\u00a0"}</span>
          <span>
            {editName.length} / {NAME_MAX}
          </span>
        </div>
      </Modal>

      <Modal
        open={logoutModal}
        onClose={() => setLogoutModal(false)}
        title="Log Out"
        actions={
          <>
            <Button variant="ghost" onClick={() => setLogoutModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleLogout}>
              Log Out
            </Button>
          </>
        }
      >
        Are you sure you want to log out?
      </Modal>
    </>
  );
}
