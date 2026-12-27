import { createPublicKey, generateKeyPairSync, randomUUID, sign, verify, type KeyObject } from "node:crypto";
import type { SignedMessage } from "./types.ts";

export interface Keys {
  publicKey: string;
  privateKey: KeyObject;
}

export function newKeys(): Keys {
  const pair = generateKeyPairSync("ed25519");
  return {
    publicKey: pair.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    privateKey: pair.privateKey,
  };
}

/** The same data always gives the same text, whatever order its keys are in. */
function stableText(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

export function signData(privateKey: KeyObject, data: unknown): string {
  return sign(null, Buffer.from(stableText(data)), privateKey).toString("base64");
}

export function isSignedBy(publicKey: string, data: unknown, sig: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, "base64"), type: "spki", format: "der" });
    return verify(null, Buffer.from(stableText(data)), key, Buffer.from(sig, "base64"));
  } catch {
    return false; // a broken key or signature is simply not valid
  }
}

/** `from` is only a claim. The network checks it against the signature. */
export function signMessage(privateKey: KeyObject, from: string, type: string, body: unknown): SignedMessage {
  const message = { from, type, body, nonce: randomUUID(), time: Date.now() };
  return { ...message, sig: signData(privateKey, message) };
}

export function messageSignedBy(publicKey: string, { sig, ...message }: SignedMessage): boolean {
  return isSignedBy(publicKey, message, sig);
}
