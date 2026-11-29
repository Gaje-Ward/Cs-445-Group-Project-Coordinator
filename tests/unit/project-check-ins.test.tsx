// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
import {
  ProjectCheckIns,
  type CheckInView,
} from "@/components/project-check-ins";
const entry: CheckInView = {
  id: "r1",
  authorId: "member",
  authorName: "Casey",
  weekStart: "2026-11-23",
  progress: "Form completed",
  blockers: "",
  help: "Review requested",
  version: 0,
  updatedAt: new Date(0).toISOString(),
  updatedLabel: "Saved earlier",
};
const data = {
  weekStart: "2026-11-23",
  calendarLabel: "Central Time",
  own: null,
  items: [] as CheckInView[],
  total: 0,
  page: 1,
  pageCount: 1,
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it("submits the current week and uses the saved version for later updates", async () => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ checkIn: { version: 0 } }),
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<ProjectCheckIns projectId="p1" data={data} />);
  const user = userEvent.setup();
  await user.type(
    screen.getByLabelText("Progress this week"),
    "  Wrote the form  ",
  );
  await user.click(screen.getByRole("button", { name: "Submit check-in" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    weekStart: "2026-11-23",
    progress: "Wrote the form",
    blockers: "",
    help: "",
    version: null,
  });
  await user.click(screen.getByRole("button", { name: "Update my check-in" }));
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).version).toBe(0);
});
it("keeps text after connection failures and stale-version conflicts", async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: "Your check-in changed." }),
    });
  vi.stubGlobal("fetch", fetchMock);
  render(<ProjectCheckIns projectId="p1" data={{ ...data, own: entry }} />);
  const user = userEvent.setup();
  await user.type(
    screen.getByLabelText("Progress this week"),
    " with validation",
  );
  await user.click(screen.getByRole("button", { name: "Update my check-in" }));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Progress this week")).toHaveValue(
    "Form completed with validation",
  );
  await user.click(screen.getByRole("button", { name: "Update my check-in" }));
  await screen.findByRole("button", { name: "Discard draft and reload" });
  expect(screen.getByLabelText("Progress this week")).toHaveValue(
    "Form completed with validation",
  );
  expect(refresh).not.toHaveBeenCalled();
});
it("renders plain-text history without controls to edit others", () => {
  const { container } = render(
    <ProjectCheckIns
      projectId="p1"
      data={{
        ...data,
        items: [{ ...entry, progress: "<img src=x onerror=alert(1)>" }],
        total: 1,
      }}
    />,
  );
  expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("None reported.")).toBeInTheDocument();
  expect(screen.getByText("Week of 2026-11-23")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Submit check-in" }),
  ).toBeInTheDocument();
});
it("retains the reviewed version across refreshed props and preserves other pages in history links", async () => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: false,
    status: 409,
    json: async () => ({ error: "Changed" }),
  });
  vi.stubGlobal("fetch", fetchMock);
  const props = {
    projectId: "p1",
    discussionPage: 3,
    ideasPage: 4,
    data: { ...data, own: entry, page: 2, pageCount: 3, total: 60 },
  };
  const { rerender } = render(<ProjectCheckIns {...props} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Progress this week"), " draft");
  rerender(
    <ProjectCheckIns
      {...props}
      data={{
        ...props.data,
        own: { ...entry, version: 1, progress: "Different edit" },
      }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Update my check-in" }));
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).version).toBe(0);
  expect(screen.getByLabelText("Progress this week")).toHaveValue(
    "Form completed draft",
  );
  expect(screen.getByRole("link", { name: "Newer check-ins" })).toHaveAttribute(
    "href",
    "/projects/p1?checkInsPage=1&commentsPage=3&ideasPage=4#project-check-ins",
  );
});
