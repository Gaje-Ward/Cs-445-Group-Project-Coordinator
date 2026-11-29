"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { checkInSchema } from "@/lib/check-in-validation";
export type CheckInView = {
  id: string;
  authorId: string | null;
  authorName: string;
  weekStart: string;
  progress: string;
  blockers: string;
  help: string;
  version: number;
  updatedAt: string;
  updatedLabel: string;
};
type CheckInPage = {
  weekStart: string;
  calendarLabel: string;
  own: CheckInView | null;
  items: CheckInView[];
  page: number;
  pageCount: number;
  total: number;
};
export function ProjectCheckIns({
  projectId,
  data,
  discussionPage = 1,
  ideasPage = 1,
}: {
  projectId: string;
  data: CheckInPage;
  discussionPage?: number;
  ideasPage?: number;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState(data.own?.progress ?? ""),
    [blockers, setBlockers] = useState(data.own?.blockers ?? ""),
    [help, setHelp] = useState(data.own?.help ?? "");
  const [version, setVersion] = useState<number | null>(
    data.own?.version ?? null,
  );
  const [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [conflict, setConflict] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setConflict(false);
    const parsed = checkInSchema.safeParse({
      weekStart: data.weekStart,
      progress,
      blockers,
      help,
      version,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setPending(true);
    try {
      const response = await fetch(
        "/api/projects/" + projectId + "/check-ins",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not save your check-in. Try again.");
        setConflict(response.status === 409);
        return;
      }
      setVersion(result.checkIn.version);
      setMessage("Your check-in is saved.");
      router.refresh();
    } catch {
      setError(
        "Could not connect. Your draft has been kept; please try again.",
      );
    } finally {
      setPending(false);
    }
  }
  function pageLink(page: number) {
    return (
      "/projects/" +
      projectId +
      "?checkInsPage=" +
      page +
      "&commentsPage=" +
      discussionPage +
      "&ideasPage=" +
      ideasPage +
      "#project-check-ins"
    );
  }
  return (
    <section
      id="project-check-ins"
      aria-labelledby="check-ins-heading"
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
    >
      <h2 id="check-ins-heading" className="text-2xl font-semibold">
        Weekly check-ins
      </h2>
      <p className="mt-3 text-slate-600">
        Share your progress and let the team know where you need help.
      </p>
      <p className="mt-2 text-sm text-slate-600">
        Week of {data.weekStart}. Weeks run Monday–Sunday in{" "}
        {data.calendarLabel}. You can update your own entry until the week ends.
      </p>
      <form onSubmit={save} className="mt-6 space-y-4" aria-busy={pending}>
        <div>
          <label
            htmlFor="check-in-progress"
            className="mb-2 block font-semibold"
          >
            Progress this week
          </label>
          <textarea
            id="check-in-progress"
            required
            rows={4}
            maxLength={2000}
            value={progress}
            onChange={(event) => setProgress(event.target.value)}
            disabled={pending}
            aria-describedby="check-in-help"
          />
        </div>
        <div>
          <label
            htmlFor="check-in-blockers"
            className="mb-2 block font-semibold"
          >
            Blockers (optional)
          </label>
          <textarea
            id="check-in-blockers"
            rows={3}
            maxLength={2000}
            value={blockers}
            onChange={(event) => setBlockers(event.target.value)}
            disabled={pending}
          />
        </div>
        <div>
          <label
            htmlFor="check-in-support"
            className="mb-2 block font-semibold"
          >
            Help needed (optional)
          </label>
          <textarea
            id="check-in-support"
            rows={3}
            maxLength={2000}
            value={help}
            onChange={(event) => setHelp(event.target.value)}
            disabled={pending}
          />
        </div>
        <p id="check-in-help" className="text-sm text-slate-600">
          Plain text, up to 2,000 characters per field. Your entry is shared
          with current project members.
        </p>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-indigo-700 px-4 py-3 font-semibold text-white"
        >
          {pending
            ? "Saving…"
            : version === null
              ? "Submit check-in"
              : "Update my check-in"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-4 text-slate-700">
          {message}
        </p>
      )}
      {conflict && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-3 rounded-lg border border-slate-300 px-3 py-2"
        >
          Discard draft and reload
        </button>
      )}
      <h3 className="mt-8 text-lg font-semibold">Team check-in history</h3>
      {data.items.length === 0 ? (
        <p className="mt-4 text-slate-600">
          No check-ins yet. Submit yours above.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {data.items.map((entry) => (
            <li
              key={entry.id}
              className="rounded-lg border border-slate-200 p-4 sm:p-5"
            >
              <p className="break-words font-semibold">{entry.authorName}</p>
              <p className="mt-1 text-sm text-slate-600">
                Week of {entry.weekStart}
              </p>
              <dl className="mt-4 space-y-3">
                <div>
                  <dt className="font-semibold">Progress</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words">
                    {entry.progress}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Blockers</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words">
                    {entry.blockers || "None reported."}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Help needed</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words">
                    {entry.help || "None requested."}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-slate-600">
                Last saved{" "}
                <time dateTime={entry.updatedAt}>{entry.updatedLabel}</time>
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-600">
        <p>
          {data.total} {data.total === 1 ? "check-in" : "check-ins"} · Page{" "}
          {data.page} of {data.pageCount}
        </p>
        <nav aria-label="Check-in pages" className="flex gap-5">
          {!pending && data.page > 1 && (
            <Link
              href={pageLink(data.page - 1)}
              className="font-semibold text-indigo-700 underline"
            >
              Newer check-ins
            </Link>
          )}
          {!pending && data.page < data.pageCount && (
            <Link
              href={pageLink(data.page + 1)}
              className="font-semibold text-indigo-700 underline"
            >
              Older check-ins
            </Link>
          )}
        </nav>
      </div>
    </section>
  );
}
