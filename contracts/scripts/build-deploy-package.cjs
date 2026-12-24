// Build the exact 5-transaction Elysium deploy package for Montra Quantum
// Cat $MQC. Usage: SENDER=0x... node scripts/build-deploy-package.cjs
// Reads the ML-DSA-44 secret key from the local 0600 file ONLY to sign the
// launch digest; the secret never enters the package or sign page.
// Nothing is broadcast by this script.
const fs = require("fs");
const crypto = require("crypto");
const { ethers } = require("ethers");
const { CHAIN_ID, RPC, FACTORY, TERMS, FIRST_BUY, TOKEN, compileAll, helperInit, freshChoice, launchParams } = require("./common.cjs");

const SENDER = process.env.SENDER;
if (!SENDER || !ethers.isAddress(SENDER)) { console.error("Set SENDER=0x... (EL Elysium wallet)"); process.exit(1); }
const GAS = [6_100_000, 5_500_000, 1_900_000, 11_000_000, 2_600_000];
const LABELS = [
  "Deploy Keccak helper",
  "Deploy ZKNOX_dilithium kernel",
  "Deploy MLDSA44Verifier",
  "Deploy PQLauncher (registers ML-DSA-44 public key)",
  "Launch Montra Quantum Cat $MQC via Montra (PQ-signed, 0.001 HYPE first buy)",
];

async function main() {
  const { ml_dsa44 } = await import("@noble/post-quantum/ml-dsa.js");
  const { encodeFunctionData } = await import("viem");
  const provider = new ethers.JsonRpcProvider(RPC);
  const net = await provider.getNetwork();
  if (net.chainId !== BigInt(CHAIN_ID)) throw new Error("not Elysium mainnet");
  const nonce = await provider.getTransactionCount(SENDER);
  const balance = await provider.getBalance(SENDER);
  const fee = await provider.getFeeData();
  console.log("sender", SENDER, "nonce", nonce, "balance", ethers.formatEther(balance), "HYPE");
  console.log("gasPrice gwei", fee.gasPrice ? Number(fee.gasPrice) / 1e9 : null);

  const publicKey = ethers.getBytes("0x" + fs.readFileSync("mldsa44-public-key.hex", "utf8").trim());
  if (publicKey.length !== 1312) throw new Error("public key must be 1312 bytes");
  const secretKey = ethers.getBytes("0x" + fs.readFileSync("mldsa44-secret-key.hex", "utf8").trim());

  const art = compileAll();
  const deployData = async (a, args) =>
    (await new ethers.ContractFactory(a.abi, "0x" + a.evm.bytecode.object).getDeployTransaction(...args)).data;
  const addr = (i) => ethers.getCreateAddress({ from: SENDER, nonce: nonce + i });
  const [helper, kernel, verifier, launcher] = [addr(0), addr(1), addr(2), addr(3)];
  console.log("predicted helper", helper, "\nkernel", kernel, "\nverifier", verifier, "\nlauncher", launcher);

  const { choice, totalFeePips } = await freshChoice();
  const salt = process.env.SALT || "0x" + crypto.randomBytes(32).toString("hex");
  const params = launchParams(launcher, salt);
  const fAbi = JSON.parse(fs.readFileSync("abis/LaunchFactory.json"));
  const launchCalldata = encodeFunctionData({ abi: fAbi, functionName: "launchWith", args: [params, choice] });
  const terms = new ethers.Contract(TERMS, ["function predictToken(address,bytes32,uint8) view returns (address)"], provider);
  const predictedToken = await terms.predictToken(launcher, salt, choice.shape);
  console.log("choice", JSON.stringify(choice), "totalFeePips", totalFeePips);
  console.log("profile", JSON.stringify(params.profile));
  console.log("predicted token", predictedToken, "firstBuy wei", FIRST_BUY.toString());

  const deadline = Math.floor(Date.now() / 1000) + 7 * 86400;
  const digest = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "address", "bytes32", "uint256", "uint256", "uint256"],
    [CHAIN_ID, launcher, FACTORY, ethers.keccak256(launchCalldata), FIRST_BUY, deadline, 0]));
  const signature = ml_dsa44.sign(ethers.getBytes(digest), secretKey);
  if (!ml_dsa44.verify(signature, ethers.getBytes(digest), publicKey)) throw new Error("local signature verify failed");
  console.log("digest", digest, "publicKeyHash", ethers.keccak256(publicKey), "deadline", new Date(deadline * 1000).toISOString());

  const iface = new ethers.Interface(art.launcher.abi);
  const datas = [
    helperInit(),
    await deployData(art.kernel, [helper]),
    await deployData(art.verifier, [kernel]),
    await deployData(art.launcher, [verifier, FACTORY, publicKey]),
    iface.encodeFunctionData("launch", [launchCalldata, FIRST_BUY, deadline, signature]),
  ];
  const tos = [null, null, null, null, launcher];
  const maxFee = 2_000_000_000n; // 2 gwei cap; measured gas price ~1 gwei
  const txs = datas.map((data, i) => ({
    step: i + 1, label: LABELS[i], nonce: nonce + i, to: tos[i],
    value: (i === 4 ? FIRST_BUY : 0n).toString(), data, gasLimit: GAS[i],
    expectedAddress: i < 4 ? addr(i) : null,
  }));
  const ceiling = GAS.reduce((a, g) => a + BigInt(g), 0n) * maxFee + FIRST_BUY;
  console.log("worst-case ceiling HYPE", ethers.formatEther(ceiling), "balance covers:", balance >= ceiling);

  const pkg = {
    chainId: CHAIN_ID, sender: SENDER, startNonce: nonce, balanceWei: balance.toString(),
    helper, kernel, verifier, launcher, factory: FACTORY, predictedToken, salt,
    publicKeyHash: ethers.keccak256(publicKey), digest, deadline,
    token: { ...TOKEN, firstBuyWei: FIRST_BUY.toString(), choice, totalFeePips },
    estimate: { ceilingWei: ceiling.toString(), maxFeePerGasWei: maxFee.toString() },
    txs,
  };
  fs.writeFileSync("deploy-package.json", JSON.stringify(pkg, null, 2));
  fs.writeFileSync("sign.html", fs.readFileSync("scripts/sign-template.html", "utf8").replace("__PACKAGE_JSON__", JSON.stringify(pkg)));
  console.log("wrote deploy-package.json + sign.html (no secret inside; nothing broadcast)");
}
main().catch((e) => { console.error(e); process.exit(1); });
