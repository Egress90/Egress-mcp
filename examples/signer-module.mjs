// Example for EGRESS_SIGNER_MODULE: the default export returns a Signer.
// This one wraps a local testnet key from MY_TESTNET_SECRET. For a KMS or a hardware wallet, keep the two
// methods and send the transaction there to be signed, so the key never enters this process.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

export default function createSigner() {
  const keypair = Keypair.fromSecret(process.env.MY_TESTNET_SECRET);
  return {
    publicKey: () => keypair.publicKey(),
    signTransaction: async (xdr, networkPassphrase) => {
      const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}
