# Montra Quantum Cat $MQC — Quantum contracts (Elysium)

Post-quantum launch proof on Elysium (99901), same pattern as Base Quantum
Dog: a PQLauncher contract that only acts on an ML-DSA-44 (FIPS 204)
signature, verified on-chain before it calls the Montra LaunchFactory
(`launchWith`). No owner, no admin, no upgrade. Creator + fee recipient
(100%) = the launcher; fees/tokens afterwards move only via
`execute(...)` with a fresh ML-DSA-44 signature.

## Token parameters (filled, never empty)

- Name / symbol: Montra Quantum Cat / MQC (checked free on Montra 25 Dec 2026)
- Description: "Montra Quantum Cat — launched by a contract that only acts
  on a post-quantum ML-DSA-44 signature, verified on Elysium itself before
  it called Montra."
- Twitter: https://x.com/MQuantumCat_
- Website: https://montra-quantum-cat.vercel.app/
- Logo: ipfs://bafkreibpbg2fxmiebtq5cio3s3ylkckmyaaarwoynjwcrx6iufycagkw7u
- Metadata: ipfs://bafkreidkwkxj5eujlexadwxtvnos7npqwqlkax5hbxlos6i7ddvxrmrlca
- Pair HYPE, fee tier 1 (2%), supply 1B, first buy 0.001 HYPE
  (confirm amount with EL before broadcast)

## Verified by fork simulation (25 Dec 2026, Elysium fork)

`FORK_ELYSIUM=1 npx hardhat run scripts/simulate-fork.cjs` — full stack
deployed on the fork, real `launchWith` calldata signed with a throwaway
ML-DSA-44 key, launch executed: token created (Montra Quantum Cat / MQC,
~1B supply), first-buy tokens landed in the launcher, `isValidPQSignature`
true, bit-flipped signature rejected. Gas: deploy 20,249,113 + launch
2,119,469 = 22,368,582 total (~0.0224 HYPE at ~1 gwei + 0.001 first buy;
prepare ≥0.03 HYPE).

## Deploy (mainnet, only after EL confirms wallet + budget)

1. ML-DSA-44 keypair already generated: secret only in local
   `mldsa44-secret-key.hex` (0600, gitignored) — back it up offline, never
   paste in chat. Losing it locks launcher fees/tokens forever.
2. `SENDER=0x<EL Elysium wallet> node scripts/build-deploy-package.cjs`
   — builds the exact 5-tx package + `sign.html` (nothing broadcast).
   Rebuild if the sender nonce changes or the 7-day signature deadline
   passes; choice openTick is re-read fresh at build time.
3. EL opens `sign.html` in the browser holding that wallet (not the Muse
   panel), Connect, Sign & send steps 1–5 in order, no other tx from that
   wallet in between.
4. Verify on-chain, then put CA + digest + public key hash on the website;
   browser + on-chain checks become real VALID.

## Honest limits

- solidity-pqc / ZKNox verifier is unaudited research code — do not park
  large funds in the launcher.
- Elysium txs are still ECDSA-signed by the sending wallet; the PQ key
  decides *what* happens, the wallet only delivers it.
