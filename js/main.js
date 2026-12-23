// Main controller for UNO Liquid Glass (Online & Solo vs IA, Unlimited Players, Team Mode)
import { COLOR_LABELS_FR, TEAMS } from "../shared/uno.js";
import { createNetClient } from "./net.js";
import { createAudio } from "./audio.js";
import { renderCardHTML } from "./cards.js";
import { createUnoScene3D } from "./scene3d.js";

const STORAGE = {
  theme: "ulg_theme",
  name: "ulg_player_name",
  session: "ulg_online_session",
  view: "ulg_view"
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const audio = createAudio();
const net = createNetClient();

let currentTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let currentView = "3d";
try {
  const savedV = localStorage.getItem(STORAGE.view);
  if (savedV === "2d" || savedV === "3d") currentView = savedV;
} catch {}
let lobbyMode = "online";
let lastFxKey = "";

// Initialize 3D Steam UNO Three.js Table (visible behind lobby as preview!)
const scene3d = createUnoScene3D($("scene-3d-container"), {
  onDeckClick: () => {
    if (!roomState?.game || roomState.game.status !== "playing") return;
    net.draw((res) => {
      if (!res?.ok && res?.error) showToast(res.error);
    });
  }
});
let soloCount = 4;
let selectedStackMode = "same";
let selectedMercyLimit = 25;
let selectedTeamCount = 2;
let wasMyTurn = false;
let knownCardIds = new Set();
let myPlayerId = null;
let myRole = "player";
let roomCode = null;
let roomState = null;
let pendingWildCardId = null;
let pendingSwapCardId = null;
let activeTab = "log";
let unreadChat = 0;
let lastChatCount = 0;
let shownRoundOverFor = null;

function readLobbyRules() {
  return {
    noMercy: Boolean($("chk-no-mercy").checked),
    mercyLimit: selectedMercyLimit,
    stackMode: selectedStackMode,
    drawUntilPlayable: Boolean($("chk-draw-until").checked),
    sevenZero: Boolean($("chk-seven-zero").checked),
    jumpIn: Boolean($("chk-jump-in").checked),
    unoPenalty: Boolean($("chk-uno-penalty").checked),
    teamsEnabled: Boolean($("chk-teams").checked),
    teamCount: selectedTeamCount
  };
}

function teamMeta(teamId) {
  return TEAMS[teamId] || TEAMS[0];
}

function orderedOpponents(players, viewerId) {
  if (!players || players.length === 0) return [];
  const idx = players.findIndex((p) => p.id === viewerId);
  if (idx === -1) return players.filter((p) => p.id !== viewerId);
  const rotated = [];
  for (let i = 1; i < players.length; i++) {
    rotated.push(players[(idx + i) % players.length]);
  }
  return rotated;
}

// Render decorative card back on draw deck immediately
$("deck-top-card").innerHTML = renderCardHTML(null, { isBack: true });

// ============================================================
// Helpers
// ============================================================

let toastTimer = null;
function showToast(msg, dur = 2600) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), dur);
}

function applyTheme(theme) {
  currentTheme = theme === "dark" ? "dark" : "light";
  if (currentTheme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(STORAGE.theme, currentTheme); } catch {}
  const icon = currentTheme === "dark" ? "☀️" : "🌙";
  $("btn-theme-toggle").textContent = icon;
  $("btn-lobby-theme").textContent = icon;
  scene3d.setTheme(currentTheme);
}

function applyView(view) {
  currentView = view === "2d" ? "2d" : "3d";
  try { localStorage.setItem(STORAGE.view, currentView); } catch {}
  const is3d = currentView === "3d";
  document.body.classList.toggle("mode-3d", is3d);
  scene3d.setActive(is3d);
  $("btn-view-2d").classList.toggle("active", !is3d);
  $("btn-view-3d").classList.toggle("active", is3d);
  document.querySelector(".view-switcher").classList.toggle("is-3d", is3d);
}

let fxTimer = null;
function showCallout(text) {
  const el = $("fx-callout");
  el.textContent = text;
  el.classList.remove("hidden");
  el.style.animation = "none";
  void el.offsetWidth;
  el.style.animation = "";
  clearTimeout(fxTimer);
  fxTimer = setTimeout(() => el.classList.add("hidden"), 1080);
}

function triggerDangerFlash() {
  const df = $("danger-flash");
  df.classList.remove("fire");
  void df.offsetWidth;
  df.classList.add("fire");
}

function applySoundIcon() {
  const icon = audio.isMuted() ? "🔇" : "🔊";
  $("btn-sound-toggle").textContent = icon;
  $("btn-lobby-sound").textContent = icon;
}

function saveSession(data) {
  try { sessionStorage.setItem(STORAGE.session, JSON.stringify(data)); } catch {}
}
function loadSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE.session);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function clearSession() {
  try { sessionStorage.removeItem(STORAGE.session); } catch {}
}

function getInviteUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("room");
  if (roomCode && net.getMode() === "online") url.searchParams.set("room", roomCode);
  return url.toString();
}

async function copyInviteLink() {
  try {
    await navigator.clipboard.writeText(getInviteUrl());
    showToast(`Lien copié ! (${roomCode})`);
  } catch {
    showToast(`Code : ${roomCode}`);
  }
}

function getPlayerName() {
  const val = $("input-player-name").value.trim();
  try { if (val) localStorage.setItem(STORAGE.name, val); } catch {}
  return val || "Joueur";
}

function showLobbyError(msg) {
  const el = $("lobby-error");
  if (!msg) {
    el.classList.add("hidden");
    el.textContent = "";
  } else {
    el.textContent = msg;
    el.classList.remove("hidden");
  }
}

