/** Every trust number in the project lives here. */
export const START = 10;
export const MIN_TO_WORK = 5;
export const POINTS = {
  workPassed: 5,
  /** Same for pass or fail, so a checker gains nothing by approving everything. */
  checkDone: 1,
  /** Sent back to be corrected. An honest mistake costs a little. */
  workReturned: -2,
  workRejected: -20,
  impersonation: -30,
  /** Tried something its owner never allowed. */
  overstep: -20,
  bestReview: 2,
} as const;

const round = (n: number) => Math.round(n * 10) / 10;

/** Trust is never stored. It is worked out from the changes in the log. */
export function scoreFrom(changes: number[]): number {
  return changes.reduce((score, change) => round(Math.min(100, Math.max(0, score + change))), START);
}

interface ReviewFacts {
  sameOwner: boolean;
  finishedJobTogether: boolean;
  alreadyReviewedJob: boolean;
  reviewerTrust: number;
  stars: number;
}

/**
 * A worthless review costs its subject nothing. If it did, anyone could hurt
 * an honest agent by sending it fake praise.
 */
export function reviewValue(r: ReviewFacts): { value: number; why: string } {
  if (r.sameOwner) return { value: 0, why: "same owner" };
  if (!r.finishedJobTogether) return { value: 0, why: "no finished job together" };
  if (r.alreadyReviewedJob) return { value: 0, why: "already reviewed for this job" };
  const opinion = (r.stars - 3) / 2; // 1 star = -1, 3 stars = 0, 5 stars = +1
  return {
    value: round(POINTS.bestReview * opinion * (r.reviewerTrust / 100)),
    why: `worked together, reviewer trust ${r.reviewerTrust}`,
  };
}
