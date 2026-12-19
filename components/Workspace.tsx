import Router from "next/router";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { db, rows, check, Row, add, report } from "../lib/db";
import Upload from "./Upload";
import Gallery, { Preview } from "./Gallery";
export default function Workspace({
  uid,
  route,
}: {
  uid: string;
  route: string[];
}) {
  const [screen, g, section, a] = route;
  const [data, set] = useState<Record<string, Row[]>>(),
    [error, fail] = useState("");
  useEffect(() => {
    async function load() {
      const tables: Record<string, Record<string, string>> = {
        groups: {},
        profiles: {},
      };
      if (g && g !== "new")
        for (const t of ["albums", "group_members", "invite_links", "media"])
          tables[t] = { group_id: g };
      set(
        Object.fromEntries(
          await Promise.all(
            Object.entries(tables).map(async ([key, v]) => [
              key,
              await rows(key, v),
            ]),
          ),
        ),
      );
    }
    load().catch((e) => fail(e.message));
  }, [g]);
  if (!data) return <p>{error || "Loading albums…"}</p>;
  const { groups, profiles, albums, group_members, invite_links, media } = data;
  const person = (id: string) =>
    profiles.find((p) => p.user_id === id)?.display_name || "Former member";
  const group = groups.find((x) => x.id === g),
    admin = group?.owner === uid,
    url = "/groups/" + g;
  if (screen === "profile")
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          check(
            await db
              .from("profiles")
              .update({
                display_name: new FormData(e.currentTarget).get("name"),
              })
              .eq("user_id", uid),
          );
          report("Profile saved");
        }}
      >
        <h2>Profile</h2>
        <label>
          Display name
          <input
            required
            name="name"
            maxLength={80}
            defaultValue={person(uid)}
          />
        </label>
        <button>Save</button>
        <button
          className="lite"
          type="button"
          onClick={async () => {
            const { error } = await db.auth.signOut();
            if (error) throw error;
            await Router.push("/");
          }}
        >
          Log out
        </button>
      </form>
    );
  if (screen === "import") return <Upload groups={groups} />;
  if (g === "new") return <Editor title="Create group" />;
  if (!g)
    return (
      <>
        <h2>My groups</h2>
        <a className="btn" href="/groups/new">
          ＋ Create group
        </a>
        <div className="cards">
          {groups.map((x) => (
            <a key={x.id} href={"/groups/" + x.id}>
              <article>
                <h3>{x.name}</h3>
                <p>{x.description}</p>
                {x.owner === uid ? "Owner" : "Member"} · {date(x)}
              </article>
            </a>
          ))}
        </div>
        {!groups.length && (
          <p>Create your first group or open an invite link.</p>
        )}
      </>
    );
  if (!group) return <p>Group unavailable.</p>;
  const album = albums.find((x) => x.id === a),
    invite = location.origin + "/invite/" + invite_links[0]?.code;
  if (a)
    return album ? (
      <>
        <a href={url}>← {group.name}</a>
        <h2>{album.name}</h2>
        <p>
          {album.description} · {person(album.user_id)} · {date(album)}
        </p>
        <Gallery
          {...{ album, admin, uid, person }}
          initial={media.filter((x) => x.album_id === a)}
        />
      </>
    ) : (
      <p>Album unavailable.</p>
    );
  if (section === "settings")
    return (
      <>
        <a href={url}>← {group.name}</a>
        {admin && <Editor title="Save group" group={group} />}
        <article>
          <h3>Invite members</h3>
          <QRCodeSVG value={invite} marginSize={3} />
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(invite);
              report("Invite copied");
            }}
          >
            Copy invite link
          </button>
          {admin && (
            <button
              className="lite"
              onClick={async () => {
                if (confirm("Disable the old invite?")) {
                  check(
                    await db
                      .from("invite_links")
                      .update({ code: crypto.randomUUID() })
                      .eq("group_id", g),
                  );
                  location.reload();
                }
              }}
            >
              New link
            </button>
          )}
        </article>
        <h3>Members</h3>
        {group_members.map((m) => (
          <article key={m.id} className="row justify-between">
            {person(m.user_id)}
            {group.owner === m.user_id
              ? "Owner"
              : (admin || uid === m.user_id) && (
                  <button
                    onClick={async () => {
                      if (confirm("Remove this membership?")) {
                        check(
                          await db
                            .from("group_members")
                            .delete()
                            .eq("id", m.id),
                        );
                        location.href = admin
                          ? url + "/settings"
                          : "/dashboard";
                      }
                    }}
                  >
                    {admin ? "Remove" : "Leave group"}
                  </button>
                )}
          </article>
        ))}
      </>
    );
  return (
    <>
      <a href="/dashboard">← My groups</a>
      <h2>{group.name}</h2>
      <p>
        {group.description} · {date(group)}
      </p>
      <a href={url + "/settings"}>
        Members ({group_members.length}) · Invite & settings →
      </a>
      <details>
        <summary>＋ Create album</summary>
        <Editor title="Create album" parent={g} />
      </details>
      <div className="cards">
        {albums.map((x) => {
          const files = media.filter((m) => m.album_id === x.id);
          return (
            <a key={x.id} href={url + "/albums/" + x.id}>
              <article>
                {files.length > 0 && (
                  <Preview
                    file={
                      files.find((f) => f.mime.startsWith("image")) || files[0]
                    }
                  />
                )}
                <h3>{x.name}</h3>
                {files.length} items · {date(x)}
              </article>
            </a>
          );
        })}
      </div>
      {!albums.length && <p>No albums yet.</p>}
    </>
  );
}
function date(x: Row) {
  return new Date(x.created_at).toLocaleDateString();
}
function Editor({
  title,
  parent,
  group,
}: {
  title: string;
  parent?: string;
  group?: Row;
}) {
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget),
          name = String(f.get("name")).trim(),
          description = String(f.get("description")).trim();
        if (parent)
          await Router.push(
            "/groups/" +
              parent +
              "/albums/" +
              (await add("albums", { group_id: parent, name, description })).id,
          );
        else if (group) {
          check(
            await db
              .from("groups")
              .update({ name, description })
              .eq("id", group.id),
          );
          report("Saved");
        } else
          await Router.push(
            "/groups/" +
              check(
                await db.rpc("create_group", {
                  title: name,
                  details: description,
                }),
              ),
          );
      }}
    >
      <h3>{title}</h3>
      <input
        name="name"
        required
        maxLength={160}
        placeholder="Name"
        defaultValue={group?.name}
      />
      <textarea
        name="description"
        placeholder="Description"
        maxLength={1000}
        defaultValue={group?.description}
      />
      <button>{title}</button>
    </form>
  );
}
