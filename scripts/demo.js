// Optional: fills a freshly deployed election with demo data so the
// frontend has something to show. Run AFTER deploy.js.
//   npx hardhat run scripts/demo.js --network localhost
const { ethers } = require("hardhat");
const cfg = require("../frontend/config.js");

async function main() {
  const [admin, a, b, c, d] = await ethers.getSigners();
  const election = await ethers.getContractAt("Election", cfg.address, admin);
  await (await election.addCandidate("Candidate A")).wait();
  await (await election.addCandidate("Candidate B")).wait();
  await (await election.whitelistVoters([a.address, b.address, c.address, d.address])).wait();
  console.log("Demo data added: 2 candidates, 4 whitelisted voters (Hardhat accounts #1 to #4).");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
