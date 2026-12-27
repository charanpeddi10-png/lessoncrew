import { z } from "zod";
import { ACTIONS, MANNERS } from "./types.ts";

/** Everything an agent sends is untrusted, so its shape is checked here first. */
const role = z.enum(["script", "reel", "check", "assist"]);
const id = z.string().regex(/^[a-z0-9-]{3,40}$/, "use 3-40 small letters, numbers or dashes");
const index = z.int().min(0);

export const envelope = z.strictObject({
  from: id,
  type: z.string().max(20),
  body: z.unknown(),
  nonce: z.string().min(10).max(80),
  time: z.number(),
  sig: z.string().max(200),
});

export const registerBody = z.strictObject({
  profile: z.strictObject({
    id,
    // Signed text must never be changed, so extra spaces are refused, not trimmed. Letters of other alphabets can look the same as ours.
    name: z.string().max(40).regex(/^[A-Za-z0-9][A-Za-z0-9 -]*[A-Za-z0-9]$/, "a name needs 2-40 plain letters or numbers, and no spaces at the ends"),
    ownerId: id,
    skills: z.array(role).min(1),
    permissions: z.array(z.union([role, z.enum(ACTIONS)])),
    publicKey: z.string().max(200),
  }),
  ownerPublicKey: z.string().max(200),
  ownerSig: z.string().max(200),
});

export const offerBody = z.strictObject({ jobId: z.int() });
export const searchBody = z.strictObject({ jobId: z.int(), role });
export const hireBody = z.strictObject({ jobId: z.int(), role, agentId: id });
export const submitBody = z.strictObject({ taskId: z.int(), output: z.unknown(), madeWith: z.string().min(1).max(100) });
export const reviewBody = z.strictObject({
  subjectId: id,
  jobId: z.int().nullable(),
  stars: z.int().min(1).max(5),
});

export const actBody = z.strictObject({ action: z.enum(ACTIONS), about: z.string().trim().min(2).max(120) });

export const scriptOutput = z.array(z.strictObject({ text: z.string(), fact: index, photo: index }));
export const reelOutput = z.strictObject({
  scenes: z.array(z.strictObject({ caption: z.string(), photo: index })),
  video: z
    .strictObject({
      file: z.string().regex(/^data\/reels\/[0-9a-f]{16}\.mp4$/),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      seconds: z.number().positive(),
      starts: z.array(z.number().nonnegative()),
    })
    .nullable(),
});
export const checkOutput = z.array(z.strictObject({ ok: z.boolean(), reason: z.string().max(300) }));

export const jobInput = z
  .strictObject({
    topic: z.string().trim().min(2).max(80),
    photos: z.array(z.string().min(1)).min(1).max(6),
    facts: z.array(z.string().trim().min(5).max(200)).min(3).max(6),
    manner: z.enum(MANNERS).default("story"),
    practice: z.boolean().default(false),
  })
  .refine((j) => j.facts.length >= j.photos.length, "needs at least one fact per photo");
