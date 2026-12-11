// Class Election dApp: plain JavaScript + ethers v6 + MetaMask.
// Talks to the Election.sol contract (Registration -> Voting -> Ended).

const ABI = [
  "function admin() view returns (address)",
  "function phase() view returns (uint8)",
  "function votingDeadline() view returns (uint256)",
  "function candidates(uint256) view returns (string name, uint256 voteCount)",
  "function candidateCount() view returns (uint256)",
  "function isWhitelisted(address) view returns (bool)",
  "function hasVoted(address) view returns (bool)",
  "function addCandidate(string name)",
  "function whitelistVoters(address[] voters)",
  "function startVoting(uint256 durationSeconds)",
  "function endElection()",
  "function vote(uint256 candidateId)",
  "function winner() view returns (uint256[] winnerIds, uint256 topVotes)",
  "event CandidateAdded(uint256 indexed candidateId, string name)",
  "event VoterWhitelisted(address indexed voter)",
  "event PhaseChanged(uint8 newPhase)",
  "event Voted(address indexed voter, uint256 indexed candidateId)"
];
const PHASES = ["Registration", "Voting", "Ended"];
const cfg = window.ELECTION_CONFIG || { address: "", chainId: 31337 };

const $ = (id) => document.getElementById(id);
let provider, signer, account, contract, state = null, pollTimer = null;

// ---------- small helpers ----------
function toast(msg, type) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "show " + (type || "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = ""), 5000);
}
function errMsg(e) {
  return (e && (e.reason || (e.revert && e.revert.args && e.revert.args[0]) ||
    (e.info && e.info.error && e.info.error.message) || e.shortMessage || e.message)) || String(e);
}
const short = (a) => a.slice(0, 6) + "..." + a.slice(-4);
function show(id, yes) { $(id).hidden = !yes; }

async function send(btn, fn, okMsg) {
  btn.disabled = true;
  try {
    const tx = await fn();
    toast("Transaction sent. Waiting for confirmation...");
    await tx.wait();
    toast(okMsg, "ok");
    await refresh();
    return true;
  } catch (e) {
    toast(errMsg(e), "error");
    return false;
  } finally {
    btn.disabled = false;
  }
}

// ---------- wallet / network ----------
async function ensureNetwork() {
  const net = await provider.getNetwork();
  if (Number(net.chainId) === Number(cfg.chainId)) return;
  const hex = "0x" + Number(cfg.chainId).toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (e) {
    if (e.code === 4902 && Number(cfg.chainId) === 31337) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: hex, chainName: "Hardhat Local", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: ["http://127.0.0.1:8545"] }]
      });
    } else {
      throw e;
    }
  }
  provider = new ethers.BrowserProvider(window.ethereum);
}

async function connect() {
  if (!window.ethereum) return toast("MetaMask not found. Install the extension first.", "error");
  try {
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    await ensureNetwork();
    signer = await provider.getSigner();
    account = await signer.getAddress();
    const net = await provider.getNetwork();
    $("connectBtn").textContent = short(account);
    $("netInfo").textContent = "Connected to chain " + net.chainId + " as " + short(account);
    if ($("addressInput").value.trim()) await loadContract();
  } catch (e) {
    toast(errMsg(e), "error");
  }
}

// ---------- contract ----------
async function loadContract() {
  if (!signer) return toast("Connect MetaMask first.", "error");
  const addr = $("addressInput").value.trim();
  if (!ethers.isAddress(addr)) return toast("Enter a valid contract address.", "error");
  try {
    if ((await provider.getCode(addr)) === "0x") return toast("No contract found at this address on this network.", "error");
    if (contract) contract.removeAllListeners();
    contract = new ethers.Contract(addr, ABI, signer);
    localStorage.setItem("electionAddress", addr);
    ["CandidateAdded", "VoterWhitelisted", "PhaseChanged", "Voted"].forEach((ev) => contract.on(ev, () => refresh()));
    clearInterval(pollTimer);
    pollTimer = setInterval(refresh, 5000);
    await refresh();
  } catch (e) {
    toast(errMsg(e), "error");
  }
}

async function refresh() {
  if (!contract) return;
  try {
    const [admin, phaseRaw, deadline, count, wl, voted] = await Promise.all([
      contract.admin(), contract.phase(), contract.votingDeadline(), contract.candidateCount(),
      contract.isWhitelisted(account), contract.hasVoted(account)
    ]);
    const phase = Number(phaseRaw);
    const cands = await Promise.all(Array.from({ length: Number(count) }, (_, i) => contract.candidates(i)));
    let result = null;
    if (phase === 2) {
      const [ids, top] = await contract.winner();
      result = { ids: ids.map(Number), top: Number(top) };
    }
    state = {
      admin, phase, deadline: Number(deadline), wl, voted,
      isAdmin: admin.toLowerCase() === account.toLowerCase(),
      cands: cands.map((c) => ({ name: c[0], votes: Number(c[1]) })),
      result
    };
    render();
  } catch (e) {
    toast(errMsg(e), "error");
  }
}

