---
sidebar_position: 3
title: "Mint & Burn Flow"
---

# Mint & Burn Flow

The private GHOST token transfer lifecycle is a burn-on-commit, mint-on-reveal cycle. Real tokens are destroyed when a commitment is created and recreated when a commitment is revealed. This page documents the complete flow through every layer of the stack.

## Complete Lifecycle

```mermaid
sequenceDiagram
    participant User as User
    participant Vault as CommitRevealVault
    participant NAH as NativeAssetHandler
    participant Pre as ghostmint precompile<br/>(0x0808)
    participant Bank as x/bank module
    participant Tree as CommitmentTree

    Note over User,Tree: === VANISH (Commit) ===

    User->>Vault: commitNative{value: amount}(commitment, quantumCommitment)
    Vault->>NAH: burnNativeFrom{value: amount}(user, amount)
    NAH->>Pre: burnNativeFrom(user, amount)
    Pre->>Bank: SendCoinsFromAccountToModule(precompile, ghostmint, amount)
    Bank->>Bank: BurnCoins(ghostmint, amount)
    Pre->>Pre: Update totalBurned in KVStore
    NAH-->>Vault: success
    Vault->>Tree: recordCommitment(commitment)
    Tree-->>Vault: leafIndex
    Vault-->>User: Committed (event emitted)

    Note over User,Tree: Tokens are DESTROYED. Only the<br/>commitment hash exists on-chain.<br/>Time passes...

    Note over User,Tree: === SUMMON (Reveal) ===

    User->>User: Generate Groth16 ZK proof off-chain
    User->>Vault: reveal(token, proof, publicInputs, policyParams)
    Vault->>Vault: Verify Merkle root is known
    Vault->>Vault: Verify nullifier is unspent
    Vault->>Vault: Verify Groth16 proof
    Vault->>Vault: Enforce policy (if policyId != 0)
    Vault->>Vault: Record nullifier as spent
    Vault->>NAH: mintNativeTo(recipient, amount)
    NAH->>Pre: mintNativeTo(recipient, amount)
    Pre->>Pre: Check netSupply + amount <= MaxMintSupply
    Pre->>Bank: MintCoins(ghostmint, amount)
    Bank->>Bank: Create fresh aghost tokens
    Pre->>Bank: SendCoinsFromModuleToAccount(ghostmint, recipient, amount)
    Pre->>Pre: Update totalMinted in KVStore
    NAH-->>Vault: success
    Vault-->>User: Revealed (event emitted, recipient receives GHOST)
```

## Vanish (Commit) -- Step by Step

### 1. User Prepares Commitment

Off-chain, the user generates:
- A random `secret` (254-bit)
- A random `nullifierSecret` (254-bit)
- A random `blinding` factor (254-bit)
- The `tokenId` = `Poseidon2(tokenAddress, 0)` (for native GHOST, `tokenAddress = address(0)`)
- The `amount` in aghost
- Optional `policyId` and `policyParamsHash`

The user computes the commitment:

```
commitment = Poseidon7(secret, nullifierSecret, tokenId, amount, blinding, policyId, policyParamsHash)
```

### 2. User Calls CommitRevealVault

The user sends a transaction to `commitNative()` (or `commitNativeWithPolicy()` if a policy is attached), sending the GHOST amount as `msg.value`:

```solidity
vault.commitNative{value: 1 ether}(commitment, quantumCommitment);
```

### 3. Vault Burns Tokens

The vault calls `NativeAssetHandler.burnNativeFrom{value: msg.value}(msg.sender, msg.value)`. The NativeAssetHandler forwards this to the ghostmint precompile, which:

1. Verifies the caller is the authorized NativeAssetHandler
2. Calls `x/bank.SendCoinsFromAccountToModule()` to move tokens from the precompile address to the ghostmint module account
3. Calls `x/bank.BurnCoins()` to destroy the tokens from total supply
4. Increments `totalBurned` in the KVStore

After this step, the GHOST tokens no longer exist. The total supply of `aghost` has decreased by the committed amount.

### 4. Vault Records Commitment

The vault calls `commitmentTree.recordCommitment(commitment)`, which stores the commitment hash as a leaf in the Merkle tree. A root operator later includes this leaf in the computed Merkle root.

### 5. State After Commit

| What Happened | Where |
|--------------|-------|
| GHOST tokens destroyed | `x/bank` total supply decreased |
| Commitment hash stored | CommitmentTree leaf array |
| Depositor recorded | `commitmentDepositors[commitment] = msg.sender` |
| Native committed total updated | `_totalNativeCommitted += msg.value` |
| Event emitted | `Committed(token, depositor, commitment, amount, leafIndex)` |

The tokens are gone. The only record that anything was committed is the commitment hash -- a single 254-bit field element that reveals nothing about the sender, amount, recipient, or policy.

## Summon (Reveal) -- Step by Step

### 1. User Generates ZK Proof

