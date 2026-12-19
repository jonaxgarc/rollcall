import { db, check } from "./db";

export const avatarLimit = 5_000_000;
export const avatarTypes = ["image/jpeg", "image/png", "image/webp"];
const storage = db.storage.from("avatars");

export async function validateAvatar(file: Blob) {
  if (file.size > avatarLimit)
    throw Error("Choose a picture no larger than 5 MB.");
  const header = String.fromCharCode(
    ...new Uint8Array(await file.slice(0, 12).arrayBuffer()),
  );
  const type = header.startsWith("\xff\xd8\xff")
    ? "image/jpeg"
    : header.startsWith("\x89PNG\r\n\x1a\n")
      ? "image/png"
      : header.startsWith("RIFF") && header.slice(8) === "WEBP"
        ? "image/webp"
        : "";
  if (!type || type !== file.type)
    throw Error("Choose a valid JPG, PNG or WebP image.");
}

export function cropBox(
  width: number,
  height: number,
  zoom: number,
  x: number,
  y: number,
) {
  const size = Math.min(width, height) / zoom;
  return { size, left: (width - size) * x, top: (height - size) * y };
}

export async function signAvatar(path: string, client = storage) {
  return check(await client.createSignedUrl(path, 300)).signedUrl;
}

// Use the same authenticated Storage endpoint with XHR for byte-level progress.
async function upload(
  path: string,
  picture: Blob,
  progress: (percent: number) => void,
) {
  const {
    data: { session },
    error,
  } = await db.auth.getSession();
  if (error) throw error;
  if (!session) throw Error("Please sign in again.");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  await new Promise<void>((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open("POST", base + "/storage/v1/object/avatars/" + path);
    req.timeout = 90000;
    req.setRequestHeader("Authorization", "Bearer " + session.access_token);
    req.setRequestHeader(
      "apikey",
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    );
    req.setRequestHeader("Content-Type", "image/jpeg");
    req.setRequestHeader("x-upsert", "false");
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((100 * e.loaded) / e.total));
    };
    req.onerror = req.ontimeout = () =>
      reject(Error("Upload interrupted. Check your connection and try again."));
    req.onload = () =>
      req.status >= 200 && req.status < 300
        ? resolve()
        : reject(
            Error(
              "Upload failed (" +
                req.status +
                "). Check your sign-in and avatar storage setup.",
            ),
          );
    req.send(picture);
  });
}

const backend = {
  upload,
  async link(uid: string, previous: string | null, next: string | null) {
    const query = db
      .from("profiles")
      .update({ avatar_path: next })
      .eq("user_id", uid);
    const result = await (
      previous
        ? query.eq("avatar_path", previous)
        : query.is("avatar_path", null)
    ).select("avatar_path");
    // A network failure may have occurred after commit. Never delete a possibly live file.
    if (result.status === 0)
      throw Error(
        "Could not confirm the save. Refresh your profile before trying again.",
      );
    return {
      updated: result.data?.length === 1,
      message: result.error?.message,
    };
  },
  async remove(path: string) {
    const removed = check(await storage.remove([path]));
    if (!removed.length) throw Error("File was not deleted.");
  },
};

export async function saveAvatar(
  uid: string,
  previous: string | null,
  picture: Blob | null,
  progress: (percent: number) => void,
  api = backend,
) {
  const next = picture ? uid + "/" + crypto.randomUUID() + ".jpg" : null;
  if (picture && next) {
    await validateAvatar(picture);
    if (picture.type !== "image/jpeg")
      throw Error("Crop the picture before uploading.");
    await api.upload(next, picture, progress);
  }
  const result = await api.link(uid, previous, next);
  if (!result.updated) {
    if (next) await api.remove(next);
    throw Error(
      result.message || "Your profile changed. Refresh and try again.",
    );
  }
  let warning = "";
  if (previous) {
    try {
      await api.remove(previous);
    } catch {
      warning =
        "Profile updated, but the old private file could not be deleted.";
    }
  }
  return { path: next, warning };
}
