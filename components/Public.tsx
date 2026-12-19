import { useState } from "react";
import {
  ArrowUpRight,
  Import,
  Camera,
  ScanLine,
  Smartphone,
  Users,
  Heart,
  Layers,
} from "lucide-react";
import { db, check, destination } from "../lib/db";
export function Landing({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <div className="intro">
        <section className="hero">
          <div className="eyebrow">
            <Layers size={18} /> Private shared albums
          </div>
          <h1>
            Everyone’s photos.
            <br />
            <em>One place.</em>
          </h1>
          <p>
            Collect the whole weekend in one shared album. Friends can join with
            a link, add their shots, and save their favorites.
          </p>
          <div className="row">
            <a className="btn" href={signedIn ? "/dashboard" : "/groups/new"}>
              {signedIn ? "My groups" : "Create a group"} <ArrowUpRight />
            </a>
            <a className="btn lite" href="/import">
              <Import /> Import from SWSH
            </a>
          </div>
        </section>
        <div className="strip">
          {[
            "1492684223066-81342ee5ff30",
            "1529156069898-49953e39b3ac",
            "1523580494863-6f3031224c94",
          ].map((id, i) => (
            <figure key={id}>
              <img
                alt={
                  [
                    "Outdoor concert",
                    "Friends together",
                    "Students gathered in an auditorium",
                  ][i]
                }
                src={"https://images.unsplash.com/photo-" + id + "?w=800"}
              />
              <figcaption>
                {["Spring Fest", "Weekend away", "Campus night"][i]}
              </figcaption>
            </figure>
          ))}
          <Heart className="sticker" fill="currentColor" aria-hidden="true" />
        </div>
      </div>
      <section className="features">
        {[
          [
            Layers,
            "One group, many albums",
            "Keep bid day, formal and graduation together.",
          ],
          [
            Camera,
            "Everyone contributes",
            "Drop a whole batch of photos and videos at once.",
          ],
          [
            ScanLine,
            "Scan to join",
            "Share a QR at the door or a link in chat.",
          ],
          [
            Smartphone,
            "Any screen",
            "Upload from your phone and browse on desktop.",
          ],
          [
            Users,
            "Built for campus",
            "Give your club or chapter a private space.",
          ],
          [Heart, "No ads", "Just the people and moments you came for."],
        ].map(([Icon, t, d]) => (
          <article key={String(t)}>
            <Icon />
            <h3>{String(t)}</h3>
            <p>{String(d)}</p>
          </article>
        ))}
      </section>
      <article>
        <h2>Moving from SWSH?</h2>
        <p>
          Bring an exported ZIP or folder. Preview your albums before uploading.
        </p>
        <a href="/import">Start importing →</a>
      </article>
    </>
  );
}
export function Pricing() {
  return (
    <>
      <h2>Simple pricing</h2>
      <p>Preview only. No billing or plan enforcement yet.</p>
      <div className="grid md:grid-cols-2 gap-4">
        <article>
          <h2>Free</h2>Small groups · Limited storage · Shared albums
        </article>
        <article>
          <h2>Organization · $9/month</h2>More storage, members and albums ·
          Admin controls
        </article>
      </div>
    </>
  );
}
export function Auth({ signup }: { signup: boolean }) {
  const [pending, wait] = useState(false),
    [sent, confirmEmail] = useState(false),
    [error, fail] = useState("");
  const next = destination(
    new URLSearchParams(location.search).get("next") || "",
  );
  const joining = next.startsWith("/invite/");
  if (sent)
    return (
      <article className="empty" role="status">
        <h2>Check your email</h2>
        <p>
          Follow the confirmation link to{" "}
          {joining ? "join your group" : "finish creating your account"}.
        </p>
        <a href={"/login?next=" + encodeURIComponent(next)}>Log in</a>
      </article>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        wait(true);
        fail("");
        try {
          const f = new FormData(e.currentTarget),
            credentials = {
              email: String(f.get("email")).trim(),
              password: String(f.get("password")),
            };
          const data = check(
            signup
              ? await db.auth.signUp({
                  ...credentials,
                  options: {
                    data: { display_name: f.get("name") },
                    emailRedirectTo: location.origin + next,
                  },
                })
              : await db.auth.signInWithPassword(credentials),
          );
          if (data.session) location.replace(next);
          else confirmEmail(true);
        } catch (e) {
          fail((e as Error).message);
        } finally {
          wait(false);
        }
      }}
    >
      {joining && (
        <span className="eyebrow">
          <Users /> Group invitation
        </span>
      )}
      <h2>{signup ? "Create account" : "Welcome back"}</h2>
      <p>
        {joining
          ? "Continue to join the group automatically."
          : signup
            ? "Start a group, make an album and invite your friends."
            : "Log in to see your shared albums."}
      </p>
      {signup && (
        <label>
          Display name
          <input
            autoComplete="nickname"
            name="name"
            required
            maxLength={80}
            placeholder="Your name"
          />
        </label>
      )}
      <label>
        Email
        <input
          type="email"
          autoComplete="email"
          name="email"
          required
          placeholder="you@example.com"
        />
      </label>
      <label>
        Password
        <input
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          name="password"
          minLength={8}
          required
          placeholder="At least 8 characters"
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={pending}>
        {pending ? "Please wait…" : signup ? "Create account" : "Log in"}
      </button>
      <a
        href={
          (signup ? "/login" : "/signup") + "?next=" + encodeURIComponent(next)
        }
      >
        {signup ? "Already registered? Log in" : "Create an account"}
      </a>
    </form>
  );
}