function renderServerStatus(status) {
  const dot = $("server-dot");
  const txt = $("server-status-text");
  dot.className = "server-dot";
  if (status === "waking") {
    dot.classList.add("waking");
    txt.textContent = "Réveil du serveur Render…";
  } else if (status === "offline") {
    dot.classList.add("offline");
    txt.textContent = "Serveur hors ligne (mode Solo dispo)";
  } else {
    txt.textContent = "Serveur en ligne prêt";
  }
}

// ============================================================
// Render Waiting Room
// ============================================================

function renderWaitingRoom() {
  if (!roomState || roomState.phase !== "lobby") return;
  $("lobby-overlay").classList.remove("hidden");
  $("invite-panel").classList.add("hidden");
  $("lobby-entry").classList.add("hidden");
  $("lobby-waiting").classList.remove("hidden");

  const isHost = myPlayerId === roomState.hostId;
  const rules = roomState.rules || { noMercy: false, stackMode: "same", drawUntilPlayable: false, sevenZero: false, unoPenalty: true };
  $("waiting-code-display").textContent = roomState.code;
  $("chk-waiting-no-mercy").checked = Boolean(rules.noMercy);
  $("chk-waiting-no-mercy").disabled = !isHost;
  $("waiting-mercy-choices").classList.toggle("hidden", !rules.noMercy);
  document.querySelectorAll("#waiting-mercy-choices .choice-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.limit) === (rules.mercyLimit || 25));
    btn.disabled = !isHost;
  });
  document.querySelectorAll("#waiting-stack-choices .choice-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stack === rules.stackMode);
    btn.disabled = !isHost;
  });
  $("chk-waiting-draw-until").checked = Boolean(rules.drawUntilPlayable);
  $("chk-waiting-draw-until").disabled = !isHost;
  $("chk-waiting-seven-zero").checked = Boolean(rules.sevenZero);
  $("chk-waiting-seven-zero").disabled = !isHost;
  $("chk-waiting-jump-in").checked = Boolean(rules.jumpIn);
  $("chk-waiting-jump-in").disabled = !isHost;
  $("chk-waiting-uno-penalty").checked = Boolean(rules.unoPenalty);
  $("chk-waiting-uno-penalty").disabled = !isHost;
  $("chk-waiting-teams").checked = Boolean(rules.teamsEnabled);
  $("chk-waiting-teams").disabled = !isHost;
  $("waiting-team-count-choices").classList.toggle("hidden", !rules.teamsEnabled);
  document.querySelectorAll("#waiting-team-count-choices .choice-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.teams) === (rules.teamCount || 2));
    btn.disabled = !isHost;
  });
  $("btn-add-bot").classList.toggle("hidden", !isHost);
  $("btn-start-online").classList.toggle("hidden", !isHost);
  $("btn-start-online").disabled = roomState.members.length < 2;

  $("waiting-players").innerHTML = roomState.members
    .map((m) => {
      const badge = m.id === roomState.hostId ? "👑 Hôte" : m.isBot ? "🤖 Bot" : m.connected ? "● Prêt" : "○ Déco";
      const removeBtn = isHost && m.isBot
        ? `<button type="button" class="btn btn-ghost btn-sm btn-rm-bot" data-bot-id="${m.id}">✕</button>`
        : "";
      let teamBtn = "";
      if (rules.teamsEnabled) {
        const tm = teamMeta(m.teamId);
        const canChange = isHost || m.id === myPlayerId;
        teamBtn = `<button type="button" class="team-chip team-${tm.key} team-pick-btn" data-member-id="${m.id}" data-team-id="${tm.id}" ${canChange ? "" : "disabled"} title="${canChange ? "Changer d'équipe" : ""}">${tm.emoji} ${tm.short}</button>`;
      }
      return `<div class="wp-row"><span>${escapeHtml(m.name)}</span><span style="display:flex;align-items:center;gap:6px;font-size:0.78rem;color:var(--ink-soft);">${teamBtn}${badge}${removeBtn}</span></div>`;
    })
    .join("");

  document.querySelectorAll(".team-pick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      audio.playClick();
      const maxTeams = rules.teamCount || 2;
      const nextTeam = (Number(btn.dataset.teamId) + 1) % maxTeams;
      net.setTeam(btn.dataset.memberId, nextTeam);
    });
  });

  document.querySelectorAll(".btn-rm-bot").forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.playClick();
      net.removeBot(btn.dataset.botId);
    });
  });
}

// ============================================================
// Render Active Game Table
// ============================================================

