---
sidebar_position: 2
title: "How Phantom Identity Works"
---

# How Phantom Identity Works

The Phantom Identity lifecycle has six phases: **Generate**, **Seal**, **Connect**, **Use**, **Disconnect**, and **Revoke**. The first two happen once. Connect/Use/Disconnect repeat indefinitely. Revoke is optional and irreversible.

```mermaid
sequenceDiagram
    participant User as User (Client)
    participant PNG as PNG Bearer Object
    participant Chain as Specter Chain
    participant Vault as PersistentKeyVault

    Note over User: Phase 1 — GENERATE
    User->>User: Generate secp256k1 keypair (privateKey, publicKey)
    User->>User: Derive secrets from keypair:<br/>secret, nullifierSecret, blinding, dataHash
    User->>User: Generate quantumSecret (256 bits)
    User->>User: commitment = Poseidon4(secret, nullifierSecret, dataHash, blinding)
    User->>User: quantumCommitment = keccak256(quantumSecret)
    User->>User: Split privateKey: encKeyPartA XOR encKeyPartB = privateKey
    User->>User: Optional: encrypt metadata with passphrase (AES-256-GCM)
    User->>PNG: Render PNG with all metadata in tEXt chunk

    Note over User,Chain: Phase 2 — SEAL
    User->>Chain: Submit commitment to OpenGhostVault<br/>(inserted into OpenCommitmentTree)
    Chain-->>User: leafIndex
    User->>Vault: storeKeyPartB(keyId, commitment, encKeyPartB, quantumCommitment)<br/>keyId = keccak256(commitment, issuerAddress)
    Vault->>Vault: Store entry (persistent, not one-time)

    Note over User: User downloads PNG and stores it securely

    rect rgb(10, 61, 46)
    Note over User,Vault: Phase 3 — CONNECT (repeatable, unlimited)
    User->>PNG: Upload PNG
    PNG-->>User: Extract metadata (decrypt with passphrase if protected)
    User->>User: Generate fresh sessionNonce
    User->>User: Compute accessTag = Poseidon2(nullifierSecret, sessionNonce)
    User->>User: Generate Access Proof (Groth16):<br/>public: [root, dataHash, sessionNonce, accessTag]<br/>private: [secret, nullifierSecret, blinding, pathElements, pathIndices]
    User->>Vault: accessKeyPartB(keyId, proof, publicInputs, quantumSecret, newQuantumCommitment)
    Vault->>Vault: Verify Access Proof against on-chain verifier
    Vault->>Vault: Check accessTag not previously used (anti-replay)
    Vault->>Vault: Record accessTag
    Vault->>Vault: Verify keccak256(quantumSecret) == stored quantumCommitment
    Vault->>Vault: Rotate: store newQuantumCommitment
    Vault-->>User: encKeyPartB (returned WITHOUT deletion)
    User->>User: Recover privateKey = encKeyPartA XOR encKeyPartB
    end

    Note over User: Phase 4 — USE
    User->>Chain: Sign transactions with recovered privateKey<br/>(vanish, summon, fund transfers, contract calls)

    Note over User: Phase 5 — DISCONNECT
    User->>User: Zero privateKey and encKeyPartB from memory
    Note over User: Identity persists on-chain. PNG unchanged.

    rect rgb(61, 10, 10)
    Note over User,Vault: Phase 6 — REVOKE (optional, irreversible)
    User->>User: Generate Redemption Proof (spends nullifier)
    User->>Chain: Submit proof to OpenGhostReveal<br/>(nullifier recorded in OpenNullifierRegistry)
    User->>Vault: revokeKey(keyId, nullifier)
    Vault->>Vault: Verify nullifier is spent
    Vault->>Vault: DELETE encKeyPartB permanently
    Note over Vault: Key material destroyed. Identity dead.
    end
```

## Phase 1: Generate

Identity generation happens entirely client-side. No network requests, no server interaction, no on-chain transactions.

### Step 1: Create the Keypair

A fresh secp256k1 keypair is generated using a cryptographic random number generator:

```
privateKey = random(256 bits)  // secp256k1 scalar
publicKey  = privateKey * G     // secp256k1 point multiplication
```

This keypair is the identity's signing key. The public key becomes the pseudonymous address; the private key is what gets split and protected.

### Step 2: Derive Commitment Secrets

From the keypair (or associated entropy), the following BN254 field elements are derived:

