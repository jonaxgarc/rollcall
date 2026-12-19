import { Images, FolderOpen, UploadCloud } from "lucide-react";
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
  const [drag, highlight] = useState(false),
    [error, fail] = useState("");
  const [group, set] = useState(album?.group_id || groups[0]?.id),
    [items, list] = useState<Item[]>([]),
    [busy, lock] = useState(false),
    [results, log] = useState<string[]>([]);
  async function select(files: FileList | null) {
    if (!files?.length || busy) return;
    fail("");
    lock(true);
    list([]);
    log([]);
    try {
      const found = await parse(Array.from(files));
      list(found);
      if (!found.length)
        fail(
          "No supported photos or videos found. Try a different file or folder.",
        );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function start() {
    fail("");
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
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const albumCount = album ? 0 : new Set(items.map((x) => x.album)).size;
  const failed = results.filter((x) => x.startsWith("Failed")).length,
    done = results.length > 0 && !busy;
  if (!group)
    return (
      <article className="empty">
        <h2>Import from SWSH</h2>
        <p>
          Create a group for your photos, then return to Import to bring over
          your albums.
        </p>
        <a className="btn" href="/groups/new">
          Create a group
        </a>
      </article>
    );
  return (
    <article
      className={(album ? "uploader" : "importer") + (drag ? " dragging" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        highlight(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          highlight(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        highlight(false);
        void select(e.dataTransfer.files);
      }}
    >
      {!album && (
        <>
          <h2>Import from SWSH</h2>
          <p>
            Already downloaded your photos from SWSH? Pick the group that should
            see them. Then choose your ZIP file or the folder you unpacked.
            You’ll review everything before uploading.
          </p>
          <label>
            1. Choose a group
            <select
              disabled={busy || done}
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
      {!album && (
        <>
          <h3>2. Find your photos</h3>
          <p>
            Each folder becomes a new album. Keep ZIP files under 512 MiB or
            choose the unpacked folder.
          </p>
        </>
      )}
      <fieldset className="row" disabled={busy}>
        <label className="btn">
          {album ? (
            <>
              <Images />
              Add photos or videos
            </>
          ) : (
            <>
              <UploadCloud />
              Choose ZIP or files
            </>
          )}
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
            <FolderOpen />
            Choose folder
            <input
              className="sr-only"
              type="file"
              {...{ webkitdirectory: "" }}
              multiple
              onChange={(e) => {
                void select(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </fieldset>
      <p>
        <span className="desktop">Or drop files here · </span> JPG, PNG, WebP,
        MP4, MOV, WebM · 50 MiB each. Other formats skipped.
      </p>
      {error && <p role="alert">{error}</p>}
      {busy && !items.length && "Reading files…"}
      {!!items.length && (
        <>
          <h3 aria-live="polite">
            {done
              ? results.length - failed + " uploaded · " + failed + " failed"
              : busy
                ? results.length === items.length
                  ? "Finishing up…"
                  : "Uploading " + (results.length + 1) + " of " + items.length
                : album
                  ? "Review selection"
                  : "3. Review " +
                    albumCount +
                    (albumCount === 1 ? " new album" : " new albums")}
          </h3>
          <div className="queue max-h-40 overflow-auto">
            {items.map((x, i) => (
              <div
                className={results[i]?.startsWith("Failed") ? "failure" : ""}
                key={i}
              >
                {results[i] || x.path + (!album ? " → " + x.album : "")}
              </div>
            ))}
          </div>
          {busy ? (
            <>
              <progress
                aria-label="Files uploaded"
                value={results.length}
                max={items.length}
              />
              <p>Keep this tab open while your files upload.</p>
            </>
          ) : (
            <div className="row">
              {!done && (
                <button onClick={start}>
                  <UploadCloud />
                  Upload {items.length} {items.length === 1 ? "file" : "files"}
                </button>
              )}
              <button
                className="lite"
                onClick={() => {
                  list([]);
                  log([]);
                  fail("");
                }}
              >
                {done ? "Done" : "Clear selection"}
              </button>
            </div>
          )}
          {!album && done && <a href={"/groups/" + group}> Open group →</a>}
        </>
      )}
    </article>
  );
}
