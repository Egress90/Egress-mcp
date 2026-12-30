import { signerFromSecret, type Signer } from "@egress90/sdk";

/** Development signer: a local key from `EGRESS_SENDER_SECRET`. KMS/wallet signers implement `Signer`. */
export function signerFromEnv(env: NodeJS.ProcessEnv = process.env): Signer {
  const secret = env.EGRESS_SENDER_SECRET;
  if (!secret) throw new Error("Set EGRESS_SENDER_SECRET to a testnet secret key (S...)");
  return signerFromSecret(secret);
}

export type { Signer };
