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
export function Landing() {
  return (
    <>
      <section className="hero">
        <div className="eyebrow">✳ &nbsp; Shared photo albums</div>
        <h1>
          Your shared albums
          <br />
          don’t have to <em>disappear.</em>
        </h1>
        <p>
          Move your photos into one organized home for your chapter,
          <br className="hidden md:block" /> club, events, and friends.
        </p>
        <div className="row justify-center">
          <a className="btn" href="/groups/new">
            Create a Group <ArrowUpRight />
          </a>
          <a className="btn lite" href="/import">
            <Import /> Import From SWSH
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
              alt=""
              src={"https://images.unsplash.com/photo-" + id + "?w=800"}
            />
            <figcaption>
              {["Spring Fest", "Weekend away", "Class of ’26"][i]}
            </figcaption>
          </figure>
        ))}
      </div>
      <section className="grid md:grid-cols-3 gap-5 my-20">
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
  const next = destination(
    new URLSearchParams(location.search).get("next") || "",
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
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
        else alert("Check your inbox to confirm your email.");
      }}
    >
      <h2>{signup ? "Create account" : "Welcome back"}</h2>
      {signup && (
        <input name="name" required maxLength={80} placeholder="Display name" />
      )}
      <input type="email" name="email" required placeholder="Email" />
      <input
        type="password"
        name="password"
        minLength={8}
        required
        placeholder="Password"
      />
      <button>{signup ? "Sign up" : "Log in"}</button>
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
