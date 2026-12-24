// Shared Montra Quantum Cat launch parameters. Nothing here broadcasts.
const fs = require("fs");
const path = require("path");
const solc = require("solc");

const CHAIN_ID = 99901;
const RPC = process.env.ELYSIUM_RPC || "https://rpc.montramarkets.xyz";
const REGISTRY = "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7";
const FACTORY = "0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15"; // verified via registry 25 Dec 2026
const TERMS = "0xc2085DbDFf6b356ed3ACDe98348cf76b5f7A4cC3";
const FIRST_BUY = 1000000000000000n; // 0.001 HYPE (confirm with EL before broadcast)
const TOKEN = {
  name: "Montra Quantum Cat",
  symbol: "MQC",
  description:
    "Montra Quantum Cat — launched by a contract that only acts on a post-quantum ML-DSA-44 signature, verified on Elysium itself before it called Montra.",
  twitter: "https://x.com/MQuantumCat_",
  website: "https://montra-quantum-cat.vercel.app/",
  logo: "ipfs://bafkreibpbg2fxmiebtq5cio3s3ylkckmyaaarwoynjwcrx6iufycagkw7u",
  metadataURI: "ipfs://bafkreidkwkxj5eujlexadwxtvnos7npqwqlkax5hbxlos6i7ddvxrmrlca",
  feeTier: 1, // 2% total fee pips 20000, verified in terms menu
  supply: "1000000000",
};

function compile(files) {
  const input = {
    language: "Solidity",
    sources: Object.fromEntries(files.map((f) => [f, { content: fs.readFileSync(f, "utf8") }])),
    settings: {
      optimizer: { enabled: true, runs: 1000000 }, viaIR: true, evmVersion: "osaka",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
    },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input), {
    import: (p) => {
      const cands = [p,
        path.join("node_modules/solidity-pqc/src", p),
        path.join("node_modules/solidity-pqc/lib/sstore2/contracts", p.replace(/^sstore2\//, "")),
        path.join("node_modules/solidity-pqc/lib/InterfaceVerifier/src", p.replace(/^InterfaceVerifier\//, ""))];
      for (const c of cands) if (fs.existsSync(c)) return { contents: fs.readFileSync(c, "utf8") };
      return { error: "not found: " + p };
    },
  }));
  const errs = (out.errors || []).filter((e) => e.severity === "error");
  if (errs.length) throw new Error(errs.map((e) => e.formattedMessage).join("\n"));
  return out.contracts;
}

function compileAll() {
  const c = compile([
    "node_modules/solidity-pqc/src/mldsa/MLDSA44Verifier.sol",
    "node_modules/solidity-pqc/src/mldsa/ZKNOX_dilithium.sol",
    "src/PQLauncher.sol",
  ]);
  return {
    kernel: c["node_modules/solidity-pqc/src/mldsa/ZKNOX_dilithium.sol"]["ZKNOX_dilithium"],
    verifier: c["node_modules/solidity-pqc/src/mldsa/MLDSA44Verifier.sol"]["MLDSA44Verifier"],
    launcher: c["src/PQLauncher.sol"]["PQLauncher"],
  };
}

function helperInit() {
  const runtime = fs.readFileSync("node_modules/solidity-pqc/helpers/f1600_170.hex", "utf8").trim();
  return "0x61" + (runtime.length / 2).toString(16).padStart(4, "0") + "8061000b5f395ff3" + runtime;
}

async function freshChoice() {
  const { createPublicClient, http, zeroAddress, zeroHash } = await import("viem");
  const chain = { id: CHAIN_ID, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
  const client = createPublicClient({ chain, transport: http(RPC) });
  const tAbi = JSON.parse(fs.readFileSync("abis/LaunchTerms.json"));
  const [epoch, menu] = await Promise.all([
    client.readContract({ address: TERMS, abi: tAbi, functionName: "EPOCH" }),
    client.readContract({ address: TERMS, abi: tAbi, functionName: "menuOf", args: [zeroAddress] }),
  ]);
  const [line, shape, , tiers, tierIds] = menu;
  const idx = tierIds.indexOf(TOKEN.feeTier);
  if (idx < 0) throw new Error("fee tier not offered");
  return {
    client,
    choice: { quote: zeroAddress, epoch: Number(epoch), shape: shape.shapeId, tier: TOKEN.feeTier, window: 0, openTick: line.openTick, slackTicks: 200, ext: zeroHash },
    totalFeePips: tiers[idx].totalFeePips,
  };
}

function launchParams(launcher, salt) {
  const { zeroHash } = require("viem");
  return {
    name: TOKEN.name, symbol: TOKEN.symbol, metadataURI: TOKEN.metadataURI,
    profile: {
      logo: TOKEN.logo, description: TOKEN.description,
      socials: { telegram: "", twitter: TOKEN.twitter, discord: "", website: TOKEN.website, extra: "" },
    },
    configId: 0n, supply: 0n, salt,
    feeRecipients: [launcher], feeShares: [10000],
    firstBuyAmount: FIRST_BUY, firstBuyMinOut: 0n,
    permit: { deadline: 0n, v: 0, r: zeroHash, s: zeroHash },
  };
}

module.exports = { CHAIN_ID, RPC, REGISTRY, FACTORY, TERMS, FIRST_BUY, TOKEN, compileAll, helperInit, freshChoice, launchParams };