// ---------- rendering ----------
function votingOpen() {
  return state && state.phase === 1 && Date.now() / 1000 <= state.deadline;
}

function render() {
  const s = state;
  show("statusCard", true);
  show("candidatesCard", true);

  const badge = $("phaseBadge");
  badge.textContent = PHASES[s.phase];
  badge.className = "badge " + PHASES[s.phase].toLowerCase();
  $("account").textContent = account;
  $("role").textContent = s.isAdmin ? "Admin" : s.wl ? (s.voted ? "Voter (already voted)" : "Whitelisted voter") : "Not whitelisted";
  renderDeadline();

  // candidates
  const list = $("candidateList");
  list.replaceChildren();
  const total = s.cands.reduce((a, c) => a + c.votes, 0);
  const top = Math.max(0, ...s.cands.map((c) => c.votes));
  s.cands.forEach((c, i) => {
    const li = document.createElement("li");
    li.className = "cand" + (top > 0 && c.votes === top ? " leader" : "");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = "#" + i + "  " + c.name;
    const right = document.createElement("span");
    right.className = "count";
    right.textContent = c.votes + (c.votes === 1 ? " vote" : " votes");
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("span");
    fill.style.width = total ? (c.votes / total) * 100 + "%" : "0%";
    bar.appendChild(fill);
    const btn = document.createElement("button");
    btn.className = "primary";
    btn.textContent = "Vote";
    btn.disabled = !(votingOpen() && s.wl && !s.voted);
    btn.onclick = () => send(btn, () => contract.vote(i), "Vote recorded for " + c.name + ".");
    const wrap = document.createElement("div");
    wrap.style.display = "flex"; wrap.style.gap = "12px"; wrap.style.alignItems = "center";
    wrap.append(right, btn);
    li.append(name, wrap, bar);
    list.appendChild(li);
  });
  $("candidateHint").textContent = !s.cands.length ? "No candidates yet."
    : s.phase === 0 ? "Voting has not started."
    : s.phase === 2 ? "Election has ended."
    : !votingOpen() ? "The voting deadline has passed. Waiting for the admin to end the election."
    : s.voted ? "You have already voted."
    : !s.wl ? "Your account is not whitelisted, so you cannot vote."
    : "Pick a candidate. You can vote only once.";

  // result
  show("resultCard", s.phase === 2);
  if (s.result) {
    const names = s.result.ids.map((id) => s.cands[id].name);
    $("resultText").textContent = names.length === 1
      ? "Winner: " + names[0] + " with " + s.result.top + " votes."
      : "Tie between " + names.join(" and ") + " with " + s.result.top + " votes each.";
  }

  // admin panel
  show("adminCard", s.isAdmin && s.phase < 2);
  show("adminRegistration", s.phase === 0);
  show("adminVoting", s.phase === 1);
}

function renderDeadline() {
  const s = state;
  if (!s) return;
  if (s.phase === 0) { $("deadline").textContent = "Not started"; return; }
  const when = new Date(s.deadline * 1000).toLocaleString();
  const left = s.deadline - Math.floor(Date.now() / 1000);
  $("deadline").textContent = s.phase === 1 && left > 0
    ? when + " (" + Math.floor(left / 60) + "m " + (left % 60) + "s left)"
    : when + (s.phase === 1 ? " (passed)" : "");
}
setInterval(renderDeadline, 1000);

// ---------- admin actions ----------
$("addCandBtn").onclick = () => {
  const name = $("candName").value.trim();
  if (!name) return toast("Enter a candidate name.", "error");
  send($("addCandBtn"), () => contract.addCandidate(name), "Candidate added.").then((ok) => { if (ok) $("candName").value = ""; });
};
$("whitelistBtn").onclick = () => {
  const raw = $("voterList").value.split(/[\s,;]+/).filter(Boolean);
  const bad = raw.find((a) => !ethers.isAddress(a));
  if (!raw.length) return toast("Paste at least one address.", "error");
  if (bad) return toast("Invalid address: " + bad, "error");
  const unique = [...new Map(raw.map((a) => [a.toLowerCase(), a])).values()];
  send($("whitelistBtn"), () => contract.whitelistVoters(unique), unique.length + " voter(s) whitelisted.").then((ok) => { if (ok) $("voterList").value = ""; });
};
$("startBtn").onclick = () => {
  const mins = Number($("durationMin").value);
  if (!(mins > 0)) return toast("Enter a duration above 0.", "error");
  send($("startBtn"), () => contract.startVoting(Math.round(mins * 60)), "Voting started.");
};
$("endBtn").onclick = () => send($("endBtn"), () => contract.endElection(), "Election ended.");

// ---------- init ----------
$("connectBtn").onclick = connect;
$("loadBtn").onclick = loadContract;
$("addressInput").value = cfg.address || localStorage.getItem("electionAddress") || "";
if (window.ethereum) {
  window.ethereum.on("accountsChanged", () => location.reload());
  window.ethereum.on("chainChanged", () => location.reload());
}
