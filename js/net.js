// Hybrid network client: GitHub Pages frontend -> Render Socket.IO backend
// + Local Solo vs AI engine directly in browser.
import {
  BOT_NAMES,
  normalizeRules,
  createUnoGame,
  getCurrentPlayer,
  playCard,
  resolveRoulette,
  drawFromDeck,
  passAfterDraw,
  callUno,
  catchUno,
  serializeForPlayer,
  chooseAIMove
} from "../shared/uno.js";

// Remplacez par votre URL exacte Render si Render ajoute un suffixe (ex. -xxxx).
export const RENDER_SERVER_URL = "https://uno-liquid-glass.onrender.com";

export function resolveServerUrl() {
  const params = new URLSearchParams(window.location.search);
  const override = params.get("server");
  if (override) return override.replace(/\/+$/, "");

  const host = window.location.hostname;
  if (host.endsWith("github.io")) {
    return RENDER_SERVER_URL;
  }
  return window.location.origin;
}

export function createNetClient() {
  const listeners = new Map();
  let mode = "none"; // "none" | "online" | "solo"
  let ioSocket = null;
  let serverStatus = "idle";
  const serverUrl = resolveServerUrl();

  // Solo state
  let solo = null;
  let botTimer = null;

  function emit(event, data) {
    const list = listeners.get(event);
    if (!list) return;
    for (const fn of list) {
      try {
        fn(data);
      } catch (err) {
        console.error(`[net] error (${event}):`, err);
      }
    }
  }

  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  }

  function setServerStatus(status) {
    serverStatus = status;
    emit("server_status", { status, serverUrl });
  }

  async function pingServer() {
    setServerStatus("waking");
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(`${serverUrl}/health`, { mode: "cors", signal: controller.signal });
      clearTimeout(timeout);
      setServerStatus(res.ok ? "ready" : "offline");
      return res.ok;
    } catch {
      setServerStatus("offline");
      return false;
    }
  }

  function ensureSocket() {
    if (ioSocket) return ioSocket;
    if (typeof globalThis.io !== "function") {
      throw new Error("Socket.IO indisponible. Vérifiez votre connexion.");
    }
    ioSocket = globalThis.io(serverUrl, {
      transports: ["websocket", "polling"],
      timeout: 45000,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 1200
    });
    ioSocket.on("connect", () => {
      setServerStatus("ready");
      emit("connect");
    });
    ioSocket.on("disconnect", () => emit("disconnect"));
    ioSocket.on("connect_error", () => setServerStatus("offline"));
    ioSocket.on("state_update", (state) => emit("state_update", state));
    ioSocket.on("game_event", (ev) => emit("game_event", ev));
    return ioSocket;
  }

  function clearBotTimer() {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  }

  function buildSoloSnapshot() {
    const g = solo.game;
    return {
      code: "SOLO",
      phase: g.status === "playing" ? "playing" : "finished",
      hostId: "human",
      rules: { ...solo.rules },
      stackDraw: solo.rules.stackMode !== "none",
      roundNumber: g.roundNumber,
      teamScores: { ...(g.teamScores || {}) },
      members: g.players.map((p) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        teamId: p.teamId ?? null,
        connected: true,
        score: p.score
      })),
      spectatorCount: 0,
      chat: [],
      game: serializeForPlayer(g, "human")
    };
  }

  function scheduleSoloBot() {
    clearBotTimer();
    if (!solo || solo.game.status !== "playing") return;
    const cur = getCurrentPlayer(solo.game);
    if (!cur || !cur.isBot) return;

    botTimer = setTimeout(() => {
      botTimer = null;
      if (!solo || solo.game.status !== "playing") return;
      const active = getCurrentPlayer(solo.game);
      if (!active || !active.isBot) return;

      const move = chooseAIMove(solo.game, active.id);
      if (!move) return;

      if (move.type === "roulette") {
        const res = resolveRoulette(solo.game, active.id, move.chosenColor);
        if (res.ok) emit("game_event", { event: res.event });
      } else if (move.type === "play") {
        if (move.callUno) {
          callUno(solo.game, active.id);
          emit("game_event", { event: "uno" });
        }
        const res = playCard(solo.game, active.id, move.cardId, move.chosenColor, move.swapTargetId);
        if (res.ok) emit("game_event", { event: res.event });
      } else if (move.type === "draw") {
        const res = drawFromDeck(solo.game, active.id);
        if (res.ok) emit("game_event", { event: res.event });
      } else if (move.type === "pass") {
        passAfterDraw(solo.game, active.id);
      }

      emit("state_update", buildSoloSnapshot());
      scheduleSoloBot();
    }, 680 + Math.floor(Math.random() * 340));
  }

  function startSolo({ playerName, totalPlayers = 4, rules, stackDraw }) {
    clearBotTimer();
    mode = "solo";
    const normalized = normalizeRules(rules ?? (typeof stackDraw === "boolean" ? { stackDraw } : {}));
    const count = Math.max(2, Math.floor(Number(totalPlayers) || 4));
    const tc = normalized.teamCount || 2;
    const players = [{ id: "human", name: playerName || "Vous", isBot: false, teamId: normalized.teamsEnabled ? 0 : null, score: 0 }];
    for (let i = 1; i < count; i++) {
      players.push({
        id: `bot_${i}`,
        name: BOT_NAMES[i - 1] || `Bot ${i}`,
        isBot: true,
        teamId: normalized.teamsEnabled ? i % tc : null,
        score: 0
      });
    }
    solo = {
      rules: normalized,
      players,
      teamScores: {},
      roundNumber: 1,
      game: createUnoGame({ players, rules: normalized, teamScores: {}, roundNumber: 1 })
    };
    const snap = buildSoloSnapshot();
    emit("game_event", { event: "start" });
    emit("state_update", snap);
    scheduleSoloBot();
    return { ok: true, playerId: "human", role: "player", state: snap };
  }

  function createRoom(payload, cb) {
    clearBotTimer();
    mode = "online";
    try {
      ensureSocket().emit("create_room", payload, (res) => cb?.(res));
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  }

  function joinRoom(payload, cb) {
    clearBotTimer();
    mode = "online";
    try {
      ensureSocket().emit("join_room", payload, (res) => cb?.(res));
    } catch (err) {
      cb?.({ ok: false, error: err.message });
    }
  }

  function addBot(cb) {
    if (mode === "online") ioSocket?.emit("add_bot", {}, (res) => cb?.(res));
  }

  function removeBot(botId, cb) {
    if (mode === "online") ioSocket?.emit("remove_bot", { botId }, (res) => cb?.(res));
  }

  function setTeam(memberId, teamId, cb) {
    if (mode === "online") ioSocket?.emit("set_team", { memberId, teamId }, (res) => cb?.(res));
  }

  function toggleOption(payload, cb) {
    if (mode === "online") ioSocket?.emit("toggle_option", payload, (res) => cb?.(res));
  }

  function startGame(cb) {
    if (mode === "online") ioSocket?.emit("start_game", {}, (res) => cb?.(res));
  }

  function play(cardId, chosenColor, cb, swapTargetId = null) {
    if (mode === "online") {
      ioSocket?.emit("play_card", { cardId, chosenColor, swapTargetId }, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = playCard(solo.game, "human", cardId, chosenColor, swapTargetId);
    if (res.ok) {
      emit("game_event", { event: res.event });
      emit("state_update", buildSoloSnapshot());
      scheduleSoloBot();
    }
    cb?.(res);
  }

  function pickRoulette(chosenColor, cb) {
    if (mode === "online") {
      ioSocket?.emit("resolve_roulette", { chosenColor }, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = resolveRoulette(solo.game, "human", chosenColor);
    if (res.ok) {
      emit("game_event", { event: res.event });
      emit("state_update", buildSoloSnapshot());
      scheduleSoloBot();
    }
    cb?.(res);
  }

  function draw(cb) {
    if (mode === "online") {
      ioSocket?.emit("draw_card", {}, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = drawFromDeck(solo.game, "human");
    if (res.ok) {
      emit("game_event", { event: res.event });
      emit("state_update", buildSoloSnapshot());
      scheduleSoloBot();
    }
    cb?.(res);
  }

  function pass(cb) {
    if (mode === "online") {
      ioSocket?.emit("pass_turn", {}, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = passAfterDraw(solo.game, "human");
    if (res.ok) {
      emit("state_update", buildSoloSnapshot());
      scheduleSoloBot();
    }
    cb?.(res);
  }

  function uno(cb) {
    if (mode === "online") {
      ioSocket?.emit("call_uno", {}, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = callUno(solo.game, "human");
    if (res.ok && !res.already) {
      emit("game_event", { event: "uno" });
      emit("state_update", buildSoloSnapshot());
    }
    cb?.(res);
  }

  function counterUno(targetId, cb) {
    if (mode === "online") {
      ioSocket?.emit("catch_uno", { targetId }, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    const res = catchUno(solo.game, "human", targetId);
    if (res.ok) {
      emit("game_event", { event: "penalty" });
      emit("state_update", buildSoloSnapshot());
    }
    cb?.(res);
  }

  function nextRound(cb) {
    if (mode === "online") {
      ioSocket?.emit("next_round", {}, (res) => cb?.(res));
      return;
    }
    if (!solo) return cb?.({ ok: false });
    // Keep cumulative scores
    const carried = solo.game.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      teamId: p.teamId ?? null,
      score: p.score
    }));
    const carriedTeamScores = { ...(solo.game.teamScores || {}) };
    solo.roundNumber++;
    solo.teamScores = carriedTeamScores;
    solo.game = createUnoGame({
      players: carried,
      rules: solo.rules,
      teamScores: carriedTeamScores,
      roundNumber: solo.roundNumber
    });
    emit("game_event", { event: "start" });
    emit("state_update", buildSoloSnapshot());
    scheduleSoloBot();
    cb?.({ ok: true });
  }

  function sendChat(text, cb) {
    if (mode === "online") ioSocket?.emit("chat_message", { text }, (res) => cb?.(res));
  }

  function leave() {
    clearBotTimer();
    solo = null;
    if (mode === "online") ioSocket?.emit("leave_room");
    mode = "none";
  }

  if (window.location.hostname.endsWith("github.io")) {
    pingServer();
  }

  return {
    serverUrl,
    getMode: () => mode,
    getServerStatus: () => serverStatus,
    on,
    pingServer,
    startSolo,
    createRoom,
    joinRoom,
    addBot,
    removeBot,
    setTeam,
    toggleOption,
    startGame,
    play,
    pickRoulette,
    draw,
    pass,
    uno,
    counterUno,
    nextRound,
    sendChat,
    leave
  };
}
