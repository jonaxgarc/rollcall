import type { JSZipObject } from "jszip";
export const types: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};
export type Item = {
  path: string;
  album: string;
  mime: string;
  read: () => Promise<Blob>;
};
export function entry(path: string, read: Item["read"]) {
  const parts = path.replaceAll("\\", "/").split("/"),
    name = parts.pop()!;
  const mime = types[name.split(".").pop()!.toLowerCase()];
  if (
    typeof mime !== "string" ||
    !name.includes(".") ||
    [...parts, name].some((x) => !x || x.startsWith(".") || x === "__MACOSX")
  )
    return;
  return { path, album: parts.join(" / ") || "Imported photos", mime, read };
}
interface Stream {
  pause(): void;
  on(event: string, fn: (chunk: Uint8Array) => void): Stream;
  resume(): void;
}
function unpack(z: JSZipObject) {
  return new Promise<Blob>((resolve, reject) => {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    const getStream = (): Stream =>
      (
        z as JSZipObject & { internalStream: (type: string) => Stream }
      ).internalStream("uint8array");
    const stream = getStream();
    stream
      .on("data", (chunk) => {
        if ((size += chunk.length) > 52428800) {
          stream.pause();
          reject(Error("Over 50 MiB"));
        } else chunks.push(new Uint8Array(chunk));
      })
      .on("error", reject)
      .on("end", () => resolve(new Blob(chunks)))
      .resume();
  });
}
export async function parse(files: File[]) {
  const items: Item[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      if (f.size > 512 * 1024 ** 2)
        throw Error(
          "ZIP exceeds 512 MiB. Extract locally and select the folder.",
        );
      const zip = await (await import("jszip")).default.loadAsync(f);
      for (const z of Object.values(zip.files)) {
        if (z.dir) continue;
        const i = entry(z.unsafeOriginalName || z.name, () => unpack(z));
        if (i) items.push(i);
      }
    } else {
      const i = entry(f.webkitRelativePath || f.name, async () => f);
      if (i) items.push(i);
    }
  }
  return items;
}
export async function validate(item: Item) {
  const b = await item.read();
  if (!b.size || b.size > 52428800) throw Error("Empty or over 50 MiB");
  const h = String.fromCharCode(
    ...new Uint8Array(await b.slice(0, 12).arrayBuffer()),
  );
  if (
    !(item.mime === "image/jpeg"
      ? h.startsWith("\xff\xd8\xff")
      : item.mime === "image/png"
        ? h.startsWith("\x89PNG")
        : item.mime === "image/webp"
          ? h.slice(8) === "WEBP"
          : item.mime === "video/webm"
            ? h.startsWith("\x1aE\xdf\xa3")
            : h.slice(4, 8) === "ftyp")
  )
    throw Error("Unexpected file format");
  return b.slice(0, b.size, item.mime);
}
