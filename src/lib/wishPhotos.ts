"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase/client";

const BUCKET = "wish-photos";
export const MAX_PHOTOS = 6;
const MAX_SIDE = 1400;
const LINK_SECONDS = 24 * 3600;

/** Shrinks a photo to a JPEG that loads quickly on a phone. Null when the browser can't read the file. */
export async function shrinkPhoto(file: File): Promise<Blob | null> {
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no transparency: without this, see-through pictures turn black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    return await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

/** Uploads all or nothing, and returns where they are stored. */
export async function uploadPhotos(householdId: string, wishId: string, blobs: Blob[]): Promise<{ paths: string[]; error: string | null }> {
  const paths: string[] = [];
  for (const blob of blobs) {
    const path = `${householdId}/${wishId}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase().storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) {
      await deletePhotos(paths);
      return { paths: [], error: error.message };
    }
    paths.push(path);
  }
  return { paths, error: null };
}

/** Returns what went wrong, or null. */
export async function deletePhotos(paths: string[]): Promise<string | null> {
  if (!paths.length) return null;
  const { error } = await supabase().storage.from(BUCKET).remove(paths);
  return error?.message ?? null;
}

// Links are kept and reused: a new link for the same photo would make the browser download it again on every live sync.
const links = new Map<string, { url: string; until: number }>();

/** Temporary links for stored photos, by path. Missing until they arrive. */
export function usePhotoUrls(paths: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join("\n");
  useEffect(() => {
    const wanted = key ? key.split("\n") : [];
    let live = true;
    const show = () => live && setUrls(Object.fromEntries(wanted.flatMap((p) => (links.has(p) ? [[p, links.get(p)!.url]] : []))));
    const stale = wanted.filter((p) => (links.get(p)?.until ?? 0) < Date.now());
    (async () => {
      if (stale.length) {
        const { data } = await supabase().storage.from(BUCKET).createSignedUrls(stale, LINK_SECONDS);
        for (const d of (data ?? []) as { path: string | null; signedUrl: string }[]) {
          if (d.path && d.signedUrl) links.set(d.path, { url: d.signedUrl, until: Date.now() + (LINK_SECONDS - 3600) * 1000 });
        }
      }
      show();
    })();
    return () => {
      live = false;
    };
  }, [key]);
  return urls;
}
