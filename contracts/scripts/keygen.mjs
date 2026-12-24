// Generate the real ML-DSA-44 keypair for Montra Quantum Cat.
// Secret key ONLY to a local 0600 file. Never paste in chat, never commit.
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { randomBytes } from "crypto";
import fs from "fs";
const out = process.argv[2] || "mldsa44-secret-key.hex";
if (fs.existsSync(out)) { console.error("refusing to overwrite", out); process.exit(1); }
const { publicKey, secretKey } = ml_dsa44.keygen(randomBytes(32));
fs.writeFileSync(out, Buffer.from(secretKey).toString("hex") + "\n", { mode: 0o600 });
fs.writeFileSync("mldsa44-public-key.hex", Buffer.from(publicKey).toString("hex") + "\n");
console.log("secret key written to", out, "(mode 0600) — back it up offline, never share");
console.log("public key (1312 bytes) written to mldsa44-public-key.hex");
