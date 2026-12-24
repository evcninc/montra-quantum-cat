require("@nomicfoundation/hardhat-ethers");
module.exports={solidity:{version:"0.8.30",settings:{optimizer:{enabled:true,runs:1000000},viaIR:true,evmVersion:"osaka"}},
paths:{sources:"./src",tests:"./test",cache:"./cache",artifacts:"./artifacts"},
networks:{hardhat:process.env.FORK_ELYSIUM?{forking:{url:process.env.ELYSIUM_RPC||"https://rpc.montramarkets.xyz"},chainId:99901}:{chainId:99901}}};
