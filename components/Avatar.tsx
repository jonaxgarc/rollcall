import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import {
  avatarTypes,
  cropBox,
  saveAvatar,
  signAvatar,
  validateAvatar,
} from "../lib/avatar";
import { report } from "../lib/db";

type Props = { name: string; path?: string | null };

export function Avatar({ name, path }: Props) {
  const [url, set] = useState("");
  const [loading, wait] = useState(false);
  useEffect(() => {
    let active = true;
    set("");
    wait(Boolean(path));
    if (path)
      signAvatar(path)
        .then((src) => {
          if (active) set(src);
        })
        .catch(() => {
          if (active) wait(false);
        });
    return () => {
      active = false;
    };
  }, [path]);
  const words = name.trim().split(/\s+/);
  const initials = [
    words[0],
    ...(words.length > 1 ? [words[words.length - 1]] : []),
  ]
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
  return (
    <span className="avatar" aria-hidden="true" aria-busy={loading}>
      {initials}
      {url && (
        <img
          alt=""
          src={url}
          onLoad={() => wait(false)}
          onError={() => {
            wait(false);
            set("");
          }}
        />
      )}
    </span>
  );
}

const center = { zoom: 1, x: 0.5, y: 0.5 };
export function AvatarEditor({ uid, name, path }: { uid: string } & Props) {
  const picker = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [saved, setSaved] = useState(path ?? null);
  const [image, preview] = useState<HTMLImageElement>();
  const [crop, adjust] = useState(center);
  const [status, setStatus] = useState("");
  const [error, fail] = useState("");
  const [progress, tick] = useState(0);
  const drag = useRef<{ left: number; top: number; x: number; y: number }>(
    null,
  );
  const busy = Boolean(status);
  const box = image
    ? cropBox(
        image.naturalWidth,
        image.naturalHeight,
        crop.zoom,
        crop.x,
        crop.y,
      )
    : null;
  useEffect(() => {
    if (!image || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) {
      fail("Image editing is unavailable in this browser.");
      return;
    }
    const { left, top, size } = cropBox(
      image.naturalWidth,
      image.naturalHeight,
      crop.zoom,
      crop.x,
      crop.y,
    );
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 512, 512);
    ctx.drawImage(image, left, top, size, size, 0, 0, 512, 512);
  }, [image, crop]);

  async function select(file: File) {
    fail("");
    setStatus("Reading picture…");
    const url = URL.createObjectURL(file);
    try {
      await validateAvatar(file);
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
      } catch {
        throw Error(
          "This image couldn’t be opened. Try a different JPG, PNG or WebP.",
        );
      }
      adjust(center);
      preview(img);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      URL.revokeObjectURL(url);
      setStatus("");
    }
  }
  async function save(remove = false) {
    if (busy) return;
    if (
      remove &&
      !confirm(
        "Remove your profile picture? Your initials will appear instead.",
      )
    )
      return;
    fail("");
    tick(0);
    try {
      let picture: Blob | null = null;
      if (!remove) {
        setStatus("Preparing picture…");
        const source = canvas.current;
        if (!source) throw Error("Please select a picture.");
        picture = await new Promise<Blob>((resolve, reject) =>
          source.toBlob(
            (blob) =>
              blob ? resolve(blob) : reject(Error("Unable to crop picture.")),
            "image/jpeg",
            0.9,
          ),
        );
      }
      setStatus(remove ? "Removing picture…" : "Uploading…");
      const result = await saveAvatar(uid, saved, picture, (n) => {
        tick(n);
        if (n === 100) setStatus("Saving picture…");
      });
      setSaved(result.path);
      preview(undefined);
      fail(result.warning);
      report(remove ? "Profile picture removed" : "Profile picture saved");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setStatus("");
    }
  }

  return (
    <fieldset className="picture" disabled={busy}>
      <legend className="sr-only">Profile picture</legend>
      <input
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose profile picture"
        ref={picker}
        type="file"
        accept={avatarTypes.join(",")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void select(file);
        }}
      />
      {image && box ? (
        <>
          <canvas
            ref={canvas}
            width={512}
            height={512}
            aria-label="Circular preview of your square crop"
            onPointerDown={(e) => {
              if (!e.isPrimary || busy) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                left: e.clientX,
                top: e.clientY,
                x: crop.x,
                y: crop.y,
              };
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerMove={(e) => {
              const start = drag.current;
              if (
                !start ||
                busy ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return;
              const scale = box.size / e.currentTarget.clientWidth;
              const move = (
                initial: number,
                delta: number,
                dimension: number,
              ) =>
                dimension === box.size
                  ? initial
                  : Math.max(
                      0,
                      Math.min(
                        1,
                        initial - (delta * scale) / (dimension - box.size),
                      ),
                    );
              adjust({
                ...crop,
                x: move(start.x, e.clientX - start.left, image.naturalWidth),
                y: move(start.y, e.clientY - start.top, image.naturalHeight),
              });
            }}
          />
          <p>Drag to position your picture or use the sliders.</p>
          {(["zoom", "x", "y"] as const).map((key) => (
            <label key={key}>
              {{ zoom: "Zoom", x: "Horizontal", y: "Vertical" }[key]}
              <input
                type="range"
                min={key === "zoom" ? 1 : 0}
                max={key === "zoom" ? 4 : 1}
                step="0.01"
                value={crop[key]}
                disabled={
                  key === "x"
                    ? box.size === image.naturalWidth
                    : key === "y"
                      ? box.size === image.naturalHeight
                      : false
                }
                onChange={(e) =>
                  adjust({ ...crop, [key]: e.target.valueAsNumber })
                }
              />
            </label>
          ))}
          <div className="row">
            <button type="button" onClick={() => save()}>
              Save picture
            </button>
            <button
              type="button"
              className="lite"
              onClick={() => {
                preview(undefined);
                fail("");
              }}
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            className="picture-picker"
            aria-label="Choose a new profile picture"
            onClick={() => picker.current?.click()}
          >
            <Avatar key={saved} name={name} path={saved} />
            <Camera aria-hidden="true" />
          </button>
          <div className="row">
            <button
              type="button"
              className="lite"
              onClick={() => picker.current?.click()}
            >
              {saved ? "Change picture" : "Add picture"}
            </button>
            {saved && (
              <button type="button" className="lite" onClick={() => save(true)}>
                Remove picture
              </button>
            )}
          </div>
          <p>JPG, PNG or WebP · Up to 5 MB</p>
        </>
      )}
      {status && (
        <div role="status">
          {status}
          {status === "Uploading…" && (
            <>
              {" "}
              {progress}%
              <progress
                aria-label="Picture upload"
                value={progress}
                max={100}
              />
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
