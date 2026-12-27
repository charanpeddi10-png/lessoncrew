import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";
import { ATTACKS, type AttackName } from "../attacks/attacks.ts";
import { MANNERS } from "../network/types.ts";
import { reviewLesson, suggestFacts } from "../skills/facts.ts";
import { AiUnavailable } from "../skills/ai.ts";
import { NothingFound, researchTopic } from "../skills/research.ts";
import { EXAMPLE_JOB, type World } from "../world.ts";
import { aideRoutes } from "../aide/routes.ts";
import { BadRequest } from "./bad-request.ts";
import { MAX_PHOTO_BYTES, PHOTO_PATH, savePhoto, sendFile } from "./files.ts";
import { Runner } from "./runner.ts";
import { viewOf } from "./view.ts";

const MAX_WAITING_JOBS = 5;
const NO_UPLOADS = "This public copy only uses the example photos. Run LessonCrew on your own computer to add your own.";

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > limit) throw new BadRequest("That file is too big. Use a photo under 15 MB.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const topic = z.string().trim().min(2, "Write a topic.").max(80, "Keep the topic under 80 letters.");
const photos = z.array(z.string().regex(PHOTO_PATH, "Upload that photo again.")).min(1, "Add at least one photo.").max(6, "Use up to 6 photos.");
const newJob = z.strictObject({
  topic,
  photos,
  facts: z.array(z.string().trim().min(5, "Each fact needs at least 5 letters.").max(200, "Keep each fact under 200 letters.")).min(3, "Write at least 3 facts.").max(6, "Use up to 6 facts."),
  /** Left out when the teacher wants the agents to decide. */
  manner: z.enum(MANNERS).optional(),
}).refine((job) => job.facts.length >= job.photos.length, "Write at least one fact for each photo.");
const factRequest = z.strictObject({ topic, photos });
const attackChoice = z.strictObject({
  name: z.enum(Object.keys(ATTACKS) as [AttackName, ...AttackName[]]),
  lie: z.string().trim().min(5, "Write a longer false fact.").max(200, "Keep the false fact under 200 letters.").refine((lie) => !lie.endsWith("?"), "Write a false statement, not a question.").optional(),
});
const agentChoice = z.strictObject({ agentId: z.string().optional() });

export type Routes = Record<string, (request: IncomingMessage, url: URL) => unknown>;

/** One World and everything the page can ask of it. */
export interface Site {
  routes: Routes;
  readonly working: boolean;
  /** Ends all work, for a World that nobody will use again. */
  close(): void;
}

/** `demo` is the public site, where only the example photos exist. */
export function siteFor(world: World, demo = false): Site {
  const runner = new Runner(world);
  const startAgents = () => void runner.start().catch((error) => console.error(error));

  async function json<T>(request: IncomingMessage, shape: z.ZodType<T>): Promise<T> {
    let body: unknown;
    try {
      body = JSON.parse((await readBody(request, 100_000)).toString());
    } catch (error) {
      if (error instanceof BadRequest) throw error;
      throw new BadRequest("The request could not be read.");
    }
    const result = shape.safeParse(body);
    if (!result.success) throw new BadRequest(result.error.issues[0]!.message);
    return result.data;
  }

  function onlyExamples(photos: string[]) {
    if (demo && !photos.every((photo) => photo.startsWith("example/"))) throw new BadRequest(NO_UPLOADS);
  }

  /** Both ways to suggest facts are asked, and can fail, in the same way. */
  const suggestWith = (suggest: typeof suggestFacts) => async (request: IncomingMessage) => {
    const { topic, photos } = await json(request, factRequest);
    onlyExamples(photos);
    try {
      return await suggest(topic, photos);
    } catch (error) {
      if (error instanceof NothingFound) throw new BadRequest(error.message);
      if (error instanceof AiUnavailable) throw new BadRequest("The AI gave no answer we can use. Try again in a minute, or type the facts yourself.");
      throw error;
    }
  };

  const routes: Routes = {
    ...aideRoutes(world, json),
    "GET /api/state": (_request, url) => viewOf(world, runner.running, runner.attack, Number(url.searchParams.get("after")) || 0),
    "GET /api/example": () => EXAMPLE_JOB,
    "POST /api/photos": async (request) => {
      if (demo) throw new BadRequest(NO_UPLOADS);
      const file = await savePhoto(await readBody(request, MAX_PHOTO_BYTES));
      if (!file) throw new BadRequest("That is not a photo we can read. Use a JPG, PNG or WebP.");
      return { file };
    },
    "POST /api/facts": suggestWith(suggestFacts),
    "POST /api/research": suggestWith(researchTopic),
    "POST /api/attacks": async (request) => {
      const { name, lie } = await json(request, attackChoice);
      if (!runner.startAttack(name, lie)) throw new BadRequest("The agents are busy or stopped. Try again when all of them are ready.");
      return {};
    },
    "POST /api/jobs": async (request) => {
      const job = await json(request, newJob);
      onlyExamples(job.photos);
      const waiting = world.network.store.jobs().filter((j) => j.status !== "done").length;
      if (waiting >= MAX_WAITING_JOBS) throw new BadRequest("Too many lessons are waiting. Let some finish first.");
      const review = await reviewLesson(job.topic, job.facts);
      if (!review.titleFits) throw new BadRequest(`The title "${job.topic}" does not match your facts. Change the title or the facts.`, review.betterTitle);
      const id = world.network.postJob({ ...job, manner: job.manner ?? review.manner });
      startAgents();
      return { id };
    },
    "POST /api/stop": async (request) => {
      const { agentId } = await json(request, agentChoice);
      if (agentId) world.stop(agentId);
      else world.stopAll();
      return {};
    },
    "POST /api/resume": async (request) => {
      const { agentId } = await json(request, agentChoice);
      for (const agent of agentId ? [{ id: agentId }] : world.agents) world.network.resume(agent.id);
      startAgents();
      return {};
    },
  };

  return { routes, get working() { return runner.running; }, close: () => world.stopAll() };
}

/** The usual app: everybody who opens it shares one World. */
export function createApp(world: World): Server {
  const { routes } = siteFor(world);
  return serve(() => routes);
}

/** `routesFor` finds the routes for the person who asks. It may also set a cookie. */
export function serve(routesFor: (request: IncomingMessage, response: ServerResponse, pathname: string) => Routes): Server {
  const server = createServer(async (request, response) => {
    const reply = (status: number, data: unknown) =>
      response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(data));
    try {
      const url = URL.parse(request.url ?? "/", "http://localhost");
      if (!url) return reply(404, { error: "Not found." });
      const { pathname } = url;
      response.setHeader("x-content-type-options", "nosniff");
      // The host asks this often, to see that the app is alive.
      if (request.method === "GET" && pathname === "/healthz") return void response.writeHead(200, { "content-type": "text/plain" }).end("ok");
      // Another website open in the same browser must not be able to press our buttons.
      const { origin, host } = request.headers;
      if (request.method !== "GET" && origin && (!URL.canParse(origin) || new URL(origin).host !== host)) return reply(403, { error: "Wrong website." });

      const route = routesFor(request, response, pathname)[`${request.method} ${pathname}`];
      if (route) return reply(200, await route(request, url));
      if (request.method === "GET" && (await sendFile(pathname, request, response))) return;
      reply(404, { error: "Not found." });
    } catch (error) {
      if (error instanceof BadRequest) return reply(400, { error: error.message, title: error.title });
      console.error(error);
      if (!response.headersSent) reply(500, { error: "Something went wrong on our side. Try again." });
    }
  });
  // Longer than a host waits. Otherwise it may use a connection that we are just closing, and the visitor sees an error.
  server.keepAliveTimeout = 65_000;
  return server;
}
