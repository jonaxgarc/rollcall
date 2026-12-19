import { Avatar, AvatarEditor } from "./Avatar";
import {
  Plus,
  Users,
  Settings,
  ImagePlus,
  UserPlus,
  Copy,
  Share2,
} from "lucide-react";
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
  const identity = (id: string) => (
    <span className="identity">
      <Avatar
        name={person(id)}
        path={profiles.find((p) => p.user_id === id)?.avatar_path}
      />
      <span>{person(id)}</span>
    </span>
  );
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
        <AvatarEditor
          key={uid}
          uid={uid}
          name={person(uid)}
          path={profiles.find((p) => p.user_id === uid)?.avatar_path}
        />
        <h2>Your profile</h2>
        <p>This name appears beside your photos and comments.</p>
        <label>
          Display name
          <input
            required
            name="name"
            maxLength={80}
            defaultValue={person(uid)}
          />
        </label>
        <button>Save display name</button>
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
  if (g === "new")
    return (
      <>
        <a href="/dashboard">← My groups</a>
        <Editor title="Create group" />
      </>
    );
  if (!g)
    return (
      <>
        <div className="bar">
          <h2>My groups</h2>
          {!!groups.length && (
            <a className="btn" href="/groups/new">
              <Plus />
              New group
            </a>
          )}
        </div>
        <div className="cards">
          {groups.map((x) => (
            <a key={x.id} href={"/groups/" + x.id}>
              <article>
                <Cover group={x} />
                <h3>{x.name}</h3>
                <p>{x.description}</p>
                {x.owner === uid ? "Owner" : "Member"} · {date(x)}
              </article>
            </a>
          ))}
        </div>
        {!groups.length && (
          <article className="empty">
            <Users />
            <h3>Who’s in your camera roll?</h3>
            <p>
              Create a private group for your friends, chapter or club. Already
              invited? Open the link your friend sent.
            </p>
            <a className="btn" href="/groups/new">
              <Plus />
              Create your first group
            </a>
          </article>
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
          {album.description && (
            <>
              {album.description}
              <br />
            </>
          )}
          Created by {person(album.user_id)} · {date(album)}
        </p>
        <a className="invite" href={url + "/settings#invite"}>
          <UserPlus /> Invite friends
        </a>
        <Gallery
          {...{ album, admin, uid, person: identity }}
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
        <h2>Group settings</h2>
        <div className="settings">
          <div>
            <article id="invite">
              <h3>Invite friends</h3>
              <p>
                Anyone with this link or QR code can join and see every album in{" "}
                {group.name}.
              </p>
              <QRCodeSVG
                title="Scan to join"
                size={164}
                value={invite}
                marginSize={3}
              />
              <div className="row">
                {typeof navigator.share === "function" && (
                  <button
                    onClick={async () => {
                      try {
                        await navigator.share({
                          title: group.name,
                          url: invite,
                        });
                      } catch (e) {
                        if ((e as Error).name !== "AbortError") report(e);
                      }
                    }}
                  >
                    <Share2 /> Share
                  </button>
                )}
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(invite);
                    report("Invite copied");
                  }}
                >
                  <Copy />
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
                    Replace link
                  </button>
                )}
              </div>
            </article>
            {admin && <Editor title="Save group" group={group} />}
          </div>
          <article>
            <h3>Members · {group_members.length}</h3>
            {group_members.map((m) => (
              <div key={m.id} className="member row justify-between">
                {identity(m.user_id)}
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
              </div>
            ))}
          </article>
        </div>
      </>
    );
  return (
    <>
      <a href="/dashboard">← My groups</a>
      <h2>{group.name}</h2>
      <p>
        {group.description && (
          <>
            {group.description}
            <br />
          </>
        )}
        {group_members.length}{" "}
        {group_members.length === 1 ? "member" : "members"} · Created{" "}
        {date(group)}
      </p>
      <div className="row">
        <a className="btn" href={url + "/settings#invite"}>
          <UserPlus />
          Invite friends
        </a>
        <a className="btn lite" href={url + "/settings"}>
          <Settings />
          Settings
        </a>
      </div>
      <div className="albumBar">
        <h3>Albums · {albums.length}</h3>
        <details>
          <summary>
            <Plus />
            New album
          </summary>
          <Editor title="Create album" parent={g} />
        </details>
      </div>
      <div className="cards">
        {albums.map((x) => {
          const files = media.filter((m) => m.album_id === x.id);
          return (
            <a key={x.id} href={url + "/albums/" + x.id}>
              <article>
                {!files.length ? (
                  <div className="cover">
                    <ImagePlus />
                  </div>
                ) : (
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
      {!albums.length && (
        <article className="empty">
          <ImagePlus />
          <h3>Start with an album</h3>
          <p>
            Choose New album above, give it a name like “Spring formal”, then
            add your first photos.
          </p>
        </article>
      )}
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
      <h3>{group ? "Group details" : title}</h3>
      {!group && !parent && (
        <p>
          Only people who join your group can see its albums. You can invite
          them next.
        </p>
      )}
      <label>
        {parent ? "Album" : "Group"} name
        <input
          name="name"
          required
          maxLength={160}
          placeholder={parent ? "Spring formal" : "Campus photo club"}
          defaultValue={group?.name}
        />
      </label>
      <label>
        Description (optional)
        <textarea
          name="description"
          placeholder="Description"
          maxLength={1000}
          defaultValue={group?.description}
        />
      </label>
      <button>{title}</button>
    </form>
  );
}

function Cover({ group }: { group: Row }) {
  const [photo, set] = useState<Row>();
  useEffect(() => {
    let active = true;
    db.from("media")
      .select()
      .eq("group_id", group.id)
      .like("mime", "image/%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) set(data as Row);
      });
    return () => {
      active = false;
    };
  }, [group.id]);
  return photo ? (
    <Preview file={photo} />
  ) : (
    <div className="cover">{group.name.slice(0, 1)}</div>
  );
}
