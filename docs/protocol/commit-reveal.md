---
sidebar_position: 2
title: "The Commit/Reveal Mechanism"
---

# The Commit/Reveal Mechanism

The Ghost Protocol's commit/reveal mechanism has two phases: **Vanish** (commit) and **Summon** (reveal). These names reflect the user experience — data or value "vanishes" from public view and is later "summoned" back into existence with a proof. The two operations are cryptographically unlinkable.

This page describes both phases in detail, shows how they work for general data and for tokens side by side, and explains why the burn/mint model is superior to deposit/withdraw for token privacy.

## Phase 1: Vanish (Commit)

The Vanish operation takes private data and seals it on-chain as an irreversible commitment. After Vanish completes, the data exists on-chain only as a Poseidon hash inside a Merkle tree. The original data, the sender's relationship to the commitment, and the timing of insertion are all hidden from future observers once the anonymity set grows.

### General Data Flow

For arbitrary data (credentials, images, API keys, encryption keys), the Vanish operation proceeds as follows:

1. **Generate secrets**: The user generates a random `secret`, a `nullifierSecret`, and a `blinding` factor. These are stored locally and never transmitted.
2. **Compute data hash**: The user computes `dataHash = Poseidon(data)` where `data` is the credential, key, image hash, or other payload.
3. **Compute commitment**: The commitment is `Poseidon4(secret, nullifierSecret, dataHash, blinding)`.
4. **Submit Vanish transaction**: The commitment (a single field element) is submitted to the chain.
5. **Merkle insertion**: The `x/ghostmint` module inserts the commitment as the next leaf in the Merkle tree and updates the path from the leaf to the root.

The original data is never transmitted to the chain. Only the 256-bit commitment is stored on-chain.

### Token Flow

For GHOST tokens (or any supported token), the Vanish operation additionally destroys the tokens:

1. **Generate secrets**: Same as general data — `secret`, `nullifierSecret`, and `blinding`.
2. **Compute commitment**: The token commitment uses a 7-input Poseidon hash: `Poseidon7(secret, nullifierSecret, tokenId, amount, blinding, policyId, policyParamsHash)`.
3. **Submit Vanish transaction**: The commitment is submitted along with the token amount and token ID.
4. **Token burn**: The `x/ghostmint` module **burns** the specified tokens from the sender's account. The tokens are destroyed — they no longer exist in any account, pool, or contract.
5. **Merkle insertion**: The commitment is inserted into the Merkle tree, exactly as with general data.

The key difference: when tokens are vanished, they are **burned, not deposited**. There is no pool. There is no contract holding funds. The tokens cease to exist.

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client SDK
    participant X as x/ghostmint Module
    participant M as Merkle Tree
    participant B as Bank Module

    Note over U,B: VANISH — General Data
    U->>C: Provide data (credential, key, etc.)
    C->>C: Generate secret, nullifierSecret, blinding
    C->>C: dataHash = Poseidon(data)
    C->>C: commitment = Poseidon4(secret, nullifierSecret, dataHash, blinding)
    C->>X: MsgVanish(commitment)
    X->>M: Insert commitment at next leaf index
    M-->>X: Updated root
    X-->>C: Success (leafIndex, root)

    Note over U,B: VANISH — Token
    U->>C: Specify amount, tokenId
    C->>C: Generate secret, nullifierSecret, blinding
    C->>C: commitment = Poseidon7(secret, nullifierSecret, tokenId, amount, blinding, policyId, policyParamsHash)
    C->>X: MsgVanish(commitment, amount, tokenId)
    X->>B: Burn tokens from sender
    B-->>X: Tokens destroyed
    X->>M: Insert commitment at next leaf index
    M-->>X: Updated root
    X-->>C: Success (leafIndex, root)
