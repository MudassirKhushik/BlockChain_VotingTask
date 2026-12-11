// Overwritten by scripts/deploy.js. Paste your contract address here if you deploy another way.
const cfg = { address: "", chainId: 31337, network: "localhost" };
if (typeof window !== "undefined") window.ELECTION_CONFIG = cfg;
if (typeof module !== "undefined") module.exports = cfg;
