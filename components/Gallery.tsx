import Router from "next/router";
import { useState, useEffect, useRef } from "react";
import {
  Row,
  rows,
  db,
  bucket,
  path,
  check,
  erase,
  add,
  report,
} from "../lib/db";
import Upload from "./Upload";
export function Preview({ file, full = false }: { file: Row; full?: boolean }) {
  const [src, set] = useState(""),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true,
      url = "";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      bucket.download(path(file)).then(({ data, error }) => {
        if (!active) return;
        if (error) {
          set("failed");
          return;
        }
        url = URL.createObjectURL(data);
        set(url);
      });
    });
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <div ref={ref} className={full ? "large" : "thumb"}>
      {src === "failed" ? (
        "Unavailable"
      ) : !src ? (
        "Loading…"
      ) : file.mime.startsWith("video") ? (
        <video playsInline muted={!full} controls={full} src={src + "#t=0.1"} />
      ) : (
        <img src={src} alt={file.filename} />
      )}
    </div>
  );
}
export default function Gallery({
  initial,
  album,
  admin,
  uid,
  person,
}: {
  initial: Row[];
  album: Row;
  admin: boolean;
  uid: string;
  person: (id: string) => string;
}) {
  const [files, set] = useState(initial),
    [i, show] = useState(-1),
    touch = useRef(0),
    m = files[i];
  async function refresh() {
    set(await rows("media", { album_id: album.id }));
  }
  function move(n: number) {
    show((i + n + files.length) % files.length);
  }
  async function download(all: Row[]) {
    const zip = all.length > 1 ? new (await import("jszip")).default() : null;
    let size = 0,
      blob: Blob | undefined;
    for (const [index, f] of all.entries()) {
      blob = check(await bucket.download(path(f)));
      if ((size += blob.size) > 250 * 1024 ** 2)
        throw Error("Album exceeds 250 MiB. Download individually.");
      zip?.file(index + "-" + f.filename.replace(/[\\/]/g, "_"), blob);
    }
    const link = document.createElement("a");
    link.download = zip ? "album.zip" : all[0].filename;
    link.href = URL.createObjectURL(
      zip ? await zip.generateAsync({ type: "blob" }) : blob!,
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return (
    <>
      <Upload album={album} refresh={refresh} />
      {files.length ? (
        <button className="lite" onClick={() => download(files)}>
          Download album
        </button>
      ) : (
        <p>Be the first to add a photo.</p>
      )}
      {admin && (
        <button
          className="lite"
          onClick={async () => {
            if (!confirm("Permanently delete the album and all its uploads?"))
              return;
            for (const file of files) await erase(file);
            check(await db.from("albums").delete().eq("id", album.id));
            await Router.push("/groups/" + album.group_id);
          }}
        >
          Delete album
        </button>
      )}
      <div className="grid grid-cols-3 md:grid-cols-4 gap-1 mt-5">
        {files.map((file, j) => (
          <button
            key={file.id}
            className="tile"
            aria-label={file.filename}
            onClick={() => show(j)}
          >
            <Preview file={file} />
          </button>
        ))}
      </div>
      {m && (
        <div
          role="dialog"
          aria-modal="true"
          className="viewer"
          onKeyDown={(e) => {
            if (e.target instanceof HTMLInputElement) return;
            if (e.key === "Escape") show(-1);
            if (e.key === "ArrowLeft") move(-1);
            if (e.key === "ArrowRight") move(1);
          }}
        >
          <div className="row justify-between">
            <button autoFocus onClick={() => show(-1)}>
              Close
            </button>
            {i + 1} / {files.length}
            <div>
              <button onClick={() => move(-1)}>←</button>
              <button onClick={() => move(1)}>→</button>
            </div>
          </div>
          <div
            onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const d = touch.current - e.changedTouches[0].clientX;
              if (Math.abs(d) > 60) move(Math.sign(d));
            }}
          >
            <Preview key={m.id} file={m} full />
          </div>
          <div className="row">
            {person(m.user_id)} · {new Date(m.created_at).toLocaleString()}
            <button onClick={() => download([m])}>Download</button>
            {(admin || uid === m.user_id) && (
              <button
                onClick={async () => {
                  if (confirm("Delete upload?")) {
                    await erase(m);
                    show(-1);
                    await refresh();
                  }
                }}
              >
                Delete
              </button>
            )}
          </div>
          <Thread key={m.id} {...{ m, uid, person }} />
        </div>
      )}
    </>
  );
}
function Thread({
  m,
  uid,
  person,
}: {
  m: Row;
  uid: string;
  person: (id: string) => string;
}) {
  const [comments, set] = useState<Row[]>([]),
    [likes, like] = useState<Row[]>([]),
    [version, reload] = useState(0);
  useEffect(() => {
    rows("comments", { media_id: m.id }).then(set).catch(report);
    rows("reactions", { media_id: m.id }).then(like).catch(report);
  }, [m.id, version]);
  const mine = likes.find((x) => x.user_id === uid),
    base = { group_id: m.group_id, media_id: m.id };
  return (
    <>
      <button
        onClick={async () => {
          if (mine)
            check(await db.from("reactions").delete().eq("id", mine.id));
          else await add("reactions", base);
          reload(version + 1);
        }}
      >
        {mine ? "♥" : "♡"} {likes.length}
      </button>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          await add("comments", {
            ...base,
            body: String(new FormData(form).get("body")).trim(),
          });
          form.reset();
          reload(version + 1);
        }}
      >
        <input
          name="body"
          placeholder="Add a comment"
          required
          maxLength={1000}
        />
        <button>Post</button>
      </form>
      {comments.map((c) => (
        <div key={c.id}>
          <b>{person(c.user_id)}</b> {c.body}{" "}
          {c.user_id === uid && (
            <button
              onClick={async () => {
                if (confirm("Delete comment?")) {
                  check(await db.from("comments").delete().eq("id", c.id));
                  reload(version + 1);
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      ))}
    </>
  );
}
