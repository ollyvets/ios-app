# catalog-silent-upload-error

## Environment

Preview channel for PR #10 — `https://ibride-salon--pr-10-kil56wqz.web.app/catalog/`
(Firebase preview built at commit `aeadf69`, before Slice 3 was merged to main.)

## Steps to reproduce

1. Log in as `staging@bridal.test` on the preview URL above.
2. Open `/catalog`.
3. Tap `+ Add`, pick a ~250 KB image.
4. Wait for the upload progress bar to finish.
5. A new dress row appears in the list — but the image area stays as a shimmer placeholder that never resolves.
6. Re-try with a second image — that one uploaded successfully and displayed.

Repro is **intermittent**. The first upload failed; a second upload immediately after, same-sized image, worked. Only observed once so far.

## Expected behavior

Either (a) the upload succeeds and the dress card shows the image, or (b) the upload fails and the user sees a clear error — **never** "entity created with no image."

## Actual behavior

A `dresses` row exists in the DB with `image_path = '{salon_id}/<uuid>.<ext>'`, but no corresponding object exists in the `dresses` storage bucket at that path. The catalog UI renders the row's shell (date, delete button) but the image tile is stuck on the shimmer animation because `createSignedUrl(path, 3600)` returns `null` (or a URL that 404s).

## Console / network errors

User caught one DevTools call on reload that confirms the shape of the bug:

```
GET https://valmgxxhjamrawjldqyr.supabase.co/storage/v1/object/sign/dresses/f949db5a-66dd-4e32-beae-c6518187c51b/22061c3a-daa1-43a1-a13a-49fa6dad0894.jpg
→ 200 OK
```

The **sign** endpoint succeeds (Supabase always mints a signed URL regardless of whether the object exists). The subsequent GET of that signed URL almost certainly returns 404 — which is where the shimmer gets stuck. The original upload-time error was never captured because DevTools wasn't open then; the symptom is diagnosed post-hoc from the orphan row's path `{salon_id=f949db5a…}/{dress_uuid=22061c3a…}.jpg` having no matching object in the `dresses` bucket.

## Hypothesized root cause

**Silent-failure pattern** in `src/app/(app)/catalog/page.tsx:62–75`:

```ts
await supabase.storage.from("dresses").upload(path, compressed, {...});
await supabase.from("dresses").insert({ salon_id: salonId, image_path: path });
```

Neither return is destructured for `{ error }`. If the storage upload fails for any reason (transient network blip, race against auth, bucket RLS hiccup, quota), the code proceeds and inserts the DB row. Result: orphan row forever.

Compounded by `catalog/page.tsx:97–110` — the signed-URL effect silently drops any dress where `data` is null, so the UI has no way to know an image is missing and stays on shimmer.

Slice 3's `bride_photos` upload code already guards against this (`src/app/(app)/brides/[id]/bride-details.tsx:179–199`) — it checks both errors and surfaces an error banner. Catalog predates that discipline.

## Scope of the fix

- [ ] Regression test: intercept the storage upload with a 403 via `page.route(...)` and assert no new dress row appears + an error message is shown. Must fail on current `main`.
- [ ] Fix: check errors from both `storage.upload` and the DB insert. On upload failure, surface an error and skip the insert. On insert failure, best-effort `storage.remove` the file we just uploaded.
- [ ] UI fallback: when `createSignedUrl` returns null for a dress, show a broken-image placeholder with a visible delete affordance so the user can clean up any orphans that already exist.
- [ ] No surrounding refactors. Catalog page already has known `react-hooks/set-state-in-effect` warnings — leave those alone; they're tracked separately.

## Notes

- Same silent-failure anti-pattern almost certainly exists for `src/app/(app)/tryon/page.tsx` bride-photo uploads — will track as a separate bug if it surfaces.
- Does **not** touch Brides feature slices; bride photo upload already guards both errors.