function renderGame() {
  const g = roomState?.game;
  if (!g) return;

  $("lobby-overlay").classList.add("hidden");
  document.documentElement.dataset.activeColor = g.activeColor || "blue";

  // Topbar pills
  const isOnline = net.getMode() === "online" && Boolean(roomCode);
  $("btn-copy-room").classList.toggle("hidden", !isOnline);
  if (isOnline) $("hud-room-code").textContent = roomCode;

  $("hud-color-orb").className = `color-orb ${g.activeColor}`;
  $("hud-color-label").textContent = COLOR_LABELS_FR[g.activeColor] || g.activeColor;
  $("hud-dir-arrow").textContent = g.direction === 1 ? "↻" : "↺";
  $("hud-round-badge").textContent = `Manche ${g.roundNumber}`;
  $("hud-nomercy-badge").classList.toggle("hidden", !g.rules?.noMercy);

  const meObj = g.players.find((p) => p.id === myPlayerId);
  const teamsOn = Boolean(g.rules?.teamsEnabled);
  const hudTeam = $("hud-team-badge");
  if (teamsOn && meObj && meObj.teamId !== null) {
    const tm = teamMeta(meObj.teamId);
    hudTeam.className = `team-chip team-${tm.key}`;
    hudTeam.textContent = `${tm.emoji} ${tm.short}`;
  } else {
    hudTeam.className = "team-chip hidden";
  }

  // Arena halo direction
  $("arena-halo").classList.toggle("reverse", g.direction === -1);

  // Opponents positioned clockwise: Left, Front (Top), Right
  const opps = orderedOpponents(g.players, myPlayerId);
  const mercyLimit = g.mercyLimit || null;

  const renderOppCard = (p) => {
    const isElim = Boolean(p.eliminated);
    const isTurn = !isElim && g.status === "playing" && g.currentPlayerId === p.id;
    const isVuln = !isElim && g.unoVulnerableId === p.id && p.cardCount === 1;
    const isDanger = !isElim && mercyLimit && p.cardCount >= 18;
    const initials = (p.name || "?").slice(0, 1).toUpperCase();
    const countLabel = isElim ? "💀" : mercyLimit ? `${p.cardCount}/${mercyLimit}` : `${p.cardCount}`;
    const hasTeam = teamsOn && p.teamId !== null;
    const tm = hasTeam ? teamMeta(p.teamId) : null;
    const isMate = hasTeam && meObj && p.teamId === meObj.teamId;
    const teamTag = tm ? `<span class="team-chip team-${tm.key}">${tm.emoji} ${tm.short}</span>` : "";
    const mateTag = isMate ? `<span class="teammate-tag">Coéquipier</span>` : "";
    return `
      <div class="opp-card glass-surface${tm ? ` team-${tm.key}` : ""}${isTurn ? " active-turn" : ""}${isVuln ? " vulnerable" : ""}${isElim ? " eliminated" : ""}">
        <div class="opp-avatar">${escapeHtml(initials)}</div>
        <div class="opp-info">
          <span class="opp-name">${escapeHtml(p.name)} ${p.isBot ? "🤖" : ""} ${!isElim && p.calledUno && p.cardCount === 1 ? '<span class="uno-mini-tag">UNO</span>' : ""}</span>
          <span class="opp-sub" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">${teamTag}${mateTag}${isElim ? "Éliminé(e)" : `${p.score} pts`}</span>
        </div>
        <div class="opp-cards-badge${isDanger ? " danger" : ""}" title="${p.cardCount} carte(s)">${countLabel}</div>
      </div>`;
  };

  const leftList = [];
  const topList = [];
  const rightList = [];
  if (opps.length === 1) {
    topList.push(opps[0]);
  } else if (opps.length === 2) {
    leftList.push(opps[0]);
    rightList.push(opps[1]);
  } else if (opps.length === 3) {
    leftList.push(opps[0]);
    topList.push(opps[1]);
    rightList.push(opps[2]);
  } else {
    const leftCount = Math.ceil(opps.length / 3);
    const rightCount = Math.ceil(opps.length / 3);
    const topCount = Math.max(0, opps.length - leftCount - rightCount);
    opps.forEach((p, idx) => {
      if (idx < leftCount) leftList.push(p);
      else if (idx < leftCount + topCount) topList.push(p);
      else rightList.push(p);
    });
  }
  $("opponents-stage").classList.toggle("many-opponents", opps.length > 5);
  $("seat-left").innerHTML = leftList.map(renderOppCard).join("");
  $("seat-top").innerHTML = topList.map(renderOppCard).join("");
  $("seat-right").innerHTML = rightList.map(renderOppCard).join("");

  // Draw deck
  const isMyTurn = g.status === "playing" && myRole === "player" && g.currentPlayerId === myPlayerId;
  $("deck-count").textContent = String(g.deckCount);
  $("btn-draw-deck").disabled = !isMyTurn || Boolean(g.drawnPlayableCardId);
  const penBadge = $("penalty-badge");
  if (g.pendingDraw > 0) {
    penBadge.textContent = `+${g.pendingDraw}`;
    penBadge.classList.remove("hidden");
  } else {
    penBadge.classList.add("hidden");
  }

  // Discard pile (up to top 3)
  const top = g.topDiscard || [];
  $("discard-pile").innerHTML = top
    .map((card, i) => {
      const slot = top.length - 1 - i; // 0 = top
      const cls = slot === 0 ? "d-2" : slot === 1 ? "d-1" : "d-0";
      return renderCardHTML(card, { extraClass: cls });
    })
    .join("");

  // Action ticker
  $("action-ticker").textContent = g.lastAction?.text || "À vous de jouer !";

  // Contextual action pills
  const me = g.players.find((p) => p.id === myPlayerId);
  $("btn-pass-turn").classList.toggle("hidden", !(isMyTurn && g.drawnPlayableCardId));

  const canCallUno =
    g.status === "playing" &&
    myRole === "player" &&
    me &&
    me.cardCount <= 2 &&
    !me.calledUno;
  $("btn-call-uno").classList.toggle("hidden", !canCallUno);

  const vulnPlayer = g.unoVulnerableId ? g.players.find((p) => p.id === g.unoVulnerableId) : null;
  const vulnIsTeammate = Boolean(teamsOn && me && vulnPlayer && vulnPlayer.teamId === me.teamId);
  const canCounterUno =
    g.status === "playing" &&
    myRole === "player" &&
    Boolean(g.rules?.unoPenalty ?? true) &&
    Boolean(g.unoVulnerableId) &&
    g.unoVulnerableId !== myPlayerId &&
    !vulnIsTeammate;
  $("btn-counter-uno").classList.toggle("hidden", !canCounterUno);

  // My status row
  if (me) {
    $("my-name").textContent = me.eliminated ? `${me.name} (Éliminé)` : me.name;
    $("my-score").textContent = mercyLimit && !me.eliminated ? `${me.cardCount}/${mercyLimit} · ${me.score} pts` : `${me.score} pts`;
    $("my-turn-dot").classList.toggle("active", isMyTurn);
    $("my-uno-tag").classList.toggle("hidden", !(me.calledUno && me.cardCount <= 2));
  }
  // Unmistakable "Your Turn" body class, chime & callout
  const isRouletteMine = g.status === "playing" && g.pendingRoulette?.targetId === myPlayerId;
  document.body.classList.toggle("is-my-turn", Boolean(isMyTurn || isRouletteMine));
  if (isMyTurn && !wasMyTurn && g.status === "playing" && g.log?.length > 1) {
    audio.playYourTurn();
    showCallout("À TOI !");
  }
  wasMyTurn = Boolean(isMyTurn);

  // Roulette modal
  $("roulette-modal").classList.toggle("hidden", !isRouletteMine);

  const hint = $("my-turn-hint");
  if (g.status !== "playing") {
    hint.textContent = "Manche terminée";
  } else if (isRouletteMine) {
    hint.textContent = "◎ Choisissez la couleur Roulette !";
  } else if (isMyTurn) {
    if (g.pendingDraw > 0) {
      hint.textContent = g.playableIds.length > 0 ? `🔥 Cumulez ou piochez +${g.pendingDraw}` : `🔥 Piochez +${g.pendingDraw} !`;
    } else if (g.drawnPlayableCardId) {
      hint.textContent = "✨ Jouez la carte piochée ou passez";
    } else if (!g.playableIds || g.playableIds.length === 0) {
      hint.textContent = "⚡ Piochez une carte !";
    } else {
      hint.textContent = "✨ C'est TON tour !";
    }
  } else if (g.jumpInIds?.length > 0) {
    hint.textContent = "⚡ Interception possible !";
  } else {
    const cur = g.players.find((p) => p.id === g.currentPlayerId);
    hint.textContent = cur ? `Tour de ${cur.name}…` : "";
  }

  // Player Hand (sort nicely by color then value for readability)
  const colorOrder = { red: 0, blue: 1, green: 2, yellow: 3, wild: 4 };
  const playableSet = new Set(g.playableIds || []);
  const jumpInSet = new Set(g.jumpInIds || []);
  const sortedHand = [...(g.myHand || [])].sort((a, b) => {
    const dc = (colorOrder[a.color] ?? 9) - (colorOrder[b.color] ?? 9);
    if (dc !== 0) return dc;
    return String(a.value).localeCompare(String(b.value));
  });

  const handEl = $("player-hand");
  handEl.innerHTML = sortedHand
    .map((card) => {
      const playable = isMyTurn && playableSet.has(card.id);
      const canJump = !isMyTurn && jumpInSet.has(card.id);
      const dimmed = isMyTurn && !playableSet.has(card.id);
      const isNew = !knownCardIds.has(card.id);
      const extra = `${canJump ? "is-jumpin " : ""}${isNew ? "card-new" : ""}`.trim();
      return renderCardHTML(card, { playable, dimmed, extraClass: extra });
    })
    .join("");
  knownCardIds = new Set(sortedHand.map((c) => c.id));

  // Sync 3D Steam UNO table
  scene3d.update(g, myPlayerId);

  // Trigger dramatic Steam UNO callout on special cards
  const la = g.lastAction;
  const fxKey = la ? `${g.roundNumber}:${g.log?.length}:${la.type}:${la.card?.id || ""}` : "";
  if (la && fxKey !== lastFxKey) {
    lastFxKey = fxKey;
    if (la.type === "uno") showCallout("UNO !");
    else if (la.type === "eliminated") { showCallout("💀 ÉLIMINÉ !"); triggerDangerFlash(); }
    else if (la.type === "jump_in") { showCallout("⚡ INTERCEPTION !"); audio.playJumpIn(); }
    else if (la.type === "roulette") { showCallout("◎ ROULETTE !"); audio.playRoulette(); triggerDangerFlash(); }
    else if (la.type === "catch_uno") showCallout("CONTRE-UNO !");
    else if (la.card?.value === "wild10" && la.type === "penalty") { showCallout("+10 !"); triggerDangerFlash(); }
    else if (la.card?.value === "wild6" && la.type === "penalty") { showCallout("+6 !"); triggerDangerFlash(); }
    else if (la.card?.value === "wildRev4" && la.type === "penalty") { showCallout("⇄ +4 !"); triggerDangerFlash(); }
    else if ((la.card?.value === "wild4" || la.card?.value === "draw4") && la.type === "penalty") { showCallout(g.pendingDraw > 4 ? `+${g.pendingDraw} !` : "+4 !"); triggerDangerFlash(); }
    else if (la.card?.value === "draw2" && la.type === "penalty") showCallout(g.pendingDraw > 2 ? `+${g.pendingDraw} !` : "+2 !");
    else if (la.card?.value === "skipAll" && la.type === "action") showCallout("TOUT PASSER !");
    else if (la.card?.value === "discardAll" && la.type === "action") showCallout("TOUT DÉFAUSSER !");
    else if (la.card?.value === "reverse" && la.type === "action") showCallout("INVERSÉ !");
    else if (la.card?.value === "skip" && la.type === "action") showCallout("PASSÉ !");
    else if (la.card?.value === "0" && la.type === "action" && g.rules?.sevenZero) showCallout("ROTATION !");
    else if (la.card?.value === "7" && la.type === "action" && g.rules?.sevenZero) showCallout("ÉCHANGE !");
  }

  // Dynamic card overlap & subtle Steam UNO curved arc fan
  const count = sortedHand.length;
  const isMobile = window.innerWidth <= 600;
  const overlap = count <= 5 ? (isMobile ? -18 : -10) : count <= 9 ? (isMobile ? -32 : -28) : isMobile ? -44 : -42;
  handEl.querySelectorAll(".uno-card").forEach((el, idx) => {
    const t = count <= 1 ? 0 : idx / (count - 1) - 0.5;
    const maxDeg = Math.min(18, count * 1.9);
    el.style.marginLeft = idx === 0 ? "0px" : `${overlap}px`;
    el.style.setProperty("--fan-rot", `${(t * maxDeg).toFixed(1)}deg`);
    el.style.setProperty("--fan-y", `${(Math.abs(t) * Math.abs(t) * 26).toFixed(1)}px`);
    el.addEventListener("click", () => {
      const cardId = el.dataset.cardId;
      const canPlayNow = (isMyTurn && playableSet.has(cardId)) || (!isMyTurn && jumpInSet.has(cardId));
      if (!canPlayNow) return;
      if (el.dataset.color === "wild") {
        audio.playClick();
        pendingWildCardId = cardId;
        $("color-modal").classList.remove("hidden");
      } else if (el.dataset.value === "7" && g.rules?.sevenZero && g.myHand.length > 1) {
        const opps = g.players.filter((p) => p.id !== myPlayerId && !p.eliminated);
        if (opps.length === 1) {
          net.play(cardId, null, (res) => {
            if (!res?.ok && res?.error) showToast(res.error);
          }, opps[0].id);
        } else if (opps.length > 1) {
          audio.playClick();
          pendingSwapCardId = cardId;
          openSwapModal(opps);
        }
      } else {
        net.play(cardId, null, (res) => {
          if (!res?.ok && res?.error) showToast(res.error);
        });
      }
    });
  });

  // Sidepanel Log
  const logList = $("log-list");
  if (!g.log || g.log.length === 0) {
    logList.innerHTML = `<div class="empty-hint">Les actions s'afficheront ici.</div>`;
  } else {
    logList.innerHTML = g.log
      .map((l) => `<div class="log-item ${l.type || ""}">${escapeHtml(l.text)}</div>`)
      .join("");
    logList.scrollTop = logList.scrollHeight;
  }

  // Chat
  renderChat();

  // Round over modal
  renderRoundOverModal();
}

