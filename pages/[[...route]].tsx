import Head from "next/head";
import { useRouter } from "next/router";
import { useState, useEffect } from "react";
import { Aperture, House, Import, User } from "lucide-react";
import { Landing, Auth, Pricing } from "../components/Public";
import Workspace from "../components/Workspace";
import { db, configured, report, destination, check } from "../lib/db";
export default function Page() {
  const router = useRouter(),
    [uid, set] = useState<string | null>(null),
    [notice, msg] = useState("");
  const path = router.asPath.split(/[?#]/)[0],
    home = path === "/",
    pricing = path === "/pricing",
    auth = ["/login", "/signup"].includes(path);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function show(e: Event) {
      msg((e as CustomEvent).detail);
      clearTimeout(timer);
      timer = setTimeout(() => msg(""), 5000);
    }
    function fail(e: PromiseRejectionEvent) {
      report(e.reason);
    }
    window.addEventListener("notice", show);
    window.addEventListener("unhandledrejection", fail);
    const { data } = db.auth.onAuthStateChange((_, s) => set(s?.user.id || ""));
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timer);
      window.removeEventListener("notice", show);
      window.removeEventListener("unhandledrejection", fail);
    };
  }, []);
  useEffect(() => {
    if (!router.isReady || home || pricing || uid === null || !configured)
      return;
    if (!uid && !auth)
      location.replace(
        (path.startsWith("/invite/") ? "/signup" : "/login") +
          "?next=" +
          encodeURIComponent(destination(path)),
      );
    if (uid && auth)
      location.replace(
        destination(new URLSearchParams(location.search).get("next") || ""),
      );
  }, [uid, router.isReady, home, pricing, auth, path]);
  return (
    <>
      <Head>
        <title>Rollcall — Shared albums</title>
      </Head>
      <header>
        <a href="/" className="logo">
          <Aperture size={34} />
          rollcall
        </a>
        {uid ? (
          <nav aria-label="Main">
            <a
              aria-current={
                path === "/dashboard" || path.startsWith("/groups/")
                  ? "page"
                  : undefined
              }
              href="/dashboard"
            >
              <House />
              Groups
            </a>
            <a
              aria-current={path === "/import" ? "page" : undefined}
              href="/import"
            >
              <Import />
              Import
            </a>
            <a
              aria-current={path === "/profile" ? "page" : undefined}
              href="/profile"
            >
              <User />
              Profile
            </a>
          </nav>
        ) : (
          <nav>
            <a href="/pricing">Pricing</a>
            <a href="/login">Log in</a>
            <a className="btn" href="/signup">
              Sign up
            </a>
          </nav>
        )}
      </header>
      <main>
        {home ? (
          <Landing signedIn={!!uid} />
        ) : pricing ? (
          <Pricing />
        ) : !configured ? (
          <article>Connect Supabase using the README to continue.</article>
        ) : uid === null ? (
          "Loading…"
        ) : auth ? (
          <Auth signup={path === "/signup"} />
        ) : uid ? (
          path.startsWith("/invite/") ? (
            <Join code={path.split("/")[2]} />
          ) : (
            <Workspace key={path} uid={uid} route={path.slice(1).split("/")} />
          )
        ) : (
          "Opening login…"
        )}
      </main>
      {notice && <aside role="status">{notice}</aside>}
    </>
  );
}
function Join({ code }: { code: string }) {
  const [error, set] = useState("");
  useEffect(() => {
    async function join() {
      location.replace(
        "/groups/" + check(await db.rpc("join_group", { token: code })),
      );
    }
    join().catch((e) => set(e.message));
  }, [code]);
  return (
    <article>
      <div className="empty" role="status">
        <h2>{error ? "Couldn’t join this group" : "Joining your group…"}</h2>
        {error && (
          <>
            <p>{error}. Ask a member for a fresh invite link.</p>
            <a className="btn" href="/dashboard">
              My groups
            </a>
          </>
        )}
      </div>
    </article>
  );
}
export async function getServerSideProps() {
  return { props: {} };
}
