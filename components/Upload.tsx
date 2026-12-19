import { useState } from "react";
import { Item, parse, validate } from "../lib/import";
import { Row, add, bucket, path, db, check, report } from "../lib/db";
export default function Upload({
  groups = [],
  album,
  refresh,
}: {
  groups?: Row[];
  album?: Row;
  refresh?: () => Promise<void>;
}) {
  const [group, set] = useState(album?.group_id || groups[0]?.id),
    [items, list] = useState<Item[]>([]),
    [busy, lock] = useState(false),
    [results, log] = useState<string[]>([]);
  async function select(files: FileList | null) {
    if (!files || busy) return;
    lock(true);
    list([]);
    log([]);
    try {
      const found = await parse(Array.from(files));
      list(found);
      if (!found.length) report("No supported media found");
    } finally {
      lock(false);
    }
  }
  async function start() {
    lock(true);
    const albums = new Map<string, string>(),
      out: string[] = [];
    let failed = 0;
    try {
      const job = album
        ? null
        : await add("import_jobs", { group_id: group, total: items.length });
      for (const item of items) {
        try {
          const blob = await validate(item);
          let id = album?.id || albums.get(item.album);
          if (!id) {
            id = (await add("albums", { group_id: group, name: item.album }))
              .id;
            albums.set(item.album, id);
          }
          const m = await add("media", {
            group_id: group,
            album_id: id,
            mime: item.mime,
            filename: item.path.split("/").pop(),
          });
          try {
            check(
              await bucket.upload(path(m), blob, {
                contentType: item.mime,
                cacheControl: "0",
              }),
            );
          } catch (e) {
            await db.from("media").delete().eq("id", m.id);
            throw e;
          }
          out.push("✓ " + item.path);
        } catch (e) {
          failed++;
          out.push("Failed · " + item.path + " · " + (e as Error).message);
        }
        log([...out]);
      }
      if (job)
        check(
          await db
            .from("import_jobs")
            .update({ completed: out.length - failed, failed })
            .eq("id", job.id),
        );
      await refresh?.();
      report(out.length - failed + " uploaded · " + failed + " failed");
    } finally {
      lock(false);
    }
  }
  if (!group)
    return <a href="/groups/new">Create a destination group first →</a>;
  return (
    <article
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void select(e.dataTransfer.files);
      }}
    >
      {!album && (
        <>
          <h2>Import from SWSH</h2>
          <p>
            Choose your exported ZIP or folder. Each folder path becomes a new
            album.
          </p>
          <label>
            Destination group
            <select
              disabled={busy}
              value={group}
              onChange={(e) => set(e.target.value)}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <fieldset disabled={busy}>
        <label className="btn">
          {album ? "＋ Add photos or videos" : "Choose ZIP or files"}
          <input
            className="sr-only"
            type="file"
            multiple
            accept=".zip,.jpeg,.jpg,.png,.webp,.mov,.mp4,.webm"
            onChange={(e) => {
              void select(e.target.files);
              e.target.value = "";
            }}
          />
        </label>{" "}
        {!album && (
          <label className="btn lite">
            Choose folder
            <input
              className="sr-only"
              type="file"
              {...{ webkitdirectory: "" }}
              multiple
              onChange={(e) => void select(e.target.files)}
            />
          </label>
        )}
      </fieldset>
      <p>
        Or drop files here · JPG, PNG, WebP, MP4, MOV, WebM · 50 MiB each. Other
        formats skipped.
      </p>
      {busy && !items.length && "Reading files…"}
      {!!items.length && (
        <>
          <div className="max-h-40 overflow-auto">
            {items.map((x, i) => (
              <div key={i}>
                {results[i] || x.path + (!album ? " → " + x.album : "")}
              </div>
            ))}
          </div>
          <progress value={results.length} max={items.length} />{" "}
          {results.length}/{items.length}{" "}
          <button disabled={busy || !!results.length} onClick={start}>
            {busy
              ? "Uploading…"
              : results.length
                ? "Finished"
                : "Upload " + items.length}
          </button>
          {!album && !!results.length && (
            <a href={"/groups/" + group}> Open group →</a>
          )}
        </>
      )}
    </article>
  );
}