function renderChat() {
  const isOnline = net.getMode() === "online";
  $("chat-form").classList.toggle("hidden", !isOnline);
  const box = $("chat-messages");
  if (!isOnline) {
    box.innerHTML = `<div class="empty-hint">Chat disponible en partie en ligne.</div>`;
    $("chat-unread").classList.add("hidden");
    return;
  }
  const msgs = roomState?.chat || [];
  if (msgs.length > lastChatCount && activeTab !== "chat") {
    unreadChat += msgs.slice(lastChatCount).filter((m) => m.type === "user").length;
  }
  lastChatCount = msgs.length;
  const badge = $("chat-unread");
  if (unreadChat > 0 && activeTab !== "chat") {
    badge.textContent = String(unreadChat);
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
  if (msgs.length === 0) {
    box.innerHTML = `<div class="empty-hint">Aucun message.</div>`;
    return;
  }
  box.innerHTML = msgs
    .map((m) =>
      m.type === "system"
        ? `<div class="chat-msg system">${escapeHtml(m.text)}</div>`
        : `<div class="chat-msg"><span class="chat-sender">${escapeHtml(m.sender)}:</span>${escapeHtml(m.text)}</div>`
    )
    .join("");
  box.scrollTop = box.scrollHeight;
}

function renderRoundOverModal() {
  const g = roomState?.game;
  if (!g || g.status !== "finished") {
    shownRoundOverFor = null;
    $("roundover-modal").classList.add("hidden");
    return;
  }
  const sig = `${roomCode}:${g.roundNumber}:${g.winnerId}`;
  if (shownRoundOverFor === sig) return;
  shownRoundOverFor = sig;

  const winner = g.players.find((p) => p.id === g.winnerId);
  const meObj = g.players.find((p) => p.id === myPlayerId);
  const isTeam = Boolean(g.rules?.teamsEnabled && g.winnerTeamId !== null && g.winnerTeamId !== undefined);
  let iWon = g.winnerId === myPlayerId;

  if (isTeam) {
    const winTm = teamMeta(g.winnerTeamId);
    iWon = Boolean(meObj && meObj.teamId === g.winnerTeamId);
    $("roundover-icon").textContent = iWon ? "🏆" : winTm.emoji;
    $("roundover-title").textContent = iWon ? `Victoire ! (${winTm.name})` : `${winTm.name} gagne !`;
    $("roundover-subtitle").textContent = `Grâce à ${winner?.name || "un joueur"} · +${g.roundPoints} pts`;

    const teamIds = [...new Set(g.players.map((p) => p.teamId).filter((t) => t !== null))];
    const rows = teamIds
      .map((tid) => {
        const tm = teamMeta(tid);
        const members = g.players.filter((p) => p.teamId === tid).map((p) => escapeHtml(p.name)).join(", ");
        const pts = Number(g.teamScores?.[tid]) || 0;
        return { tid, tm, members, pts };
      })
      .sort((a, b) => b.pts - a.pts);

    $("roundover-scoreboard").innerHTML = rows
      .map(
        (r) => `<div class="score-row score-row-team${r.tid === g.winnerTeamId ? " winner" : ""}">
          <div class="score-team-top"><span><span class="team-chip team-${r.tm.key}">${r.tm.emoji} ${r.tm.name}</span></span><span>${r.pts} pts</span></div>
          <div class="score-team-members">${r.members}</div>
        </div>`
      )
      .join("");
  } else {
    $("roundover-icon").textContent = iWon ? "🏆" : "🎉";
    $("roundover-title").textContent = iWon ? "Victoire !" : `${winner?.name || "Joueur"} gagne !`;
    $("roundover-subtitle").textContent = `+${g.roundPoints} points remportés sur la manche ${g.roundNumber}`;

    const sorted = [...g.players].sort((a, b) => b.score - a.score);
    $("roundover-scoreboard").innerHTML = sorted
      .map(
        (p) =>
          `<div class="score-row${p.id === g.winnerId ? " winner" : ""}"><span>${escapeHtml(p.name)}</span><span>${p.score} pts</span></div>`
      )
      .join("");
  }

  $("btn-next-round").classList.toggle("hidden", myRole === "spectator");
  if (iWon) audio.playWin();
  else audio.playLose();
  $("roundover-modal").classList.remove("hidden");
}

// ============================================================
// Network Events
// ============================================================

net.on("server_status", ({ status }) => renderServerStatus(status));

net.on("game_event", ({ event }) => {
  if (event === "play" || event === "start") audio.playCard();
  else if (event === "draw_playable" || event === "draw_pass") audio.playDraw();
  else if (event === "action") audio.playAction();
  else if (event === "wild") audio.playWild();
  else if (event === "penalty" || event === "penalty_draw") audio.playPenalty();
  else if (event === "uno") audio.playUno();
});

net.on("state_update", (state) => {
  roomState = state;
  roomCode = state.code;
  if (state.phase === "lobby") {
    renderWaitingRoom();
  } else {
    renderGame();
  }
});

net.on("disconnect", () => {
  if (net.getMode() === "online" && roomState) {
    showToast("Connexion perdue… reconnexion");
  }
});

// ============================================================
// Event Wiring
// ============================================================

function returnToLobby() {
  net.leave();
  clearSession();
  roomState = null;
  roomCode = null;
  pendingWildCardId = null;
  pendingSwapCardId = null;
  shownRoundOverFor = null;
  lastChatCount = 0;
  unreadChat = 0;
  lastFxKey = "";
  wasMyTurn = false;
  knownCardIds = new Set();
  document.body.classList.remove("is-my-turn");
  $("color-modal").classList.add("hidden");
  $("roulette-modal").classList.add("hidden");
  $("swap-modal").classList.add("hidden");
  $("roundover-modal").classList.add("hidden");
  $("lobby-waiting").classList.add("hidden");
  $("invite-panel").classList.add("hidden");
  $("lobby-entry").classList.remove("hidden");
  $("lobby-overlay").classList.remove("hidden");
  $("sidepanel").classList.remove("open");
  inviteCode = null;
  const u = new URL(window.location.href);
  u.searchParams.delete("room");
  history.replaceState(null, "", u.pathname + u.search);
  scene3d.setPreviewMode();
}

// Mode switcher
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.playClick();
    lobbyMode = btn.dataset.mode;
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    $("online-actions").classList.toggle("hidden", lobbyMode !== "online");
    $("solo-actions").classList.toggle("hidden", lobbyMode !== "solo");
    $("field-solo-count").classList.toggle("hidden", lobbyMode !== "solo");
    showLobbyError("");
  });
});

