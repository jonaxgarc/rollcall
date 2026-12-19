import { createClient } from "@supabase/supabase-js";
export const configured = !!(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
);
export const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://example.supabase.co",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "unset",
);
export const bucket = db.storage.from("memories");
export function check<T>({
  error,
  data,
}: {
  error: unknown;
  data: T;
}): NonNullable<T> {
  if (error) throw error;
  return data!;
}
export type Row = {
  id: string;
  name: string;
  description: string;
  user_id: string;
  owner: string;
  created_at: string;
  group_id: string;
  album_id: string;
  filename: string;
  mime: string;
  code: string;
  body: string;
  avatar_path?: string | null;
  display_name: string;
  media_id: string;
};
export async function rows(table: string, filter: Record<string, string> = {}) {
  let result: Row[] = [];
  for (;;) {
    const page = check(
      await db
        .from(table)
        .select()
        .match(filter)
        .order("created_at", { ascending: false })
        .order("id")
        .range(result.length, result.length + 499),
    ) as Row[];
    result = result.concat(page);
    if (page.length < 500) return result;
  }
}
export const path = (m: Row) => [m.group_id, m.user_id, m.id].join("/");
export async function erase(m: Row) {
  check(await bucket.remove([path(m)]));
  check(await db.from("media").delete().eq("id", m.id));
}
export async function add(table: string, values: object) {
  return check(await db.from(table).insert(values).select().single()) as Row;
}
export function report(e: unknown) {
  window.dispatchEvent(
    new CustomEvent("notice", {
      detail:
        typeof e === "string"
          ? e
          : (e as Error)?.message || "Something went wrong",
    }),
  );
}
export function destination(s: string) {
  return /^\/(dashboard|import|profile|groups\/new|invite\/[\da-f-]{36}|groups\/[\da-f-]{36}(?:\/settings|\/albums\/[\da-f-]{36})?)$/i.test(
    s,
  )
    ? s
    : "/dashboard";
}