| Secret | Derivation | Purpose |
|---|---|---|
| `secret` | HKDF-SHA256 from keypair entropy | Primary secret in commitment preimage |
| `nullifierSecret` | HKDF-SHA256 from keypair entropy | accessTag derivation (connect) and nullifier derivation (revoke) |
| `blinding` | HKDF-SHA256 from keypair entropy | Randomizes the commitment (hiding property) |
| `dataHash` | Hash of identity-associated data | Binds the commitment to specific data content |
| `quantumSecret` | Random 256 bits | Post-quantum protection (keccak256 preimage) |

### Step 3: Compute Commitments

The primary commitment is a 4-input Poseidon hash:

$$
\text{commitment} = \text{Poseidon}_4(\text{secret},\; \text{nullifierSecret},\; \text{dataHash},\; \text{blinding})
$$

The quantum commitment is a keccak256 hash:

$$
\text{quantumCommitment} = \text{keccak256}(\text{quantumSecret})
$$

### Step 4: Split the Private Key

The secp256k1 private key is split into two parts via XOR:

```
encKeyPartA = random(256 bits)
encKeyPartB = privateKey XOR encKeyPartA
```

Part A stays in the PNG. Part B goes on-chain. Neither part alone reveals the private key. See [Split-Key Architecture](./split-key-architecture.md) for the full security analysis.

### Step 5: Render the PNG

All metadata is embedded in the PNG `tEXt` chunk using standard PNG metadata fields. If the user chose a passphrase, sensitive fields are encrypted with AES-256-GCM (key derived via PBKDF2-SHA256, 100,000 iterations) before embedding.

The resulting PNG file is the Phantom Identity. The user downloads it and stores it securely.

## Phase 2: Seal

Sealing publishes the commitment on-chain and stores the split key material in the `PersistentKeyVault`.

### Step 1: Commit to the Merkle Tree

The commitment is submitted to the `OpenGhostVault`:

```solidity
uint256 leafIndex = openGhostVault.commit{value: fee}(commitment);
```

The vault inserts the commitment into the `OpenCommitmentTree` (a depth-20 Merkle tree, shared with the Open Ghost data system) and returns the leaf index. A commitment fee is paid in native GHOST to prevent spam.

### Step 2: Store Key Part B

The encrypted key part B, along with the quantum commitment, is stored in the `PersistentKeyVault`:

```solidity
persistentKeyVault.storeKeyPartB(keyId, commitment, encKeyPartB, quantumCommitment);
```

The `keyId` is deterministically computed as:

$$
\text{keyId} = \text{keccak256}(\text{commitment},\; \text{issuerAddress})
$$

Including `issuerAddress` in the key ID prevents front-running: an attacker who observes a commitment in the mempool cannot race to store their own key part B at the same key ID, because they would need to submit from the same address.

The `PersistentKeyVault` stores:

| Field | Type | Description |
|---|---|---|
| `commitment` | `bytes32` | The associated commitment hash |
| `encKeyPartB` | `bytes` | Encrypted second half of the private key |
| `quantumCommitment` | `bytes32` | Current quantum commitment (rotated on each access) |
| `exists` | `bool` | Whether the key entry is active |

Unlike `OpenGhostKeyVault`, the `PersistentKeyVault` **never deletes key material on access**. The entry persists until explicitly revoked.

## Phase 3: Connect (Repeatable)

Connect is the core operation of Phantom Identity. It recovers the secp256k1 private key from the PNG and the on-chain vault, using a zero-knowledge proof to authorize access. This phase can be repeated an unlimited number of times.

### Step 1: Upload and Extract

The user uploads the PNG file. The client extracts all metadata from the `tEXt` chunk. If the PNG is passphrase-protected, the user enters the passphrase and the client decrypts the metadata using AES-256-GCM.

### Step 2: Generate Access Proof

The client generates a Groth16 proof using the [Access Proof Circuit](../zk-proofs/access-proof-circuit.md):

**Public inputs (4):**

| # | Input | Value |
|---|---|---|
| 0 | `root` | Current Merkle tree root (fetched from chain) |
| 1 | `dataHash` | From PNG metadata |
| 2 | `sessionNonce` | Fresh random value generated for this session |
| 3 | `accessTag` | $\text{Poseidon}_2(\text{nullifierSecret},\; \text{sessionNonce})$ |

**Private inputs (5):**