```

## Phase 2: Summon (Reveal)

The Summon operation proves knowledge of a commitment without identifying which commitment. It generates a Groth16 zero-knowledge proof and submits it to the chain for verification. If the proof is valid and the nullifier has not been used, the reveal succeeds.

### General Data Flow

For arbitrary data, the Summon operation verifies and returns the data hash:

1. **Fetch Merkle proof**: The client retrieves the authentication path for the commitment's leaf position from the chain.
2. **Compute nullifier**: `nullifier = Poseidon(nullifierSecret, leafIndex)`.
3. **Generate ZK proof**: The client generates a Groth16 proof with the following structure:
   - **Private inputs**: `secret`, `nullifierSecret`, `dataHash`, `blinding`, `leafIndex`, Merkle authentication path
   - **Public inputs**: `root`, `nullifierHash`, `dataHash`, `accessTag`
4. **Submit Summon transaction**: The proof and public inputs are submitted to the chain.
5. **On-chain verification**:
   - The Groth16 verifier checks the proof against the verification key
   - The `root` is checked against the set of recognized Merkle roots
   - The `nullifierHash` is checked against the nullifier registry
6. **Nullifier recording**: The nullifier is added to the registry, preventing replay.
7. **Data hash returned**: The verified `dataHash` is emitted as an event or returned to the calling contract.

### Token Flow

For tokens, the Summon operation mints fresh tokens:

1. **Fetch Merkle proof**: Same as general data.
2. **Compute nullifier**: Same as general data.
3. **Generate ZK proof**: The proof uses the 7-input token circuit:
   - **Private inputs**: `secret`, `nullifierSecret`, `tokenId`, `amount`, `blinding`, `policyId`, `policyParamsHash`, `leafIndex`, Merkle authentication path
   - **Public inputs**: `root`, `nullifierHash`, `recipient`, `amount`
4. **Submit Summon transaction**: The proof, public inputs, and recipient address are submitted.
5. **On-chain verification**: Same checks as general data — valid proof, recognized root, unused nullifier.
6. **Nullifier recording**: Same as general data.
7. **Token mint**: The `x/ghostmint` module **mints** fresh tokens to the specified recipient address. These are new tokens, not transfers from a pool.

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client SDK
    participant X as x/ghostmint Module
    participant V as Groth16 Verifier
    participant N as Nullifier Registry
    participant B as Bank Module

    Note over U,B: SUMMON — General Data
    U->>C: Request reveal of committed data
    C->>X: Fetch Merkle proof for leafIndex
    X-->>C: Authentication path + current root
    C->>C: nullifier = Poseidon(nullifierSecret, leafIndex)
    C->>C: Generate Groth16 proof (private: secrets, path; public: root, nullifier, dataHash, accessTag)
    C->>X: MsgSummon(proof, root, nullifierHash, dataHash, accessTag)
    X->>V: Verify proof
    V-->>X: Valid
    X->>N: Check nullifierHash not in registry
    N-->>X: Unused
    X->>N: Record nullifierHash
    X-->>C: Success (dataHash verified)

    Note over U,B: SUMMON — Token
    U->>C: Request redemption to recipient
    C->>X: Fetch Merkle proof for leafIndex
    X-->>C: Authentication path + current root
    C->>C: nullifier = Poseidon(nullifierSecret, leafIndex)
    C->>C: Generate Groth16 proof (private: secrets, amount, tokenId, path; public: root, nullifier, recipient, amount)
    C->>X: MsgSummon(proof, root, nullifierHash, recipient, amount)
    X->>V: Verify proof
    V-->>X: Valid
    X->>N: Check nullifierHash not in registry
    N-->>X: Unused
    X->>N: Record nullifierHash
    X->>B: Mint tokens to recipient
    B-->>X: Tokens created
    X-->>C: Success (tokens minted)
```

## Why Burn/Mint Is Superior to Deposit/Withdraw

Traditional privacy protocols (Tornado Cash, Railgun, etc.) use a **deposit/withdraw** model: tokens are deposited into a smart contract pool, and later withdrawn from that pool with a ZK proof. This creates a custodial intermediary — the pool contract — that holds all deposited funds.

Specter's **burn/mint** model eliminates the pool entirely. Tokens are destroyed on Vanish and created on Summon. There is no intermediate state where tokens exist in a contract.

| Property | Deposit/Withdraw (Pool) | Burn/Mint (Specter) |
|---|---|---|
| **Custodial risk** | Pool contract holds all funds | No pool — tokens do not exist between commit and reveal |
| **Regulatory surface** | Pool can be sanctioned, blocked, or frozen | No entity or contract to target — burn and mint are protocol operations |
| **Smart contract risk** | Pool contract is a high-value exploit target | No pool contract to exploit |
| **Frozen funds** | If pool is compromised or sanctioned, all deposited funds are at risk | Tokens do not exist between operations — nothing to freeze |
| **Supply integrity** | Total supply is unchanged (tokens are in the pool) | Total supply temporarily decreases on Vanish and restores on Summon |
| **Implementation** | Requires a custodial contract with deposit/withdraw logic | Integrated into the consensus layer — burn and mint are native operations |

### No Custodial Pool

In a pool-based system, every deposited token sits in a contract. That contract is a single point of failure. If the contract has a bug, an attacker can drain all deposits. If a government sanctions the contract address, all deposited funds are effectively frozen. If the contract is upgradeable, the upgrade authority can potentially steal funds.

Specter has no pool. After Vanish, the tokens do not exist anywhere — they have been burned by the consensus layer. After Summon, fresh tokens are minted by the consensus layer. The only entity that can burn or mint tokens is the protocol itself, governed by the validator set and the ZK verification logic.

### No Frozen Funds

When OFAC sanctioned the Tornado Cash contract addresses in August 2022, any tokens deposited in those contracts became effectively inaccessible through compliant front-ends and RPC providers. The tokens still existed on-chain but could not be withdrawn without interacting with a sanctioned address.

In Specter's burn/mint model, there is no contract address to sanction. The burn operation removes tokens from the sender's account via the consensus layer. The mint operation creates tokens in the recipient's account via the consensus layer. There is no intermediate address, no pool, and no contract. The regulatory surface is fundamentally different.

### Supply Accounting

In a pool model, the total token supply remains constant — tokens simply move from user accounts to the pool contract and back. In Specter's burn/mint model, the total supply temporarily decreases when tokens are Vanished and returns to its previous level when tokens are Summoned. This is by design: the commitment in the Merkle tree represents a claim on future minting, not a balance in a pool. The protocol ensures that total minting never exceeds total burning through the nullifier registry (each commitment can only be revealed once).

## The Generality Principle

Both flows — general data and token — share the same cryptographic foundation:

1. Poseidon commitment inserted into a Merkle tree
2. Groth16 proof of preimage knowledge and Merkle membership
3. Nullifier to prevent replay

The difference is what happens at the application layer:

- **General data**: The verified `dataHash` is returned or emitted
- **Tokens**: The `x/ghostmint` module burns on Vanish and mints on Summon

This means every improvement to the proof system, Merkle tree management, or nullifier registry benefits all data types simultaneously. A credential commitment and a token commitment use the same tree, the same verifier, and the same nullifier set. The protocol is general; the applications are specific.