// Solo count pills + custom uncapped input
const soloCountInput = $("input-solo-count");
document.querySelectorAll("#solo-count-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.playClick();
    soloCount = Math.max(2, Number(btn.dataset.count) || 4);
    soloCountInput.value = String(soloCount);
    document.querySelectorAll("#solo-count-choices .choice-pill").forEach((b) => b.classList.toggle("active", b === btn));
  });
});
soloCountInput.addEventListener("input", () => {
  const val = Math.floor(Number(soloCountInput.value));
  if (Number.isFinite(val) && val >= 2) {
    soloCount = val;
    document.querySelectorAll("#solo-count-choices .choice-pill").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.count) === soloCount);
    });
  }
});

// Lobby No Mercy preset toggle
$("chk-no-mercy").addEventListener("change", (e) => {
  const on = e.target.checked;
  $("field-mercy-limit").classList.toggle("hidden", !on);
  if (on) {
    selectedStackMode = "all";
    document.querySelectorAll("#stack-mode-choices .choice-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.stack === "all");
    });
    $("chk-seven-zero").checked = true;
    $("chk-draw-until").checked = true;
    showToast("🔥 No Mercy activé (Cumul Tout + 7-0 + Pioche continue + Roulette) !");
  }
});

// Mercy limit pills
document.querySelectorAll("#mercy-limit-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.playClick();
    selectedMercyLimit = Number(btn.dataset.limit) || 25;
    document.querySelectorAll("#mercy-limit-choices .choice-pill").forEach((b) => b.classList.toggle("active", b === btn));
  });
});

