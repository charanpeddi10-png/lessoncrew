import type { IncomingMessage } from "node:http";
import { z } from "zod";
import type { World } from "../world.ts";
import { Aide } from "./aide.ts";
import { DAYS } from "./types.ts";

type ReadJson = <T>(request: IncomingMessage, shape: z.ZodType<T>) => Promise<T>;

const newPlan = z.strictObject({
  title: z.string().trim().min(2, "Write what to do.").max(80, "Keep it under 80 letters."),
  day: z.enum(DAYS, "Choose a day."),
  time: z.string().trim().max(20, "Write a short time, such as 3:30 pm.").nullable().transform((time) => time || null),
  messageId: z.string().nullable(),
});
const planned = z.strictObject({ id: z.int() });
const spoken = z.strictObject({ id: z.string().nullable() });

/** Everything the page can ask of Aide. Without this one line in app.ts, the 4th agent is gone. */
export function aideRoutes(world: World, json: ReadJson): Record<string, (request: IncomingMessage) => unknown> {
  const aide = new Aide(world);
  return {
    "GET /api/aide": () => aide.view(),
    "POST /api/aide/read": () => aide.read(),
    "POST /api/aide/plan": async (request) => aide.plan(await json(request, newPlan)),
    "POST /api/aide/unplan": async (request) => aide.unplan((await json(request, planned)).id),
    "POST /api/aide/speak": async (request) => aide.speak((await json(request, spoken)).id),
    "POST /api/aide/trick": () => aide.trick(),
  };
}