| Input | Source |
|---|---|
| `secret` | From PNG metadata |
| `nullifierSecret` | From PNG metadata |
| `blinding` | From PNG metadata |
| `pathElements[20]` | Merkle proof fetched from chain |
| `pathIndices[20]` | Merkle proof fetched from chain |

The proof demonstrates:
1. The prover knows the preimage of a commitment in the Merkle tree.
2. The accessTag is correctly derived from the prover's nullifierSecret and the session nonce.

The proof does **not** compute or reveal a nullifier. The commitment is not consumed.

### Step 3: Access the Vault

The client calls `accessKeyPartB` on the `PersistentKeyVault`:

```solidity
bytes memory encKeyPartB = persistentKeyVault.accessKeyPartB(
    keyId,
    proof,
    publicInputs,
    quantumSecret,
    newQuantumCommitment
);
```

The vault performs the following checks:

1. **Proof verification**: forwards the proof and public inputs to the on-chain Groth16 verifier. Reverts if invalid.
2. **Anti-replay**: checks that the `accessTag` has not been previously recorded. Reverts if it has. Records the new `accessTag`.
3. **Quantum verification**: checks that `keccak256(quantumSecret) == stored quantumCommitment`. Reverts if it does not match.
4. **Quantum rotation**: updates the stored quantum commitment to `newQuantumCommitment` (provided by the client).
5. **Key return**: returns `encKeyPartB` **without deleting it**.

### Step 4: Recover the Private Key

The client recombines the split key:

```
privateKey = encKeyPartA XOR encKeyPartB
```

The full secp256k1 private key is now available in the client's memory. The identity is "connected."

## Phase 4: Use

With the recovered private key, the user can perform any on-chain operation:

| Operation | Description |
|---|---|
| **Sign transactions** | Standard secp256k1 ECDSA signatures. No MetaMask, no external wallet. |
| **Vanish/Summon** | Commit and reveal data or tokens through the Ghost Protocol. |
| **Fund transfers** | Send native GHOST or ERC-20 tokens from the pseudonymous address. |
| **Contract interactions** | Call any smart contract function. Deploy contracts. |
| **Multi-step workflows** | Perform complex sequences of operations across multiple blocks, all from the same persistent pseudonym. |

The pseudonymous address (derived from the secp256k1 public key) can hold balances, own NFTs, maintain state in contracts, and accumulate reputation — all without any link to the holder's real identity.

## Phase 5: Disconnect

When the user is done, the client zeroes all sensitive key material from memory:

- `privateKey` is overwritten with zeros.
- `encKeyPartB` is overwritten with zeros.
- Any derived signing keys or session material are cleared.

The PNG file is unchanged. The on-chain vault entry is unchanged. The identity persists in both locations, ready for the next connect.

## Phase 6: Revoke (Optional)

Revocation permanently destroys the on-chain key material, making the identity unrecoverable. This is an irreversible operation — it is the Phantom Identity equivalent of "burning the key."

### Step 1: Spend the Nullifier

The user generates a **Redemption Proof** (not an Access Proof) using the standard redemption circuit. This proof computes the commitment's nullifier:

$$
\text{nullifier} = \text{Poseidon}_2\!\big(\text{Poseidon}_2(\text{nullifierSecret},\; \text{commitment}),\; \text{leafIndex}\big)
$$

The proof is submitted to `OpenGhostReveal`, which verifies it and records the nullifier in the `OpenNullifierRegistry`. The nullifier is now permanently spent.

### Step 2: Delete Key Material

The user calls `revokeKey` on the `PersistentKeyVault`:

```solidity
persistentKeyVault.revokeKey(keyId, nullifier);
```

The vault verifies that the nullifier is spent in the `OpenNullifierRegistry`, then permanently deletes the key entry (commitment, encKeyPartB, quantumCommitment). The `exists` flag is set to `false`.

After revocation:
- The on-chain key part B is gone. No one can recover the private key, even with the PNG.
- The nullifier is spent. No new access proofs can authorize vault access (the vault checks `exists` before returning key material).
- The identity is dead. The PNG is now a useless file.

### Why Revocation Uses a Different Circuit

Revocation deliberately uses the **Redemption Circuit** (which spends a nullifier) rather than the Access Proof Circuit (which does not). This ensures that revocation is a one-time, irreversible operation — the nullifier can only be spent once, so the identity can only be revoked once. There is no way to "accidentally" revoke by using the wrong circuit during a normal connect, because the connect flow uses the Access Proof Circuit exclusively.
