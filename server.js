import express from "express";
import http from "http";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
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
} from "./shared/uno.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const STALE_ROOM_MS = 2 * 60 * 60 * 1000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static(__dirname));

app.get("/health", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) });
});

const rooms = new Map();

function makeRoomCode() {
  let code = "";
  do {
    code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function makeToken() {
  return crypto.randomBytes(12).toString("hex");
}

function makeId(prefix = "p") {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function sanitizeText(str, maxLen = 22) {
  if (typeof str !== "string") return "";
  return str.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function pushChat(room, text, type = "system", sender = "Système") {
  room.chat.push({ id: makeId("m"), type, sender, text, ts: Date.now() });
  if (room.chat.length > 80) room.chat.shift();
}

function nextBalancedTeam(room) {
  const count = room.rules.teamCount || 2;
  const totals = Array(count).fill(0);
  for (const m of room.members) {
    const tid = typeof m.teamId === "number" && m.teamId >= 0 && m.teamId < count ? m.teamId : 0;
    totals[tid]++;
  }
  let best = 0;
  for (let i = 1; i < count; i++) {
    if (totals[i] < totals[best]) best = i;
  }
  return best;
}

function normalizeMemberTeams(room) {
  const count = room.rules.teamCount || 2;
  room.members.forEach((m, idx) => {
    if (typeof m.teamId !== "number" || m.teamId < 0 || m.teamId >= count) {
      m.teamId = idx % count;
    }
  });
}

function buildStateForViewer(room, viewerId) {
  return {
    code: room.code,
    phase: room.phase, // "lobby" | "playing" | "finished"
    hostId: room.hostId,
    rules: { ...room.rules },
    stackDraw: room.rules.stackMode !== "none",
    roundNumber: room.roundNumber,
    teamScores: { ...(room.teamScores || {}) },
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      isBot: m.isBot,
      teamId: typeof m.teamId === "number" ? m.teamId : 0,
      connected: m.isBot ? true : m.connected,
      score: m.score
    })),
    spectatorCount: room.spectators.size,
    chat: room.chat.slice(-50),
    game: room.game ? serializeForPlayer(room.game, viewerId) : null
  };
}

function broadcastRoom(room) {
  for (const m of room.members) {
    if (!m.isBot && m.socketId) {
      io.to(m.socketId).emit("state_update", buildStateForViewer(room, m.id));
    }
  }
  for (const specSocketId of room.spectators) {
    io.to(specSocketId).emit("state_update", buildStateForViewer(room, null));
  }
}

function emitSoundEvent(room, event, payload = {}) {
  io.to(room.code).emit("game_event", { event, ...payload });
}

function clearBotTimer(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function syncScoresFromGame(room) {
  if (!room.game) return;
  for (const gp of room.game.players) {
    const member = room.members.find((m) => m.id === gp.id);
    if (member) member.score = gp.score;
  }
  if (room.game.teamScores) {
    room.teamScores = { ...room.game.teamScores };
  }
}

function scheduleBotIfNeeded(room) {
  clearBotTimer(room);
  if (!room.game || room.game.status !== "playing") return;
  const current = getCurrentPlayer(room.game);
  if (!current || !current.isBot) return;

  const delay = 680 + Math.floor(Math.random() * 340);
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!room.game || room.game.status !== "playing") return;
    const cur = getCurrentPlayer(room.game);
    if (!cur || !cur.isBot) return;

    const move = chooseAIMove(room.game, cur.id);
    if (!move) return;

    if (move.type === "roulette") {
      const res = resolveRoulette(room.game, cur.id, move.chosenColor);
      if (res.ok) {
        emitSoundEvent(room, res.event);
        if (room.game.status === "finished") {
          room.phase = "finished";
          syncScoresFromGame(room);
        }
      }
    } else if (move.type === "play") {
      if (move.callUno) {
        callUno(room.game, cur.id);
        emitSoundEvent(room, "uno");
      }
      const res = playCard(room.game, cur.id, move.cardId, move.chosenColor, move.swapTargetId);
      if (res.ok) {
        emitSoundEvent(room, res.event);
        if (room.game.status === "finished") {
          room.phase = "finished";
          syncScoresFromGame(room);
        }
      }
    } else if (move.type === "draw") {
      const res = drawFromDeck(room.game, cur.id);
      if (res.ok) emitSoundEvent(room, res.event);
    } else if (move.type === "pass") {
      passAfterDraw(room.game, cur.id);
    }

    room.updatedAt = Date.now();
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
  }, delay);
}

function findMemberBySocket(room, socketId) {
  return room.members.find((m) => !m.isBot && m.socketId === socketId) || null;
}

function findMemberByToken(room, token) {
  if (!token) return null;
  return room.members.find((m) => !m.isBot && m.token === token) || null;
}

