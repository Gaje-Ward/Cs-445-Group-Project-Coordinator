import "server-only";
import { getDb } from "./db";
import { createCheckInService } from "./check-in-service";
export const checkIns = {
  list: (userId: string, projectId: string, page: unknown = 1) =>
    createCheckInService(getDb()).list(userId, projectId, page),
  save: (userId: string, projectId: string, input: unknown) =>
    createCheckInService(getDb()).save(userId, projectId, input),
};