// Lobby team mode toggle & team count pills
$("chk-teams").addEventListener("change", (e) => {
  $("field-team-count").classList.toggle("hidden", !e.target.checked);
});
document.querySelectorAll("#team-count-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.playClick();
    selectedTeamCount = Number(btn.dataset.teams) || 2;
    document.querySelectorAll("#team-count-choices .choice-pill").forEach((b) => b.classList.toggle("active", b === btn));
  });
});

// Lobby stack mode pills
document.querySelectorAll("#stack-mode-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.playClick();
    selectedStackMode = btn.dataset.stack || "same";
    document.querySelectorAll("#stack-mode-choices .choice-pill").forEach((b) => b.classList.toggle("active", b === btn));
  });
});

function openSwapModal(opponents) {
  const container = $("swap-choices");
  container.innerHTML = opponents
    .map(
      (p) =>
        `<button type="button" class="swap-target-btn" data-target-id="${p.id}">
          <span>${escapeHtml(p.name)} ${p.isBot ? "🤖" : ""}</span>
          <span class="swap-target-count">${p.cardCount} carte${p.cardCount > 1 ? "s" : ""}</span>
        </button>`
    )
    .join("");
  container.querySelectorAll(".swap-target-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!pendingSwapCardId) return;
      const cardId = pendingSwapCardId;
      const targetId = btn.dataset.targetId;
      pendingSwapCardId = null;
      $("swap-modal").classList.add("hidden");
      net.play(cardId, null, (res) => {
        if (!res?.ok && res?.error) showToast(res.error);
      }, targetId);
    });
  });
  $("swap-modal").classList.remove("hidden");
}

