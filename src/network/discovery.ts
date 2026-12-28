import { MIN_TO_WORK } from "./trust.ts";
import type { Agent, Role } from "./types.ts";

export interface Candidate extends Agent {
  trust: number;
  busy: boolean;
}

export interface Need {
  role: Role;
  /** Agents whose work was already rejected on this job. */
  notAgents: Set<string>;
  /** A checker and the agents it checks must have different owners. */
  notOwners: Set<string>;
}

export interface Ranked {
  agentId: string;
  name: string;
  trust: number;
  eligible: boolean;
  why: string;
}

function problem(c: Candidate, need: Need): string | null {
  if (!c.skills.includes(need.role)) return `does not have the ${need.role} skill`;
  if (!c.permissions.includes(need.role)) return `owner has not allowed ${need.role} work`;
  if (c.status !== "active") return c.status;
  if (c.trust < MIN_TO_WORK) return `trust ${c.trust} is below ${MIN_TO_WORK}`;
  if (need.notAgents.has(c.id)) return "already rejected on this job";
  if (need.notOwners.has(c.ownerId)) return "has the same owner as the other side of the check";
  if (c.busy) return "busy with another job";
  return null;
}

/**
 * A checker who is only busy is worth waiting for. Otherwise a cheat could wait until every trusted
 * checker has work, and then let its own friend pass a lie.
 */
function worthWaitingFor(candidates: Candidate[], need: Need): Candidate | undefined {
  if (need.role !== "check") return undefined;
  return candidates.filter((c) => c.busy && !problem({ ...c, busy: false }, need)).sort((a, b) => b.trust - a.trust)[0];
}

/** Best first. Equal trust keeps the incoming order, so the first to offer wins. */
export function rank(candidates: Candidate[], need: Need): Ranked[] {
  const better = worthWaitingFor(candidates, need);
  return candidates
    .map((c) => {
      const no = problem(c, need) ?? (better && better.trust >= c.trust ? `waiting for ${better.name}, who has trust ${better.trust}` : null);
      return {
        agentId: c.id,
        name: c.name,
        trust: c.trust,
        eligible: no === null,
        why: no ?? `has the ${need.role} skill and permission, trust ${c.trust}`,
      };
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.trust - a.trust);
}
