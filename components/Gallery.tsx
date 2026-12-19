import {
  Heart,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Play,
  Trash2,
  Images,
} from "lucide-react";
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
        <span className="pulse" role="status" aria-label="Loading media" />
      ) : file.mime.startsWith("video") ? (
        <>
          {!full && <Play className="play" fill="white" />}
          <video
            playsInline
            muted={!full}
            controls={full}
            src={src + "#t=0.1"}
          />
        </>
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
  person: (id: string) => React.ReactNode;
}) {
  const [files, set] = useState(initial),
    [i, show] = useState(-1),
    touch = useRef([0, 0]),
    dialog = useRef<HTMLDialogElement>(null),
    m = files[i];
  useEffect(() => {
    if (m && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [m]);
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
      <div className="bar">
        <h3>
          {files.length} {files.length === 1 ? "item" : "items"}
        </h3>
        {files.length ? (
          <button className="lite" onClick={() => download(files)}>
            <Download />
            Download album
          </button>
        ) : (
          <article className="empty w-full">
            <Images />
            <h3>Give this album its first photo</h3>
            <p>Add a few favorites above or invite friends to contribute.</p>
          </article>
        )}
      </div>
      <div className="masonry">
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
      {admin && (
        <button
          className="danger"
          onClick={async () => {
            if (!confirm("Permanently delete the album and all its uploads?"))
              return;
            for (const file of files) await erase(file);
            check(await db.from("albums").delete().eq("id", album.id));
            await Router.push("/groups/" + album.group_id);
          }}
        >
          <Trash2 />
          Delete album
        </button>
      )}
      {m && (
        <dialog
          ref={dialog}
          onClose={() => show(-1)}
          aria-label="Media viewer"
          aria-modal="true"
          className="viewer"
          onKeyDown={(e) => {
            if (
              e.target instanceof HTMLInputElement ||
              e.target instanceof HTMLVideoElement
            )
              return;

            if (e.key === "ArrowLeft") move(-1);
            if (e.key === "ArrowRight") move(1);
          }}
        >
          <div className="row justify-between">
            <button
              aria-label="Close viewer"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
            {i + 1} / {files.length}
            <div>
              <button aria-label="Previous" onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              <button aria-label="Next" onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </div>
          </div>
          <div
            onTouchStart={(e) =>
              (touch.current = [e.touches[0].clientX, e.touches[0].clientY])
            }
            onTouchEnd={(e) => {
              const d = touch.current[0] - e.changedTouches[0].clientX;
              if (
                Math.abs(d) >
                Math.max(
                  60,
                  Math.abs(touch.current[1] - e.changedTouches[0].clientY),
                )
              )
                move(Math.sign(d));
            }}
          >
            <Preview key={m.id} file={m} full />
          </div>
          <div className="row">
            <div className="mr-auto">
              <b>{person(m.user_id)}</b>
              <br />
              <small>{new Date(m.created_at).toLocaleString()}</small>
            </div>
            <button aria-label="Download file" onClick={() => download([m])}>
              <Download />
            </button>
            {(admin || uid === m.user_id) && (
              <button
                aria-label="Delete file"
                onClick={async () => {
                  if (confirm("Delete upload?")) {
                    await erase(m);
                    show(-1);
                    await refresh();
                  }
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
          <Thread key={m.id} {...{ m, uid, person }} />
        </dialog>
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
  person: (id: string) => React.ReactNode;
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
      <div className="row discussion">
        <button
          aria-label="Like"
          aria-pressed={!!mine}
          onClick={async () => {
            if (mine)
              check(await db.from("reactions").delete().eq("id", mine.id));
            else await add("reactions", base);
            reload(version + 1);
          }}
        >
          <Heart fill={mine ? "currentColor" : "none"} /> {likes.length}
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
            aria-label="Add a comment"
            placeholder="Add a comment"
            required
            maxLength={1000}
          />
          <button>Post</button>
        </form>
      </div>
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
