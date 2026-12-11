// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title Election
 * @notice On-chain class representative election.
 *
 * Lifecycle:  Registration  ->  Voting  ->  Ended
 *
 *  - Registration: admin adds candidates and whitelists voters.
 *  - Voting:       whitelisted voters vote exactly once, until a deadline.
 *  - Ended:        results are final; winner() can be called.
 */
contract Election {
    // ------------------------------------------------------------------
    //                              TYPES
    // ------------------------------------------------------------------

    /// The three phases of the election. Stored as uint8 (0, 1, 2).
    enum Phase { Registration, Voting, Ended }

    /// A candidate: a name and a running tally.
    struct Candidate {
        string name;
        uint256 voteCount;
    }

    // ------------------------------------------------------------------
    //                             STORAGE
    // ------------------------------------------------------------------

    /// The deployer. `immutable` = set once in the constructor, cheap to read.
    address public immutable admin;

    /// Current phase. Defaults to the first enum value: Registration.
    Phase public phase;

    /// Unix timestamp after which votes are rejected (set in startVoting).
    uint256 public votingDeadline;

    /// Candidates array. candidateId == index in this array.
    /// `public` auto-generates candidates(id) -> (name, voteCount).
    Candidate[] public candidates;

    /// Whitelist: is this address allowed to vote?
    mapping(address => bool) public isWhitelisted;

    /// Has this address already voted? (prevents double voting)
    mapping(address => bool) public hasVoted;

    // ------------------------------------------------------------------
    //                              EVENTS
    // ------------------------------------------------------------------

    event CandidateAdded(uint256 indexed candidateId, string name);
    event VoterWhitelisted(address indexed voter);
    event PhaseChanged(Phase newPhase);
    event Voted(address indexed voter, uint256 indexed candidateId);

    // ------------------------------------------------------------------
    //                            MODIFIERS
    // ------------------------------------------------------------------

    /// Access control: only the admin may call.
    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    /// Phase guard: function only runs in the expected phase.
    modifier inPhase(Phase expected) {
        require(phase == expected, "Wrong phase");
        _;
    }

    // ------------------------------------------------------------------
    //                           CONSTRUCTOR
    // ------------------------------------------------------------------

    constructor() {
        admin = msg.sender; // deployer becomes admin
        // phase is already Registration (default enum value)
    }

    // ------------------------------------------------------------------
    //                     ADMIN: REGISTRATION PHASE
    // ------------------------------------------------------------------

    /// @notice Add a candidate. Only admin, only during Registration.
    function addCandidate(string calldata name)
        external
        onlyAdmin
        inPhase(Phase.Registration)
    {
        require(bytes(name).length > 0, "Empty name");
        candidates.push(Candidate({name: name, voteCount: 0}));
        emit CandidateAdded(candidates.length - 1, name);
    }

    /// @notice Whitelist a batch of eligible voters. Only admin, only during Registration.
    function whitelistVoters(address[] calldata voters)
        external
        onlyAdmin
        inPhase(Phase.Registration)
    {
        for (uint256 i = 0; i < voters.length; i++) {
            address v = voters[i];
            require(v != address(0), "Zero address");
            require(!isWhitelisted[v], "Already whitelisted");
            isWhitelisted[v] = true;
            emit VoterWhitelisted(v);
        }
    }

    // ------------------------------------------------------------------
    //                      ADMIN: PHASE TRANSITIONS
    // ------------------------------------------------------------------

    /// @notice Registration -> Voting. Sets the deadline = now + duration.
    /// @param durationSeconds how long voting stays open
    function startVoting(uint256 durationSeconds)
        external
        onlyAdmin
        inPhase(Phase.Registration)
    {
        require(candidates.length >= 2, "Need at least 2 candidates");
        require(durationSeconds > 0, "Duration must be > 0");

        phase = Phase.Voting;
        votingDeadline = block.timestamp + durationSeconds;
        emit PhaseChanged(Phase.Voting);
    }

    /// @notice Voting -> Ended. Admin can close the election (typically after the deadline).
    function endElection()
        external
        onlyAdmin
        inPhase(Phase.Voting)
    {
        phase = Phase.Ended;
        emit PhaseChanged(Phase.Ended);
    }

    // ------------------------------------------------------------------
    //                              VOTING
    // ------------------------------------------------------------------

    /// @notice Cast your single, final vote.
    /// @param candidateId index of the candidate in `candidates`
    function vote(uint256 candidateId) external inPhase(Phase.Voting) {
        // 1. Deadline check (phase is still "Voting" until admin ends it,
        //    so we must also compare against the clock).
        require(block.timestamp <= votingDeadline, "Voting deadline passed");

        // 2. Eligibility and one-vote-only checks.
        require(isWhitelisted[msg.sender], "Not whitelisted");
        require(!hasVoted[msg.sender], "Already voted");

        // 3. Candidate must exist.
        require(candidateId < candidates.length, "Invalid candidate");

        // 4. Effects: mark voted BEFORE tallying (checks-effects pattern).
        hasVoted[msg.sender] = true;
        candidates[candidateId].voteCount += 1;

        emit Voted(msg.sender, candidateId);
    }

    // ------------------------------------------------------------------
    //                              VIEWS
    // ------------------------------------------------------------------

    /// @notice Number of candidates.
    function candidateCount() external view returns (uint256) {
        return candidates.length;
    }

    /**
     * @notice Result of the election. Only available once the election has Ended.
     * @return winnerIds ids of every candidate holding the highest vote count.
     *         Length 1  -> a single clear winner.
     *         Length >1 -> a TIE between those candidates.
     * @return topVotes  the highest vote count.
     */
    function winner()
        external
        view
        inPhase(Phase.Ended)
        returns (uint256[] memory winnerIds, uint256 topVotes)
    {
        uint256 n = candidates.length;

        // Pass 1: find the highest tally.
        for (uint256 i = 0; i < n; i++) {
            if (candidates[i].voteCount > topVotes) {
                topVotes = candidates[i].voteCount;
            }
        }

        // Pass 2: count how many candidates share that tally
        // (memory arrays can't grow, so we need the size first).
        uint256 count = 0;
        for (uint256 i = 0; i < n; i++) {
            if (candidates[i].voteCount == topVotes) count++;
        }

        // Pass 3: collect their ids.
        winnerIds = new uint256[](count);
        uint256 k = 0;
        for (uint256 i = 0; i < n; i++) {
            if (candidates[i].voteCount == topVotes) {
                winnerIds[k] = i;
                k++;
            }
        }
    }
}
