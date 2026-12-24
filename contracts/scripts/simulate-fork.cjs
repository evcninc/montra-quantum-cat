// Fork simulation on Elysium mainnet state (local fork only — nothing is
// broadcast, throwaway ML-DSA-44 test key). Deploys helper/kernel/verifier/
// PQLauncher on the fork, builds real Montra launchWith calldata with
// description + Twitter + website filled, signs the digest, executes
// launch() with a 0.001 HYPE first buy, and verifies the created token.
const hre = require("hardhat");
const fs = require("fs");
const crypto = require("crypto");
const { FACTORY, TERMS, FIRST_BUY, TOKEN, compileAll, helperInit, freshChoice, launchParams } = require("./common.cjs");

async function deploy(signer, artifact, args = []) {
  const f = new hre.ethers.ContractFactory(artifact.abi, "0x" + artifact.evm.bytecode.object, signer);
  const c = await f.deploy(...args);
  const rc = await c.deploymentTransaction().wait();
  return { contract: c, gas: rc.gasUsed, address: await c.getAddress() };
}

async function main() {
  const { ml_dsa44 } = await import("@noble/post-quantum/ml-dsa.js");
  const { encodeFunctionData } = await import("viem");
  const [signer] = await hre.ethers.getSigners();
  console.log("fork chainId:", (await hre.ethers.provider.getNetwork()).chainId.toString());
  console.log("fork block:", await hre.ethers.provider.getBlockNumber());

  const art = compileAll();
  const helperRc = await (await signer.sendTransaction({ data: helperInit() })).wait();
  const kernel = await deploy(signer, art.kernel, [helperRc.contractAddress]);
  const verifier = await deploy(signer, art.verifier, [kernel.address]);
  const { publicKey, secretKey } = ml_dsa44.keygen(new Uint8Array(32).fill(11));
  const launcher = await deploy(signer, art.launcher, [verifier.address, FACTORY, publicKey]);
  console.log("helper:", helperRc.contractAddress, "kernel:", kernel.address);
  console.log("verifier:", verifier.address, "launcher (fork):", launcher.address);

  const { choice, totalFeePips } = await freshChoice();
  console.log("choice:", JSON.stringify(choice), "totalFeePips:", totalFeePips);
  const salt = "0x" + crypto.randomBytes(32).toString("hex");
  const params = launchParams(launcher.address, salt);
  console.log("params profile:", JSON.stringify(params.profile));
  console.log("firstBuy wei:", params.firstBuyAmount.toString(), "feeRecipients:", params.feeRecipients, params.feeShares);
  const fAbi = JSON.parse(fs.readFileSync("abis/LaunchFactory.json"));
  const calldata = encodeFunctionData({ abi: fAbi, functionName: "launchWith", args: [params, choice] });
  console.log("launchWith calldata bytes:", (calldata.length - 2) / 2);

  const terms = new hre.ethers.Contract(TERMS, ["function predictToken(address,bytes32,uint8) view returns (address)"], hre.ethers.provider);
  const predicted = await terms.predictToken(launcher.address, salt, choice.shape);
  console.log("predicted token:", predicted);

  const L = launcher.contract;
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const digest = await L.digestFor(FACTORY, calldata, FIRST_BUY, deadline, 0);
  const signature = ml_dsa44.sign(hre.ethers.getBytes(digest), secretKey);
  console.log("digest:", digest, "isValid:", await L.isValidPQSignature(digest, signature));
  const bad = Uint8Array.from(signature); bad[10] ^= 1;
  console.log("bit-flipped signature valid (must be false):", await L.isValidPQSignature(digest, bad));

  const rc = await (await L.launch(calldata, FIRST_BUY, deadline, signature, { value: FIRST_BUY })).wait();
  console.log("FORK LAUNCH OK, gas:", rc.gasUsed.toString(), "logs:", rc.logs.length, "launched:", await L.launched());

  const erc20 = new hre.ethers.Contract(predicted, [
    "function name() view returns (string)", "function symbol() view returns (string)",
    "function totalSupply() view returns (uint256)", "function balanceOf(address) view returns (uint256)",
  ], hre.ethers.provider);
  console.log("token name/symbol:", await erc20.name(), await erc20.symbol());
  console.log("totalSupply:", (await erc20.totalSupply()).toString());
  console.log("launcher token balance (first buy):", (await erc20.balanceOf(launcher.address)).toString());

  const deployGas = helperRc.gasUsed + kernel.gas + verifier.gas + launcher.gas;
  console.log("deploy gas:", deployGas.toString(), "launch gas:", rc.gasUsed.toString(), "total:", (deployGas + rc.gasUsed).toString());
}
main().catch((e) => { console.error(e); process.exit(1); });
