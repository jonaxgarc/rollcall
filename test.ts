import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import JSZip from "jszip";
import { parse, validate } from "./lib/import";
import { destination } from "./lib/db";
test("protected return path keeps invite, rejects external redirects", () => {
  const path = "/invite/" + crypto.randomUUID();
  assert.equal(destination(path), path);
  assert.equal(destination("//evil.example"), "/dashboard");
});
test("nested export, ignored entries and false extensions", async () => {
  const z = new JSZip();
  z.file("Spring/Formal/test.jpg", new Uint8Array([255, 216, 255, 1]));
  z.file("fake.png", "not a png");
  z.file("meta.json", "{}");
  const items = await parse([
    new File(
      [new Uint8Array(await z.generateAsync({ type: "uint8array" }))],
      "export.zip",
    ),
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].album, "Spring / Formal");
  await validate(items[0]);
  await assert.rejects(validate(items[1]));
});
async function setupDatabase() {
  const pg = new PGlite();
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  await pg.exec(`create role authenticated;create role anon;
create schema auth;create schema storage;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated;grant all on storage.objects to authenticated;`);
  await pg.exec(readFileSync("supabase/schema.sql", "utf8"));
  await pg.exec(
    `insert into auth.users(id) values('${a}'),('${b}');set role authenticated;set app.uid='${a}'`,
  );
  return { pg, a, b };
}
test("group creation, invite, member uploads, owner moderation and revocation", async () => {
  const { pg, a, b } = await setupDatabase();
  const value = async (sql: string) =>
    Object.values((await pg.query<Record<string, string>>(sql)).rows[0])[0];
  const g = await value("select create_group('Club','')");
  const token = await value("select code from invite_links");
  const as = (id: string) => pg.exec("set app.uid='" + id + "'");
  await as(b);
  assert.equal(Number(await value("select count(*) from groups")), 0);
  await assert.rejects(
    pg.exec(`insert into albums(group_id,name) values('${g}','Test')`),
  );
  await pg.exec(`select join_group('${token}')`);
  const album = await value(
    `insert into albums(group_id,name) values('${g}','Test') returning id`,
  );
  await pg.exec(
    "delete from albums;delete from group_members where user_id='" + a + "'",
  );
  assert.equal(Number(await value("select count(*) from group_members")), 2);
  await as(a);
  const m = await value(
    `insert into media(group_id,album_id,filename,mime) values('${g}','${album}','x.jpg','image/jpeg') returning id`,
  );
  await pg.exec(
    `insert into storage.objects values('memories','${g}/${a}/${m}')`,
  );
  await as(b);
  await pg.exec("delete from storage.objects;delete from media");
  assert.equal(Number(await value("select count(*) from storage.objects")), 1);
  await as(a);
  await pg.exec(
    `delete from group_members where user_id='${b}';update invite_links set code=gen_random_uuid()`,
  );
  await as(b);
  assert.equal(Number(await value("select count(*) from storage.objects")), 0);
  await assert.rejects(pg.exec(`select join_group('${token}')`));
  await as(a);
  await pg.exec("delete from albums");
  assert.equal(Number(await value("select count(*) from media")), 0);
  await pg.close();
});

