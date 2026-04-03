import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  whitepaper: [
    {
      type: 'doc',
      id: 'index',
      label: 'Overview',
    },
    {
      type: 'category',
      label: 'I. The Problem',
      items: [
        'problem/data-on-chain',
        'problem/current-solutions',
      ],
    },
    {
      type: 'category',
      label: 'II. Protocol Overview',
      items: [
        'protocol/overview',
        'protocol/commit-reveal',
        'protocol/data-types',
      ],
    },
    {
      type: 'category',
      label: 'III. Architecture',
      items: [
        'architecture/overview',
        'architecture/cosmos-sdk',
        'architecture/evm-compatibility',
        'architecture/ghostmint-precompile',
      ],
    },
    {
      type: 'category',
      label: 'IV. Data Commitments',
      items: [
        'commitments/poseidon-hashing',
        'commitments/commitment-structure',
        'commitments/merkle-trees',
        'commitments/nullifiers',
      ],
    },
    {
      type: 'category',
      label: 'V. Zero-Knowledge Proofs',
      items: [
        'zk-proofs/overview',
        'zk-proofs/groth16-bn254',
        'zk-proofs/redemption-circuit',
        'zk-proofs/access-proof-circuit',
        'zk-proofs/trusted-setup',
      ],
    },
    {
      type: 'category',
      label: 'VI. Phantom Keys',
      items: [
        'phantom-keys/overview',
        'phantom-keys/standard-keys',
        'phantom-keys/open-ghost',
      ],
    },
    {
      type: 'category',
      label: 'VII. Phantom Identity',
      items: [
        'phantom-identity/overview',
        'phantom-identity/how-it-works',
        'phantom-identity/split-key-architecture',
        'phantom-identity/vs-phantom-keys',
      ],
    },
    {
      type: 'category',
      label: 'VIII. Persistent Access',
      items: [
        'persistent-access/access-proofs',
        'persistent-access/bearer-formats',
        'persistent-access/encryption',
      ],
    },
    {
      type: 'category',
      label: 'IX. Policy System',
      items: [
        'policies/overview',
        'policies/circuit-binding',
        'policies/timelock-expiry',
        'policies/destination-restriction',
        'policies/threshold-witness',
      ],
    },
    {
      type: 'category',
      label: 'X. GHOST Token',
      items: [
        'ghost-token/overview',
        'ghost-token/supply-mechanics',
        'ghost-token/mint-burn-flow',
        'ghost-token/governance',
      ],
    },
    {
      type: 'category',
      label: 'XI. Scaling',
      items: [
        'scaling/overview',
        'scaling/batch-operations',
        'scaling/session-vaults',
        'scaling/sharded-trees',
      ],
    },
    {
      type: 'category',
      label: 'XII. Infrastructure',
      items: [
        'infrastructure/relayer-network',
        'infrastructure/stealth-addresses',
        'infrastructure/cross-chain',
      ],
    },
    {
      type: 'category',
      label: 'XIII. Security',
      items: [
        'security/threat-model',
        'security/cryptographic-assumptions',
        'security/audits',
      ],
    },
    {
      type: 'category',
      label: 'XIV. Roadmap',
      items: [
        'roadmap/phases',
        'roadmap/research',
      ],
    },
    'glossary',
    'references',
  ],
};

export default sidebars;
