import { checkIns } from "@/lib/check-ins";
import { projectRequest, projectReply, projectInput } from "@/lib/project-http";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  return projectRequest(async (userId) =>
    projectReply(
      await checkIns.list(
        userId,
        (await context.params).id,
        new URL(request.url).searchParams.get("page") ?? 1,
      ),
    ),
  );
}
export async function PUT(request: Request, context: Context) {
  return projectRequest(async (userId) =>
    projectReply({
      checkIn: await checkIns.save(
        userId,
        (await context.params).id,
        await projectInput(request),
      ),
    }),
  );
}