$("btn-swap-cancel").addEventListener("click", () => {
  pendingSwapCardId = null;
  $("swap-modal").classList.add("hidden");
});

// Create room
$("btn-create-room").addEventListener("click", () => {
  audio.playClick();
  showLobbyError("");
  const btn = $("btn-create-room");
  btn.disabled = true;
  btn.textContent = "Connexion…";
  const playerName = getPlayerName();
  const rules = readLobbyRules();

  net.createRoom({ playerName, rules }, (res) => {
    btn.disabled = false;
    btn.textContent = "Créer un salon";
    if (!res?.ok) {
      showLobbyError(res?.error || "Impossible de créer le salon.");
      return;
    }
    myPlayerId = res.playerId;
    myRole = res.role;
    roomCode = res.code;
    roomState = res.state;
    saveSession({ code: res.code, token: res.token, playerName });
    renderWaitingRoom();
  });
});

// Join room
function doJoinRoom(codeInput, token = null) {
  const code = String(codeInput || "").trim().toUpperCase();
  if (code.length < 4) {
    showLobbyError("Entrez un code de salon valide.");
    return;
  }
  showLobbyError("");
  const btn = $("btn-join-room");
  btn.disabled = true;
  btn.textContent = "Connexion…";
  const playerName = getPlayerName();

  net.joinRoom({ code, playerName, token }, (res) => {
    btn.disabled = false;
    btn.textContent = "Rejoindre";
    if (!res?.ok) {
      showLobbyError(res?.error || "Impossible de rejoindre ce salon.");
      if (token) {
        clearSession();
        $("rejoin-banner").classList.add("hidden");
      }
      return;
    }
    myPlayerId = res.playerId;
    myRole = res.role;
    roomCode = res.code;
    roomState = res.state;
    if (res.token) saveSession({ code: res.code, token: res.token, playerName });
    if (res.state.phase === "lobby") renderWaitingRoom();
    else renderGame();
  });
}

$("btn-join-room").addEventListener("click", () => {
  audio.playClick();
  doJoinRoom($("input-room-code").value);
});
$("input-room-code").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    doJoinRoom($("input-room-code").value);
  }
});

// Waiting room controls
$("btn-waiting-copy").addEventListener("click", copyInviteLink);
$("btn-copy-room").addEventListener("click", copyInviteLink);
$("btn-add-bot").addEventListener("click", () => {
  audio.playClick();
  net.addBot();
});
$("chk-waiting-no-mercy").addEventListener("change", (e) => {
  const on = e.target.checked;
  net.toggleOption(on ? { noMercy: true, stackMode: "all", sevenZero: true, drawUntilPlayable: true } : { noMercy: false });
});
document.querySelectorAll("#waiting-mercy-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    audio.playClick();
    net.toggleOption({ mercyLimit: Number(btn.dataset.limit) || 25 });
  });
});
$("chk-waiting-jump-in").addEventListener("change", (e) => {
  net.toggleOption({ jumpIn: e.target.checked });
});
document.querySelectorAll("#waiting-stack-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    audio.playClick();
    net.toggleOption({ stackMode: btn.dataset.stack });
  });
});
$("chk-waiting-draw-until").addEventListener("change", (e) => {
  net.toggleOption({ drawUntilPlayable: e.target.checked });
});
$("chk-waiting-seven-zero").addEventListener("change", (e) => {
  net.toggleOption({ sevenZero: e.target.checked });
});
$("chk-waiting-uno-penalty").addEventListener("change", (e) => {
  net.toggleOption({ unoPenalty: e.target.checked });
});
$("chk-waiting-teams").addEventListener("change", (e) => {
  net.toggleOption({ teamsEnabled: e.target.checked });
});
document.querySelectorAll("#waiting-team-count-choices .choice-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    audio.playClick();
    net.toggleOption({ teamCount: Number(btn.dataset.teams) || 2 });
  });
});
$("btn-start-online").addEventListener("click", () => {
  audio.playClick();
  net.startGame((res) => {
    if (!res?.ok && res?.error) showLobbyError(res.error);
  });
});
$("btn-leave-waiting").addEventListener("click", () => {
  audio.playClick();
  returnToLobby();
});

// Start Solo
$("btn-start-solo").addEventListener("click", () => {
  audio.playClick();
  const res = net.startSolo({
    playerName: getPlayerName(),
    totalPlayers: soloCount,
    rules: readLobbyRules()
  });
  myPlayerId = res.playerId;
  myRole = res.role;
  roomCode = "SOLO";
  roomState = res.state;
  renderGame();
});

