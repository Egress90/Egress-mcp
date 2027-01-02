import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { signerFromSecret, type Signer } from "@egress90/sdk";

/** Development signer: a local key from `EGRESS_SENDER_SECRET`. */
export function signerFromEnv(env: NodeJS.ProcessEnv = process.env): Signer {
  const secret = env.EGRESS_SENDER_SECRET;
  if (!secret) throw new Error("Set EGRESS_SENDER_SECRET to a testnet secret key (S...)");
  try {
    return signerFromSecret(secret);
  } catch {
    throw new Error("EGRESS_SENDER_SECRET is not a valid Stellar secret key");
  }
}

/** Import `EGRESS_SIGNER_MODULE`. Failures name the error type only, as messages can hold key material. */
async function importModule(spec: string): Promise<unknown> {
  const isPath = isAbsolute(spec) || /^\.{1,2}[\\/]/.test(spec);
  let target = spec;
  if (isPath) target = pathToFileURL(resolve(spec)).href;
  else {
    try {
      target = pathToFileURL(createRequire(join(process.cwd(), "noop.js")).resolve(spec)).href;
    } catch {
      /* let import() resolve it next to this package */
    }
  }
  try {
    return ((await import(target)) as { default?: unknown }).default;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? (e as Error)?.name ?? "error";
    // eslint-disable-next-line preserve-caught-error -- the cause may hold key material
    throw new Error(`EGRESS_SIGNER_MODULE could not be loaded (${code})`);
  }
}

/** A signer from a module whose default export is a function that returns a `Signer`, for KMS or wallet keys. */
export async function signerFromModule(spec: string): Promise<Signer> {
  const factory = await importModule(spec);
  if (typeof factory !== "function") throw new Error("EGRESS_SIGNER_MODULE must default-export a function that returns a signer");
  let signer: Partial<Signer> | undefined;
  let key: unknown;
  try {
    signer = (await (factory as () => unknown)()) as Partial<Signer> | undefined;
    key = typeof signer?.publicKey === "function" ? signer.publicKey() : undefined;
  } catch (e) {
    // eslint-disable-next-line preserve-caught-error -- the cause may hold key material
    throw new Error(`EGRESS_SIGNER_MODULE failed to create its signer (${(e as Error)?.name ?? "error"})`);
  }
  if (typeof signer?.publicKey !== "function" || typeof signer.signTransaction !== "function") {
    throw new Error("EGRESS_SIGNER_MODULE returned no signer: it needs publicKey() and signTransaction()");
  }
  try {
    Keypair.fromPublicKey(key as string);
  } catch {
     
    throw new Error("EGRESS_SIGNER_MODULE returned a public key that is not a valid G... address");
  }
  return signer as Signer;
}

/** The configured signer. Two sources at once are refused, so it is never unclear which key signs. */
export async function loadSigner(env: NodeJS.ProcessEnv = process.env): Promise<Signer> {
  if (env.EGRESS_SIGNER_MODULE && env.EGRESS_SENDER_SECRET) {
    throw new Error("Set either EGRESS_SIGNER_MODULE or EGRESS_SENDER_SECRET, not both");
  }
  return env.EGRESS_SIGNER_MODULE ? signerFromModule(env.EGRESS_SIGNER_MODULE) : signerFromEnv(env);
}

export type { Signer };
