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
test("group creation, invite, member uploads, owner moderation and revocation", async () => {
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