// Arena actions
$("btn-draw-deck").addEventListener("click", () => {
  net.draw((res) => {
    if (!res?.ok && res?.error) showToast(res.error);
  });
});
$("btn-pass-turn").addEventListener("click", () => {
  audio.playClick();
  net.pass();
});
$("btn-call-uno").addEventListener("click", () => {
  net.uno((res) => {
    if (res?.ok) showToast("UNO !");
  });
});
$("btn-counter-uno").addEventListener("click", () => {
  net.counterUno(roomState?.game?.unoVulnerableId, (res) => {
    if (res?.ok) showToast("Contre-UNO réussi ! +2 cartes.");
  });
});

// Wild color picker modal
document.querySelectorAll("#color-modal .color-orb-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!pendingWildCardId) return;
    const cardId = pendingWildCardId;
    const color = btn.dataset.color;
    pendingWildCardId = null;
    $("color-modal").classList.add("hidden");
    net.play(cardId, color, (res) => {
      if (!res?.ok && res?.error) showToast(res.error);
    });
  });
});
$("btn-color-cancel").addEventListener("click", () => {
  pendingWildCardId = null;
  $("color-modal").classList.add("hidden");
});

// Roulette color modal choice
document.querySelectorAll("#roulette-modal .color-orb-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const color = btn.dataset.color;
    $("roulette-modal").classList.add("hidden");
    net.pickRoulette(color, (res) => {
      if (!res?.ok && res?.error) showToast(res.error);
    });
  });
});

// Round over actions
$("btn-next-round").addEventListener("click", () => {
  audio.playClick();
  shownRoundOverFor = null;
  $("roundover-modal").classList.add("hidden");
  net.nextRound();
});
$("btn-roundover-lobby").addEventListener("click", () => {
  audio.playClick();
  returnToLobby();
});

// Toolbar utilities
$("btn-view-2d").addEventListener("click", () => {
  audio.playClick();
  applyView("2d");
});
$("btn-view-3d").addEventListener("click", () => {
  audio.playClick();
  applyView("3d");
});
$("btn-back-lobby").addEventListener("click", () => {
  audio.playClick();
  returnToLobby();
});
const toggleTheme = () => {
  audio.playClick();
  applyTheme(currentTheme === "dark" ? "light" : "dark");
};
$("btn-theme-toggle").addEventListener("click", toggleTheme);
$("btn-lobby-theme").addEventListener("click", toggleTheme);
const toggleSound = () => {
  audio.toggleMute();
  applySoundIcon();
};
$("btn-sound-toggle").addEventListener("click", toggleSound);
$("btn-lobby-sound").addEventListener("click", toggleSound);

// Mobile sidepanel
$("btn-panel-toggle").addEventListener("click", () => $("sidepanel").classList.toggle("open"));
$("btn-panel-close").addEventListener("click", () => $("sidepanel").classList.remove("open"));

// Tabs & chat
document.querySelectorAll(".panel-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    audio.playClick();
    activeTab = tab.dataset.tab;
    document.querySelectorAll(".panel-tab").forEach((t) => t.classList.toggle("active", t === tab));
    $("pane-log").classList.toggle("hidden", activeTab !== "log");
    $("pane-chat").classList.toggle("hidden", activeTab !== "chat");
    if (activeTab === "chat") {
      unreadChat = 0;
      $("chat-unread").classList.add("hidden");
    }
  });
});

$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("chat-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  net.sendChat(text);
});

// ============================================================
// Init Preferences & URL ?room=
// ============================================================

try {
  const savedName = localStorage.getItem(STORAGE.name);
  if (savedName) $("input-player-name").value = savedName;
} catch {}

applyTheme(currentTheme);
applyView(currentView);
applySoundIcon();
renderServerStatus(net.getServerStatus());

const params = new URLSearchParams(window.location.search);
let inviteCode = null;
const rawRoom = params.get("room");
if (rawRoom) {
  const cleanCode = rawRoom.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  $("input-room-code").value = cleanCode;
  if (cleanCode.length >= 4) {
    inviteCode = cleanCode;
    $("invite-room-code").textContent = cleanCode;
    $("input-invite-name").value = $("input-player-name").value;
    $("lobby-entry").classList.add("hidden");
    $("invite-panel").classList.remove("hidden");
    setTimeout(() => $("input-invite-name").focus(), 80);

    const submitInvite = () => {
      audio.playClick();
      const name = $("input-invite-name").value.trim();
      if (name) {
        $("input-player-name").value = name;
        try { localStorage.setItem(STORAGE.name, name); } catch {}
      }
      doJoinRoom(inviteCode);
    };
    $("btn-invite-join").addEventListener("click", submitInvite);
    $("input-invite-name").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitInvite(); }
    });
    $("btn-invite-full-menu").addEventListener("click", () => {
      audio.playClick();
      inviteCode = null;
      $("invite-panel").classList.add("hidden");
      $("lobby-entry").classList.remove("hidden");
      showLobbyError("");
      const u = new URL(window.location.href);
      u.searchParams.delete("room");
      history.replaceState(null, "", u.pathname + u.search);
    });
  }
}

const savedSession = loadSession();
if (!inviteCode && savedSession?.code && savedSession?.token) {
  $("rejoin-code").textContent = savedSession.code;
  $("rejoin-banner").classList.remove("hidden");
  $("btn-rejoin").addEventListener("click", () => {
    audio.playClick();
    doJoinRoom(savedSession.code, savedSession.token);
  });
  $("btn-rejoin-dismiss").addEventListener("click", () => {
    audio.playClick();
    clearSession();
    $("rejoin-banner").classList.add("hidden");
  });
}

window.addEventListener("resize", () => {
  if (roomState?.game) renderGame();
});