Off-chain, the user uses the Groth16 prover with the redemption circuit to generate a proof that:

- They know the preimage of a commitment (`secret`, `nullifierSecret`, `tokenId`, `amount`, `blinding`, `policyId`, `policyParamsHash`)
- That commitment exists as a leaf in the Merkle tree (valid Merkle path to a known root)
- The nullifier is correctly derived: `nullifier = Poseidon2(nullifierSecret, leafIndex)`
- The `amount`, `recipient`, `tokenId`, `policyId`, and `policyParamsHash` match what is encoded in the commitment

The proof is a compact Groth16 proof (~256 bytes) with 8 public inputs.

### 2. User Calls CommitRevealVault

```solidity
vault.reveal(token, proof, publicInputs, commitment, quantumProof, changeQuantumCommitment, policyParams);
```

### 3. Vault Verifies the Proof

The vault performs these checks in sequence:

1. **Public input count:** Exactly 8 public inputs required
2. **Token ID match:** `publicInputs[5]` must match the expected token ID for the specified token
3. **Merkle root validity:** `publicInputs[0]` must be a known root in the CommitmentTree
4. **Nullifier unspent:** `publicInputs[1]` must not exist in the NullifierRegistry
5. **Groth16 verification:** The proof must verify against the first 6 public inputs via the ProofVerifier contract

### 4. Vault Enforces Policy

If `publicInputs[6] != 0` (policy is present):

1. Compute `keccak256(policyParams) % BN254_SCALAR_FIELD`
2. Verify it matches `publicInputs[7]`
3. Verify the policy address has deployed code
4. Call `policy.validate()` via `staticcall` with 100K gas
5. Require the policy returns `true`

### 5. Vault Records Nullifier

The nullifier (`publicInputs[1]`) is recorded in the NullifierRegistry. This prevents the same commitment from being revealed twice.

### 6. Vault Mints Tokens

The vault calls `NativeAssetHandler.mintNativeTo(recipient, amount)`. The NativeAssetHandler forwards this to the ghostmint precompile, which:

1. Verifies the caller is the authorized NativeAssetHandler
2. Checks `netSupply + amount <= MaxMintSupply`
3. Calls `x/bank.MintCoins()` to create fresh tokens in the ghostmint module account
4. Calls `x/bank.SendCoinsFromModuleToAccount()` to send tokens to the recipient
5. Increments `totalMinted` in the KVStore

### 7. State After Reveal

| What Happened | Where |
|--------------|-------|
| GHOST tokens created | `x/bank` total supply increased |
| Nullifier recorded | NullifierRegistry (prevents double-reveal) |
| Recipient received GHOST | Recipient's account balance |
| Event emitted | `Revealed(token, recipient, nullifier, amount)` |

## Virtual Tokens

The key insight of this design is that tokens in the Merkle tree are **virtual**. Between commit and reveal, the tokens do not exist as a balance held by any account or contract. They exist only as Poseidon commitment hashes -- mathematical objects with no corresponding token balance.

```mermaid
stateDiagram-v2
    [*] --> Real: GHOST tokens in user's account
    Real --> Burned: Vanish (commit) -- tokens destroyed
    Burned --> Virtual: Commitment hash in Merkle tree<br/>(no token balance exists anywhere)
    Virtual --> Minted: Summon (reveal) -- tokens created
    Minted --> Real: Fresh GHOST in recipient's account
```

This has a critical consequence: **there is no custodial pool**. Unlike pool-based privacy protocols (e.g., Tornado Cash) where tokens are deposited into a contract, the Specter protocol holds zero token balance. There is no contract that can be:

- **Frozen** by a regulator (no funds to freeze)
- **Sanctioned** as a custodian (no custody occurs)
- **Drained** by an exploit (no balance to drain)

The total supply of GHOST decreases when commitments are made and increases when commitments are revealed. The conservation invariant (`totalRevealed <= totalCommitted` per token) ensures that reveals never exceed commits.

## Partial Reveals and Change Commitments

The redemption circuit supports **partial reveals**. If a user committed 100 GHOST but wants to reveal only 60, the remaining 40 are automatically committed as a new "change commitment" in the same transaction:

1. Reveal 60 GHOST to the recipient (fresh tokens minted)
2. Create a new commitment for the remaining 40 GHOST (recorded in the tree)
3. The original commitment's nullifier is spent (preventing re-use)
4. The change commitment gets its own new phantom key

The `changeCommitment` is `publicInputs[4]`. If it is non-zero, the vault records it as a new leaf in the Merkle tree. This enables exact-amount transfers without requiring the committed amount to match the transfer amount.

## Solvency Invariant

At the smart contract level, the vault tracks:

```
totalRevealed[token] <= totalCommitted[token]
```

This ensures the vault never mints more tokens than were burned. Combined with the consensus-level supply invariant (checked every block), this provides two independent layers of supply conservation enforcement.