import { createClient } from "@supabase/supabase-js";
import {
  avatarLimit,
  validateAvatar,
  saveAvatar,
  signAvatar,
  cropBox,
} from "./lib/avatar";
const jpg = new Blob([Uint8Array.of(255, 216, 255, 224)], {
  type: "image/jpeg",
});
test("avatar signatures accept JPEG, PNG and WebP and crop bounds stay square", async () => {
  await validateAvatar(jpg);
  await validateAvatar(
    new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], {
      type: "image/png",
    }),
  );
  await validateAvatar(new Blob(["RIFF0000WEBP"], { type: "image/webp" }));
  assert.deepEqual(cropBox(1200, 800, 1, 0.5, 0.5), {
    left: 200,
    top: 0,
    size: 800,
  });
  assert.deepEqual(cropBox(600, 800, 2, 1, 1), {
    left: 300,
    top: 500,
    size: 300,
  });
});
test("avatar rejects unsupported formats, mismatched headers and oversized files", async () => {
  for (const type of ["image/svg+xml", "image/jpeg", "image/gif"])
    await assert.rejects(
      validateAvatar(new Blob(["<svg/>"], { type })),
      /valid JPG/,
    );
  await assert.rejects(
    validateAvatar(
      new Blob([jpg, new Uint8Array(avatarLimit)], { type: jpg.type }),
    ),
    /5 MB/,
  );
});
test("avatar uploads use unique paths, replace and remove only after linking, and roll back conflicts", async () => {
  const uid = crypto.randomUUID(),
    files = new Set<string>();
  let current: string | null = null;
  const api = {
    async upload(path: string) {
      assert.ok(path.startsWith(uid + "/"));
      assert.ok(!files.has(path));
      files.add(path);
    },
    async link(id: string, previous: string | null, next: string | null) {
      assert.equal(id, uid);
      const updated = previous === current;
      if (updated) current = next;
      return { updated, message: undefined };
    },
    async remove(path: string) {
      assert.notEqual(current, path);
      assert.ok(files.delete(path));
    },
  };
  const run = (old: string | null, picture: Blob | null) =>
    saveAvatar(uid, old, picture, () => {}, api);
  const first = await run(null, jpg);
  const next = await run(first.path, jpg);
  assert.notEqual(next.path, first.path);
  await assert.rejects(run(first.path, jpg), /changed/);
  assert.deepEqual([...files], [next.path]);
  assert.equal((await run(next.path, null)).path, null);
  assert.equal(files.size, 0);
});
test("avatar migration preserves profiles and gates signed URL requests by current shared membership", async () => {
  const { pg, a, b } = await setupDatabase();
  try {
    await pg.exec(
      "reset role;" +
        readFileSync("supabase/migrations/add_profile_avatars.sql", "utf8") +
        " set role authenticated;",
    );
    const old = a + "/" + crypto.randomUUID() + ".jpg",
      next = a + "/" + crypto.randomUUID() + ".jpg";
    const as = (id: string) => pg.exec("set app.uid='" + id + "'");
    const insert = (path: string) =>
      pg.exec("insert into storage.objects values('avatars','" + path + "')");
    const update = (path: string) =>
      pg.exec(
        "update profiles set avatar_path='" +
          path +
          "' where user_id='" +
          a +
          "'",
      );
    const read = async () =>
      (
        await pg.query(
          "select avatar_path from profiles where user_id='" + a + "'",
        )
      ).rows;
    assert.deepEqual(await read(), [{ avatar_path: null }]);
    await insert(old);
    await update(old);
    await assert.rejects(update(b + "/" + crypto.randomUUID() + ".jpg"));
    await assert.rejects(insert(a + "/../picture.jpg"));
    // Mock the Storage HTTP signer only. PostgreSQL decides visibility under the actual RLS policies.
    const client = createClient("https://storage.example.com", "test", {
      global: {
        fetch: async (input, init) => {
          const path = String(input).split("/avatars/")[1];
          assert.equal(JSON.parse(String(init?.body)).expiresIn, 300);
          const allowed = await pg.query(
            "select name from storage.objects where bucket_id='avatars' and name=$1",
            [path],
          );
          return Response.json(
            allowed.rows.length
              ? { signedURL: "/object/sign/avatars/" + path + "?token=test" }
              : { message: "Denied" },
            { status: allowed.rows.length ? 200 : 403 },
          );
        },
      },
    }).storage.from("avatars");
    const sign = (path: string) => signAvatar(path, client);
    assert.match(await sign(old), /token=test/);
    await pg.exec("select create_group('Club','')");
    const { code } = (
      await pg.query<{ code: string }>("select code from invite_links")
    ).rows[0];
    await as(b);
    await assert.rejects(sign(old));
    await pg.exec("select join_group('" + code + "')");
    assert.match(await sign(old), /token=test/);
    await assert.rejects(insert(next));
    await pg.exec(
      "update profiles set avatar_path=null where user_id='" +
        a +
        "';delete from storage.objects;update storage.objects set name='stolen'",
    );
    assert.deepEqual(await read(), [{ avatar_path: old }]);
    assert.match(await sign(old), /token=test/);
    await as(a);
    await insert(next);
    await update(next);
    await as(b);
    await assert.rejects(sign(old));
    assert.match(await sign(next), /token=test/);
    await pg.exec("delete from group_members where user_id='" + b + "'");
    await assert.rejects(sign(next));
    await as(a);
    await pg.exec(
      "update profiles set avatar_path=null;delete from storage.objects",
    );
    assert.deepEqual(await read(), [{ avatar_path: null }]);
    await assert.rejects(sign(next));
  } finally {
    await pg.close();
  }
});
