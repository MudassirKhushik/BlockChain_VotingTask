<<<<<<< HEAD
# Class Election: On-Chain Voting (Solidity + Hardhat)

A class representative election as a smart contract, with Hardhat tests and a small MetaMask web page.

## Lifecycle

`Registration -> Voting -> Ended`

| Phase | What happens |
|-------|--------------|
| Registration | Admin adds candidates and whitelists voters |
| Voting | Whitelisted voters vote exactly once, until the deadline |
| Ended | Results are final; `winner()` returns the winner or all tied candidates |

## Contract rules (contracts/Election.sol)

- Only the admin (the deployer) can add candidates, whitelist voters, start voting and end the election.
- Voting needs at least 2 candidates and a duration above 0.
- A vote reverts if: the phase is wrong (`Wrong phase`), the deadline has passed (`Voting deadline passed`), the voter is not whitelisted (`Not whitelisted`), the voter already voted (`Already voted`), or the candidate id does not exist (`Invalid candidate`).
- `winner()` works only after the election has ended. It returns every candidate sharing the top score, so a tie has more than one id.

## Project structure

```
contracts/Election.sol   smart contract
test/Election.test.js    16 Hardhat tests (all required reverts + tie)
scripts/deploy.js        deploys and writes frontend/config.js
scripts/demo.js          optional demo data (2 candidates, 4 voters)
frontend/                index.html, style.css, app.js, config.js (MetaMask + ethers v6)
hardhat.config.js        Solidity 0.8.24
package.json
```

## Setup

```bash
npm install
npx hardhat compile
npx hardhat test
```

## Tests

| Test | What it proves |
|------|----------------|
| Admin-only functions | Non-admins cannot add candidates, whitelist voters or start voting |
| Fewer than 2 candidates | `startVoting` reverts |
| Deadline is set | `votingDeadline = start time + duration` |
| Double vote | Second vote reverts with `Already voted` |
| Non-whitelisted voter | Reverts with `Not whitelisted` |
| Wrong phase | Voting before start or after end reverts with `Wrong phase` |
| After the deadline | Reverts with `Voting deadline passed` (chain clock moved forward) |
| Invalid candidate id | Reverts with `Invalid candidate` |
| winner() | Single winner, tie returns both candidates, and it cannot be called before the end |

## Running the web page (optional)

```bash
npx hardhat node                                         # terminal 1 (local chain, chain id 31337)
npm run deploy:local                                     # terminal 2 (writes frontend/config.js)
npm run demo:local                                       # optional demo data
npm run frontend                                         # serves http://localhost:8080
```

In MetaMask, import one of the private keys printed by `hardhat node` (account #0 is the admin; #1 to #4 are the demo voters). Open the page, click **Connect MetaMask**, then **Load**. Use a test account only, never a real wallet.

The page shows the phase, deadline countdown and live tally, lets whitelisted voters vote, shows the result (including ties), and gives the admin forms for each phase.
=======
# BlockChain_VotingTask
This is a blockChain based Voting Project
>>>>>>> 03e03e0f7e849140bbf5e21dd9e33ff38c985750