function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!room) return;

  const member = findMemberBySocket(room, socket.id);
  if (member) {
    member.connected = false;
    member.socketId = null;
  } else {
    room.spectators.delete(socket.id);
  }
  room.updatedAt = Date.now();
  broadcastRoom(room);
}

function nextBotName(room) {
  const used = new Set(room.members.map((m) => m.name));
  return BOT_NAMES.find((n) => !used.has(n)) || `Bot ${room.members.length + 1}`;
}

io.on("connection", (socket) => {
  socket.on("create_room", (payload = {}, ack) => {
    leaveCurrentRoom(socket);
    const code = makeRoomCode();
    const playerName = sanitizeText(payload.playerName, 20) || "Joueur 1";
    const rules = normalizeRules(payload.rules ?? { stackDraw: payload.stackDraw });
    const host = {
      id: makeId("p"),
      name: playerName,
      isBot: false,
      teamId: 0,
      token: makeToken(),
      socketId: socket.id,
      connected: true,
      score: 0
    };

    const room = {
      code,
      phase: "lobby",
      hostId: host.id,
      rules,
      roundNumber: 1,
      teamScores: {},
      members: [host],
      spectators: new Set(),
      game: null,
      chat: [],
      botTimer: null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    pushChat(room, `${playerName} a créé le salon.`);
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    ack?.({
      ok: true,
      code,
      playerId: host.id,
      token: host.token,
      role: "player",
      state: buildStateForViewer(room, host.id)
    });
  });

  socket.on("join_room", (payload = {}, ack) => {
    const code = sanitizeText(payload.code, 10).toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      ack?.({ ok: false, error: "Salon introuvable. Vérifiez le code." });
      return;
    }

    leaveCurrentRoom(socket);
    const playerName = sanitizeText(payload.playerName, 20) || "Joueur";

    // Reconnect existing player
    const existing = findMemberByToken(room, payload.token);
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      if (playerName) existing.name = playerName;
      room.updatedAt = Date.now();
      socket.join(code);
      socket.data.roomCode = code;
      broadcastRoom(room);
      ack?.({
        ok: true,
        code,
        playerId: existing.id,
        token: existing.token,
        role: "player",
        reconnected: true,
        state: buildStateForViewer(room, existing.id)
      });
      return;
    }

    // Join waiting lobby (unlimited players)
    if (room.phase === "lobby") {
      const player = {
        id: makeId("p"),
        name: playerName,
        isBot: false,
        teamId: nextBalancedTeam(room),
        token: makeToken(),
        socketId: socket.id,
        connected: true,
        score: 0
      };
      room.members.push(player);
      pushChat(room, `${playerName} a rejoint le salon.`);
      room.updatedAt = Date.now();
      socket.join(code);
      socket.data.roomCode = code;
      broadcastRoom(room);
      ack?.({
        ok: true,
        code,
        playerId: player.id,
        token: player.token,
        role: "player",
        state: buildStateForViewer(room, player.id)
      });
      return;
    }

    // Spectator
    room.spectators.add(socket.id);
    room.updatedAt = Date.now();
    socket.join(code);
    socket.data.roomCode = code;
    broadcastRoom(room);
    ack?.({
      ok: true,
      code,
      playerId: socket.id,
      token: null,
      role: "spectator",
      state: buildStateForViewer(room, null)
    });
  });

  socket.on("add_bot", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me || me.id !== room.hostId) return ack?.({ ok: false, error: "Réservé à l'hôte." });

    const bot = {
      id: makeId("bot"),
      name: nextBotName(room),
      isBot: true,
      teamId: nextBalancedTeam(room),
      token: null,
      socketId: null,
      connected: true,
      score: 0
    };
    room.members.push(bot);
    pushChat(room, `Bot ${bot.name} ajouté.`);
    room.updatedAt = Date.now();
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on("remove_bot", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me || me.id !== room.hostId) return ack?.({ ok: false });

    const idx = room.members.findIndex((m) => m.isBot && (!payload.botId || m.id === payload.botId));
    if (idx === -1) return ack?.({ ok: false });
    const [removed] = room.members.splice(idx, 1);
    pushChat(room, `Bot ${removed.name} retiré.`);
    room.updatedAt = Date.now();
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on("set_team", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });
    const targetId = payload.memberId || me.id;
    const target = room.members.find((m) => m.id === targetId);
    if (!target) return ack?.({ ok: false });
    if (target.id !== me.id && me.id !== room.hostId) {
      return ack?.({ ok: false, error: "Seul l'hôte peut déplacer les autres joueurs." });
    }
    const teamId = Math.floor(Number(payload.teamId));
    const maxTeams = room.rules.teamCount || 2;
    if (!Number.isFinite(teamId) || teamId < 0 || teamId >= maxTeams) return ack?.({ ok: false });
    target.teamId = teamId;
    room.updatedAt = Date.now();
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on("toggle_option", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me || me.id !== room.hostId) return ack?.({ ok: false });

    const incoming = payload.rules && typeof payload.rules === "object" ? payload.rules : payload;
    room.rules = normalizeRules({ ...room.rules, ...incoming });
    normalizeMemberTeams(room);
    room.updatedAt = Date.now();
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on("start_game", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "lobby") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me || me.id !== room.hostId) return ack?.({ ok: false, error: "Réservé à l'hôte." });
    if (room.members.length < 2) {
      return ack?.({ ok: false, error: "Ajoutez un joueur ou un bot (minimum 2)." });
    }
    if (room.rules.teamsEnabled) {
      normalizeMemberTeams(room);
      const distinctTeams = new Set(room.members.map((m) => m.teamId));
      if (distinctTeams.size < 2) {
        return ack?.({ ok: false, error: "Répartissez les joueurs dans au moins 2 équipes." });
      }
    }

    room.phase = "playing";
    room.roundNumber = 1;
    room.teamScores = {};
    room.game = createUnoGame({
      players: room.members,
      rules: room.rules,
      teamScores: room.teamScores,
      roundNumber: room.roundNumber
    });
    room.updatedAt = Date.now();
    emitSoundEvent(room, "start");
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.({ ok: true });
  });

  socket.on("play_card", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false, error: "Mode spectateur." });

    const res = playCard(room.game, me.id, payload.cardId, payload.chosenColor, payload.swapTargetId);
    if (!res.ok) return ack?.(res);

    emitSoundEvent(room, res.event);
    if (room.game.status === "finished") {
      room.phase = "finished";
      syncScoresFromGame(room);
      clearBotTimer(room);
    }
    room.updatedAt = Date.now();
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.(res);
  });

  socket.on("resolve_roulette", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });

    const res = resolveRoulette(room.game, me.id, payload.chosenColor);
    if (!res.ok) return ack?.(res);
    emitSoundEvent(room, res.event);
    if (room.game.status === "finished") {
      room.phase = "finished";
      syncScoresFromGame(room);
      clearBotTimer(room);
    }
    room.updatedAt = Date.now();
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.(res);
  });

  socket.on("draw_card", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false, error: "Mode spectateur." });

    const res = drawFromDeck(room.game, me.id);
    if (!res.ok) return ack?.(res);

    emitSoundEvent(room, res.event);
    room.updatedAt = Date.now();
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.(res);
  });

  socket.on("pass_turn", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });

    const res = passAfterDraw(room.game, me.id);
    if (!res.ok) return ack?.(res);
    room.updatedAt = Date.now();
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.(res);
  });

  socket.on("call_uno", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });

    const res = callUno(room.game, me.id);
    if (res.ok && !res.already) {
      emitSoundEvent(room, "uno");
      room.updatedAt = Date.now();
      broadcastRoom(room);
    }
    ack?.(res);
  });

  socket.on("catch_uno", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });

    const res = catchUno(room.game, me.id, payload.targetId);
    if (res.ok) {
      emitSoundEvent(room, "penalty");
      room.updatedAt = Date.now();
      broadcastRoom(room);
    }
    ack?.(res);
  });

  socket.on("next_round", (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.phase !== "finished") return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    if (!me) return ack?.({ ok: false });

    room.roundNumber++;
    room.phase = "playing";
    room.game = createUnoGame({
      players: room.members,
      rules: room.rules,
      teamScores: room.teamScores,
      roundNumber: room.roundNumber
    });
    room.updatedAt = Date.now();
    emitSoundEvent(room, "start");
    broadcastRoom(room);
    scheduleBotIfNeeded(room);
    ack?.({ ok: true });
  });

  socket.on("chat_message", (payload = {}, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return ack?.({ ok: false });
    const text = sanitizeText(payload.text, 220);
    if (!text) return ack?.({ ok: false });
    const me = findMemberBySocket(room, socket.id);
    pushChat(room, text, "user", me ? me.name : "Spectateur");
    room.updatedAt = Date.now();
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on("leave_room", () => leaveCurrentRoom(socket));
  socket.on("disconnect", () => leaveCurrentRoom(socket));
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const anyoneConnected =
      room.members.some((m) => !m.isBot && m.connected) || room.spectators.size > 0;
    if (!anyoneConnected && now - room.updatedAt > STALE_ROOM_MS) {
      clearBotTimer(room);
      rooms.delete(code);
    }
  }
}, 60000);

server.listen(PORT, () => {
  console.log(`UNO Liquid Glass server running on http://localhost:${PORT}`);
});
