import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { LIVE_SKILLS } from "../skills/live.ts";
import { EXAMPLE_JOB, World } from "../world.ts";
import { serve, siteFor, type Routes, type Site } from "./app.ts";
import { BadRequest } from "./bad-request.ts";

const COOKIE = "visitor";
const MINUTE = 60_000;
const LIMITS = { visitors: 200, unusedMs: 120 * MINUTE, recentMs: 10 * MINUTE, changesPerMinute: 60, livePerHour: 150 };
/** Only counted with live AI, because these use the owner's free limits. */
const USES_AI = new Set(["/api/photos", "/api/facts", "/api/research", "/api/jobs", "/api/attacks", "/api/aide/read", "/api/aide/speak"]);
/** The same for everybody, so it needs no World and no cookie. */
const OPEN_TO_ALL: Routes = { "GET /api/example": () => EXAMPLE_JOB };

interface Visitor {
  site: Site;
  lastSeen: number;
  minute: number;
  changes: number;
}

/** The public site: every visitor gets an own World, so nobody sees or stops the work of someone else. */
export class Visitors {
  /** The one who was away longest comes first. */
  readonly #visitors = new Map<string, Visitor>();
  /** Signs the cookies, so an id that somebody made up is never accepted. */
  readonly #secret = randomBytes(32);
  readonly #limits: typeof LIMITS;
  readonly #newWorld: () => World;
  readonly #live: boolean;
  #hour = 0;
  #liveUses = 0;

  /** `live` is the judges' copy: own photos and live AI, with one hourly limit for everybody together. */
  constructor(limits: Partial<typeof LIMITS> = {}, newWorld = () => new World(undefined, LIVE_SKILLS), live = false) {
    this.#live = live;
    this.#limits = { ...LIMITS, ...limits };
    this.#newWorld = newWorld;
  }

  get count() {
    return this.#visitors.size;
  }

  /** Only a browser that brings its cookie back gets a World. Bots and health checks usually do not. */
  routesFor(request: IncomingMessage, response: ServerResponse, pathname: string): Routes {
    if (pathname === "/api/example") return OPEN_TO_ALL;
    const isApi = pathname.startsWith("/api/");
    if (!isApi && pathname !== "/" && pathname !== "/index.html") return {};
    const id = this.#idFrom(request);
    if (!id) this.#giveCookie(request, response);
    if (!isApi) return {};
    if (!id) throw new BadRequest("This page needs cookies, so that your work stays yours. Allow them and load the page again.");

    const visitor = this.#visitor(id);
    // Stop must always work, so it is never counted.
    if (request.method !== "GET" && pathname !== "/api/stop") this.#countChange(visitor);
    if (this.#live && request.method === "POST" && USES_AI.has(pathname)) this.#countLiveUse();
    return { ...visitor.site.routes, "POST /api/fresh": () => this.#startFresh(visitor) };
  }

  #visitor(id: string): Visitor {
    const now = Date.now();
    for (const [other, { lastSeen }] of this.#visitors) if (now - lastSeen > this.#limits.unusedMs) this.#drop(other);
    const known = this.#visitors.get(id);
    if (!known && this.#visitors.size >= this.#limits.visitors) this.#makeRoom();
    const visitor = known ?? { site: this.#newSite(), lastSeen: now, minute: 0, changes: 0 };
    visitor.lastSeen = now;
    this.#visitors.delete(id); // so that it moves to the end
    this.#visitors.set(id, visitor);
    return visitor;
  }

  #newSite = () => siteFor(this.#newWorld(), !this.#live);

  #startFresh(visitor: Visitor) {
    visitor.site.close();
    visitor.site = this.#newSite();
    return {};
  }

  /** Someone who was here a moment ago is never pushed out, or a flood of new visitors could erase real work. */
  #makeRoom() {
    const now = Date.now();
    const free = [...this.#visitors].find(([, visitor]) => !visitor.site.working && now - visitor.lastSeen >= this.#limits.recentMs);
    if (!free) throw new BadRequest("Too many people are trying LessonCrew right now. Wait a minute, then try again.");
    this.#drop(free[0]);
  }

  #drop(id: string) {
    this.#visitors.get(id)?.site.close();
    this.#visitors.delete(id);
  }

  #countChange(visitor: Visitor) {
    const minute = Math.floor(Date.now() / MINUTE);
    if (visitor.minute !== minute) Object.assign(visitor, { minute, changes: 0 });
    if (++visitor.changes > this.#limits.changesPerMinute) throw new BadRequest("That was a lot at once. Wait a minute, then try again.");
  }

  #countLiveUse() {
    const hour = Math.floor(Date.now() / (60 * MINUTE));
    if (this.#hour !== hour) [this.#hour, this.#liveUses] = [hour, 0];
    if (++this.#liveUses > this.#limits.livePerHour) throw new BadRequest("The live AI has reached its limit for this hour. Try again in the next hour.");
  }

  #sign = (id: string) => createHmac("sha256", this.#secret).update(id).digest("base64url");

  #idFrom(request: IncomingMessage): string | null {
    const value = new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)\\.([\\w-]+)`).exec(request.headers.cookie ?? "");
    if (!value) return null;
    const [given, right] = [Buffer.from(value[2]!), Buffer.from(this.#sign(value[1]!))];
    return given.length === right.length && timingSafeEqual(given, right) ? value[1]! : null;
  }

  #giveCookie(request: IncomingMessage, response: ServerResponse) {
    const id = randomBytes(16).toString("base64url");
    // The host speaks https with the browser and plain http with this app.
    const secure = String(request.headers["x-forwarded-proto"] ?? "").startsWith("https") ? "; Secure" : "";
    response.setHeader("set-cookie", `${COOKIE}=${id}.${this.#sign(id)}; HttpOnly; SameSite=Lax; Path=/${secure}`);
  }
}

export function createPublicApp(visitors = new Visitors()): Server {
  return serve((request, response, pathname) => visitors.routesFor(request, response, pathname));
}
