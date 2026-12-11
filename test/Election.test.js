const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

const Phase = { Registration: 0, Voting: 1, Ended: 2 };
const DURATION = 60 * 60; // voting stays open for 1 hour

// ---------------------------------------------------------------------
// Fixtures: reusable starting states (Hardhat snapshots/reverts between tests)
// ---------------------------------------------------------------------

/// State 1: contract deployed, 2 candidates, 4 whitelisted voters, still in Registration.
async function registrationFixture() {
  const [admin, alice, bob, carol, dave, outsider] = await ethers.getSigners();

  const Election = await ethers.getContractFactory("Election");
  const election = await Election.deploy();
  await election.waitForDeployment();

  await election.addCandidate("Candidate A"); // id 0
  await election.addCandidate("Candidate B"); // id 1
  await election.whitelistVoters([alice.address, bob.address, carol.address, dave.address]);

  return { election, admin, alice, bob, carol, dave, outsider };
}

/// State 2: same as above but voting has been opened.
async function votingFixture() {
  const f = await registrationFixture();
  await f.election.startVoting(DURATION);
  return f;
}

describe("Election", function () {
  // -------------------------------------------------------------------
  // Basic setup / access control
  // -------------------------------------------------------------------
  describe("Registration phase", function () {
    it("sets deployer as admin and starts in Registration", async function () {
      const { election, admin } = await loadFixture(registrationFixture);
      expect(await election.admin()).to.equal(admin.address);
      expect(await election.phase()).to.equal(Phase.Registration);
    });

    it("lets only the admin add candidates", async function () {
      const { election, alice } = await loadFixture(registrationFixture);
      await expect(election.connect(alice).addCandidate("Hacker"))
        .to.be.revertedWith("Only admin");
    });

    it("lets only the admin whitelist voters", async function () {
      const { election, alice, outsider } = await loadFixture(registrationFixture);
      await expect(election.connect(alice).whitelistVoters([outsider.address]))
        .to.be.revertedWith("Only admin");
    });

    it("lets only the admin start voting", async function () {
      const { election, alice } = await loadFixture(registrationFixture);
      await expect(election.connect(alice).startVoting(DURATION))
        .to.be.revertedWith("Only admin");
    });

    it("refuses to start voting with fewer than 2 candidates", async function () {
      const Election = await ethers.getContractFactory("Election");
      const election = await Election.deploy();
      await election.addCandidate("Only One");
      await expect(election.startVoting(DURATION))
        .to.be.revertedWith("Need at least 2 candidates");
    });

    it("sets the deadline when voting opens", async function () {
      const { election } = await loadFixture(registrationFixture);
      await election.startVoting(DURATION);
      const now = await time.latest();
      expect(await election.phase()).to.equal(Phase.Voting);
      expect(await election.votingDeadline()).to.equal(now + DURATION);
    });

    it("cannot add candidates once voting has started", async function () {
      const { election } = await loadFixture(votingFixture);
      await expect(election.addCandidate("Late Entry"))
        .to.be.revertedWith("Wrong phase");
    });
  });

  // -------------------------------------------------------------------
  // Voting: happy path
  // -------------------------------------------------------------------
  describe("Voting (happy path)", function () {
    it("updates the tally and emits Voted", async function () {
      const { election, alice } = await loadFixture(votingFixture);

      await expect(election.connect(alice).vote(1))
        .to.emit(election, "Voted")
        .withArgs(alice.address, 1);

      const [, votesForB] = await election.candidates(1);
      expect(votesForB).to.equal(1n);
      expect(await election.hasVoted(alice.address)).to.equal(true);
    });
  });

  // -------------------------------------------------------------------
  // REQUIRED REVERT TESTS (from the task's deliverables)
  // -------------------------------------------------------------------
  describe("Required reverts", function () {
    it("1) double vote reverts", async function () {
      const { election, alice } = await loadFixture(votingFixture);
      await election.connect(alice).vote(0);
      await expect(election.connect(alice).vote(1))   // even for a different candidate
        .to.be.revertedWith("Already voted");
    });

    it("2) non-whitelisted voter reverts", async function () {
      const { election, outsider } = await loadFixture(votingFixture);
      await expect(election.connect(outsider).vote(0))
        .to.be.revertedWith("Not whitelisted");
    });

    it("3) vote in the wrong phase reverts (Registration and Ended)", async function () {
      // Too early: still Registration
      const reg = await loadFixture(registrationFixture);
      await expect(reg.election.connect(reg.alice).vote(0))
        .to.be.revertedWith("Wrong phase");

      // Too late: admin has ended the election
      const { election, alice } = await loadFixture(votingFixture);
      await election.endElection();
      await expect(election.connect(alice).vote(0))
        .to.be.revertedWith("Wrong phase");
    });

    it("4) vote after the deadline reverts", async function () {
      const { election, alice } = await loadFixture(votingFixture);

      // Jump the chain clock past the deadline. Phase is STILL "Voting",
      // so this proves the timestamp check works on its own.
      await time.increase(DURATION + 1);

      await expect(election.connect(alice).vote(0))
        .to.be.revertedWith("Voting deadline passed");
    });

    it("rejects an invalid candidate id", async function () {
      const { election, alice } = await loadFixture(votingFixture);
      await expect(election.connect(alice).vote(99))
        .to.be.revertedWith("Invalid candidate");
    });
  });

  // -------------------------------------------------------------------
  // winner(): clear winner + TIE
  // -------------------------------------------------------------------
  describe("winner()", function () {
    it("cannot be called before the election has Ended", async function () {
      const { election } = await loadFixture(votingFixture);
      await expect(election.winner()).to.be.revertedWith("Wrong phase");
    });

    it("returns the single winner when there is no tie", async function () {
      const { election, alice, bob, carol } = await loadFixture(votingFixture);
      await election.connect(alice).vote(1);
      await election.connect(bob).vote(1);
      await election.connect(carol).vote(0);
      await election.endElection();

      const [ids, top] = await election.winner();
      expect(Array.from(ids, Number)).to.deep.equal([1]);
      expect(top).to.equal(2n);
    });

    it("5) TIE: returns every candidate sharing the top score", async function () {
      const { election, alice, bob, carol, dave } = await loadFixture(votingFixture);
      await election.connect(alice).vote(0);
      await election.connect(bob).vote(0);
      await election.connect(carol).vote(1);
      await election.connect(dave).vote(1);
      await election.endElection();

      const [ids, top] = await election.winner();
      expect(Array.from(ids, Number)).to.deep.equal([0, 1]); // both win -> tie
      expect(top).to.equal(2n);
    });
  });
});