// Pure ES module UNO & UNO No Mercy engine + AI (shared between server.js and browser).

export const COLORS = ["red", "blue", "green", "yellow"];

export const COLOR_LABELS_FR = {
  red: "Rouge",
  blue: "Bleu",
  green: "Vert",
  yellow: "Jaune"
};

export const MERCY_LIMIT = 25;

export const DRAW_POWER = {
  draw2: 2,
  draw4: 4,
  wild4: 4,
  wildRev4: 4,
  wild6: 6,
  wild10: 10
};

export const CARD_POINTS = {
  "0": 0,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  skip: 20,
  reverse: 20,
  draw2: 20,
  skipAll: 30,
  discardAll: 30,
  draw4: 40,
  wild: 50,
  wild4: 50,
  wildRev4: 50,
  wild6: 60,
  wild10: 80,
  wildRoulette: 60
};

export const BOT_NAMES = ["Nova", "Atlas", "Lumi", "Orion", "Zéphyr", "Sora", "Kael"];

export const TEAMS = [
  { id: 0, key: "blue", name: "Équipe Bleue", short: "Bleue", hex: 0x007aff, emoji: "🔵" },
  { id: 1, key: "red", name: "Équipe Rouge", short: "Rouge", hex: 0xff3b5c, emoji: "🔴" },
  { id: 2, key: "green", name: "Équipe Verte", short: "Verte", hex: 0x16c784, emoji: "🟢" },
  { id: 3, key: "yellow", name: "Équipe Jaune", short: "Jaune", hex: 0xf5b700, emoji: "🟡" }
];

export const DEFAULT_RULES = {
  noMercy: false,
  mercyLimit: 25, // 15 | 20 | 25 | 30
  stackMode: "same", // "none" | "same" (+2/+2 & +4/+4) | "all" (any draw card)
  drawUntilPlayable: false,
  sevenZero: false,
  jumpIn: false,
  unoPenalty: true,
  teamsEnabled: false,
  teamCount: 2
};

export function normalizeRules(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  let stackMode = src.stackMode;
  if (!["none", "same", "all"].includes(stackMode)) {
    if (typeof src.stackDraw === "boolean") {
      stackMode = src.stackDraw ? "same" : "none";
    } else {
      stackMode = DEFAULT_RULES.stackMode;
    }
  }
  const rawTeamCount = Math.floor(Number(src.teamCount));
  const teamCount = Number.isFinite(rawTeamCount) ? Math.max(2, Math.min(4, rawTeamCount)) : DEFAULT_RULES.teamCount;
  const rawMercy = Math.floor(Number(src.mercyLimit));
  const mercyLimit = Number.isFinite(rawMercy) ? Math.max(10, Math.min(50, rawMercy)) : DEFAULT_RULES.mercyLimit;
  return {
    noMercy: Boolean(src.noMercy),
    mercyLimit,
    stackMode,
    drawUntilPlayable: Boolean(src.drawUntilPlayable),
    sevenZero: Boolean(src.sevenZero),
    jumpIn: Boolean(src.jumpIn),
    unoPenalty: src.unoPenalty === undefined ? DEFAULT_RULES.unoPenalty : Boolean(src.unoPenalty),
    teamsEnabled: Boolean(src.teamsEnabled),
    teamCount
  };
}

export function interleavePlayersByTeam(players) {
  const buckets = new Map();
  for (const p of players) {
    const tid = p.teamId ?? 0;
    if (!buckets.has(tid)) buckets.set(tid, []);
    buckets.get(tid).push(p);
  }
  const orderedTeams = [...buckets.keys()].sort((a, b) => a - b);
  const result = [];
  let added = true;
  let round = 0;
  while (added) {
    added = false;
    for (const tid of orderedTeams) {
      const list = buckets.get(tid);
      if (round < list.length) {
        result.push(list[round]);
        added = true;
      }
    }
    round++;
  }
  return result;
}

export function cardLabelFr(card) {
  if (!card) return "";
  if (card.value === "wild") return "Joker";
  if (card.value === "wild4") return "Joker +4";
  if (card.value === "wildRev4") return "Inverser +4";
  if (card.value === "wild6") return "Joker +6";
  if (card.value === "wild10") return "Joker +10";
  if (card.value === "wildRoulette") return "Roulette Couleur";
  const col = COLOR_LABELS_FR[card.color] || "";
  if (card.value === "skip") return `Passer ${col}`;
  if (card.value === "skipAll") return `Tout Passer ${col}`;
  if (card.value === "discardAll") return `Tout Défausser ${col}`;
  if (card.value === "reverse") return `Inverser ${col}`;
  if (card.value === "draw2") return `+2 ${col}`;
  if (card.value === "draw4") return `+4 ${col}`;
  return `${card.value} ${col}`;
}

export function createDeck({ noMercy = false, deckCopies = 1 } = {}) {
  const deck = [];
  let seq = 1;
  const copies = Math.max(1, Math.floor(Number(deckCopies) || 1));
  const push = (color, value) => {
    deck.push({ id: `c_${seq++}`, color, value });
  };

  for (let copy = 0; copy < copies; copy++) {
    for (const color of COLORS) {
      push(color, "0");
      for (let n = 1; n <= 9; n++) {
        push(color, String(n));
        push(color, String(n));
      }
      for (const action of ["skip", "reverse", "draw2"]) {
        push(color, action);
        push(color, action);
      }
      if (noMercy) {
        for (const nmAction of ["draw4", "skipAll", "discardAll"]) {
          push(color, nmAction);
          push(color, nmAction);
        }
      }
    }

    for (let i = 0; i < 4; i++) {
      push("wild", "wild");
      push("wild", "wild4");
    }

    if (noMercy) {
      for (let i = 0; i < 4; i++) {
        push("wild", "wildRev4");
        push("wild", "wild6");
        push("wild", "wildRoulette");
      }
      for (let i = 0; i < 2; i++) {
        push("wild", "wild10");
      }
    }
  }

  return deck;
}

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function drawOneRaw(state) {
  if (state.deck.length === 0) {
    if (state.discard.length <= 1) return null;
    const top = state.discard.pop();
    state.deck = shuffle(state.discard);
    state.discard = [top];
  }
  return state.deck.pop() || null;
}

function activePlayers(state) {
  return state.players.filter((p) => !p.eliminated);
}

function nextIndex(state, fromIndex = state.turnIndex, steps = 1) {
  const n = state.players.length;
  let idx = fromIndex;
  let remaining = Math.max(0, steps);
  let guard = 0;
  while (remaining > 0 && guard < n * 8) {
    idx = (idx + state.direction + n) % n;
    if (!state.players[idx].eliminated) {
      remaining--;
    }
    guard++;
  }
  return idx;
}

function advanceTurn(state, steps = 1) {
  state.turnIndex = nextIndex(state, state.turnIndex, steps);
  state.drawnPlayableCardId = null;
}

function pushLog(state, text, type = "action") {
  state.log.push({
    id: `l_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    type,
    ts: Date.now()
  });
  if (state.log.length > 70) state.log.shift();
}

export function getCurrentPlayer(state) {
  return state.players[state.turnIndex] || null;
}

function calculateRoundPoints(state, winner) {
  const isTeam = Boolean(state.rules.teamsEnabled && winner.teamId !== null);
  let total = 0;
  for (const p of state.players) {
    if (p.eliminated) continue;
    if (isTeam ? p.teamId === winner.teamId : p.id === winner.id) continue;
    for (const c of p.hand) {
      total += CARD_POINTS[c.value] || 0;
    }
  }
  return total;
}

function finishRound(state, winner, msg, card = null, color = state.activeColor) {
  const pts = calculateRoundPoints(state, winner);
  const isTeam = Boolean(state.rules.teamsEnabled && winner.teamId !== null);
  let fullMsg = msg;

  if (isTeam) {
    const tid = winner.teamId;
    state.winnerTeamId = tid;
    state.teamScores[tid] = (state.teamScores[tid] || 0) + pts;
    for (const p of state.players) {
      if (p.teamId === tid) p.score += pts;
    }
    const teamName = TEAMS[tid]?.name || `Équipe ${tid + 1}`;
    fullMsg = msg || `🏆 ${teamName} remporte la manche grâce à ${winner.name} (+${pts} pts) !`;
  } else {
    state.winnerTeamId = null;
    winner.score += pts;
    fullMsg = msg || `${winner.name} remporte la manche (+${pts} pts) !`;
  }

  state.status = "finished";
  state.winnerId = winner.id;
  state.roundPoints = pts;
  state.pendingDraw = 0;
  state.pendingDrawType = null;
  state.unoVulnerableId = null;
  pushLog(state, fullMsg, "win");
  state.lastAction = {
    type: "win",
    playerId: winner.id,
    winnerTeamId: state.winnerTeamId,
    card,
    color,
    points: pts,
    text: fullMsg
  };
  return pts;
}

function checkMercyEliminations(state) {
  if (!state.rules.noMercy || state.status !== "playing") return false;
  const limit = state.rules.mercyLimit || MERCY_LIMIT;
  let someoneEliminated = false;

  for (const p of state.players) {
    if (!p.eliminated && p.hand.length >= limit) {
      p.eliminated = true;
      p.calledUno = false;
      if (state.unoVulnerableId === p.id) state.unoVulnerableId = null;
      if (p.hand.length > 0) {
        state.deck.unshift(...p.hand);
        state.deck = shuffle(state.deck);
        p.hand = [];
      }
      someoneEliminated = true;
      const msg = `💀 NO MERCY ! ${p.name} atteint ${limit} cartes et est éliminé(e) !`;
      pushLog(state, msg, "elim");
      state.lastAction = { type: "eliminated", playerId: p.id, text: msg };
    }
  }

  const survivors = activePlayers(state);
  if (state.rules.teamsEnabled) {
    const survivingTeams = [...new Set(survivors.map((p) => p.teamId))];
    if (survivingTeams.length === 1 && survivors.length > 0) {
      const winner = survivors[0];
      const teamName = TEAMS[winner.teamId]?.name || `Équipe ${winner.teamId + 1}`;
      finishRound(state, winner, `🏆 ${teamName} survit et remporte la manche No Mercy !`);
      return true;
    }
  } else if (survivors.length === 1) {
    const winner = survivors[0];
    finishRound(state, winner, `🏆 ${winner.name} survit et remporte la manche No Mercy !`);
    return true;
  }

  if (someoneEliminated && state.players[state.turnIndex]?.eliminated) {
    advanceTurn(state, 1);
  }
  return someoneEliminated;
}

export function canJumpInCard(state, playerId, card) {
  if (!state || state.status !== "playing" || !state.rules?.jumpIn || !card) return false;
  if (state.pendingDraw > 0 || state.pendingRoulette || state.drawnPlayableCardId) return false;
  const current = getCurrentPlayer(state);
  if (current && current.id === playerId) return false;
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated) return false;
  const top = state.discard[state.discard.length - 1];
  if (!top || top.color === "wild" || card.color === "wild") return false;
  return card.color === top.color && card.value === top.value;
}

export function getJumpInCards(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated) return [];
  return player.hand.filter((c) => canJumpInCard(state, playerId, c));
}

export function isCardPlayable(state, playerId, card) {
  if (!state || state.status !== "playing" || !card) return false;
  if (state.pendingRoulette) return false;
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId || current.eliminated) return false;

  if (state.drawnPlayableCardId) {
    return card.id === state.drawnPlayableCardId;
  }

  // Pending draw penalty stack
  if (state.pendingDraw > 0) {
    const stackMode = state.rules?.stackMode || "none";
    const cardPower = DRAW_POWER[card.value] || 0;
    const pendingPower = DRAW_POWER[state.pendingDrawType] || 2;

    if (stackMode === "none") return false;
    if (cardPower === 0) return false;

    if (state.rules.noMercy) {
      // No Mercy rule: can stack any draw card of equal or higher power
      return cardPower >= pendingPower;
    }

    if (stackMode === "all") {
      return true;
    }

    // stackMode === "same": +2 on +2, +4 on +4 (including colored draw4 / wild4 / wildRev4)
    return cardPower === pendingPower;
  }

  // Normal match
  const top = state.discard[state.discard.length - 1];
  if (card.color === "wild") return true;
  if (card.color === state.activeColor) return true;
  if (top && card.value === top.value) return true;
  return false;
}

export function getPlayableCards(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated) return [];
  return player.hand.filter((c) => isCardPlayable(state, playerId, c));
}

export function createUnoGame({ players, stackDraw, rules, teamScores = {}, roundNumber = 1 }) {
  if (!Array.isArray(players) || players.length < 2) {
    throw new Error("Il faut au moins 2 joueurs pour lancer une partie.");
  }

  const normalizedRules = normalizeRules(rules ?? (typeof stackDraw === "boolean" ? { stackDraw } : {}));
  const cardsPerDeck = normalizedRules.noMercy ? 160 : 108;
  const deckCopies = Math.max(1, Math.ceil((players.length * 7 + 40) / cardsPerDeck));
  const deck = shuffle(createDeck({ noMercy: normalizedRules.noMercy, deckCopies }));
  let gamePlayers = players.map((p, idx) => ({
    id: p.id,
    name: p.name,
    isBot: Boolean(p.isBot),
    teamId: normalizedRules.teamsEnabled
      ? (typeof p.teamId === "number" && p.teamId >= 0 && p.teamId < normalizedRules.teamCount ? p.teamId : idx % normalizedRules.teamCount)
      : null,
    hand: [],
    calledUno: false,
    eliminated: false,
    score: Number(p.score) || 0
  }));

  if (normalizedRules.teamsEnabled) {
    gamePlayers = interleavePlayersByTeam(gamePlayers);
  }

  const initTeamScores = {};
  if (normalizedRules.teamsEnabled) {
    for (let t = 0; t < normalizedRules.teamCount; t++) {
      initTeamScores[t] = Number(teamScores?.[t]) || 0;
    }
  }

  const state = {
    roundNumber,
    rules: normalizedRules,
    stackDraw: normalizedRules.stackMode !== "none",
    players: gamePlayers,
    teamScores: initTeamScores,
    deck,
    discard: [],
    turnIndex: Math.floor(Math.random() * gamePlayers.length),
    direction: 1,
    activeColor: "red",
    pendingDraw: 0,
    pendingDrawType: null,
    pendingRoulette: null, // { targetId, casterId }
    drawnPlayableCardId: null,
    unoVulnerableId: null,
    status: "playing",
    winnerId: null,
    winnerTeamId: null,
    roundPoints: 0,
    lastAction: null,
    log: [],
    seq: 1
  };

  for (let i = 0; i < 7; i++) {
    for (const p of state.players) {
      const card = drawOneRaw(state);
      if (card) p.hand.push(card);
    }
  }

  const forbiddenOpeners = new Set(["wild4", "wild6", "wild10", "wildRev4", "wildRoulette", "draw4", "discardAll", "skipAll"]);
  let first = drawOneRaw(state);
  while (first && forbiddenOpeners.has(first.value)) {
    state.deck.unshift(first);
    state.deck = shuffle(state.deck);
    first = drawOneRaw(state);
  }
  if (!first) first = { id: "c_fallback", color: "red", value: "0" };
  state.discard.push(first);
  state.activeColor = first.color === "wild" ? COLORS[Math.floor(Math.random() * COLORS.length)] : first.color;

  const opener = getCurrentPlayer(state);
  const modeLabel = normalizedRules.noMercy ? " (NO MERCY 🔥)" : "";
  pushLog(state, `Manche ${roundNumber} lancée${modeLabel} ! Carte de départ : ${cardLabelFr(first)}.`, "system");

  if (first.value === "reverse") {
    state.direction = -1;
    if (state.players.length === 2) {
      advanceTurn(state, 1);
      pushLog(state, `${opener.name} est passé (Inverser en duel).`, "system");
    } else {
      pushLog(state, `Le sens du jeu est inversé !`, "system");
    }
  } else if (first.value === "skip") {
    pushLog(state, `${opener.name} passe son premier tour.`, "system");
    advanceTurn(state, 1);
  } else if (first.value === "draw2") {
    if (state.rules.stackMode !== "none") {
      state.pendingDraw = 2;
      state.pendingDrawType = "draw2";
      pushLog(state, `Départ +2 ! ${opener.name} doit piocher 2 ou cumuler.`, "system");
    } else {
      for (let i = 0; i < 2; i++) {
        const c = drawOneRaw(state);
        if (c) opener.hand.push(c);
      }
      pushLog(state, `Départ +2 ! ${opener.name} pioche 2 cartes.`, "system");
      advanceTurn(state, 1);
    }
  } else if (first.value === "wild") {
    pushLog(state, `Joker de départ : couleur ${COLOR_LABELS_FR[state.activeColor]}.`, "system");
  }

  state.lastAction = {
    type: "start",
    card: first,
    color: state.activeColor,
    text: `Carte de départ : ${cardLabelFr(first)}`
  };

  return state;
}

export function playCard(state, playerId, cardId, chosenColor = null, swapTargetId = null) {
  if (state.status !== "playing") return { ok: false, error: "La manche est terminée." };
  if (state.pendingRoulette) return { ok: false, error: "Choisissez d'abord la couleur de la Roulette !" };

  const actorIdx = state.players.findIndex((p) => p.id === playerId);
  if (actorIdx === -1 || state.players[actorIdx].eliminated) {
    return { ok: false, error: "Joueur invalide." };
  }
  const actor = state.players[actorIdx];
  const idx = actor.hand.findIndex((c) => c.id === cardId);
  if (idx === -1) return { ok: false, error: "Carte introuvable dans votre main." };
  const card = actor.hand[idx];

  const isMyTurn = state.turnIndex === actorIdx;
  let isJumpIn = false;
  if (isMyTurn) {
    if (!isCardPlayable(state, playerId, card)) {
      return { ok: false, error: "Cette carte ne peut pas être jouée maintenant." };
    }
  } else if (canJumpInCard(state, playerId, card)) {
    isJumpIn = true;
    state.turnIndex = actorIdx;
  } else {
    return { ok: false, error: "Ce n'est pas votre tour." };
  }

  const current = actor;

  let nextColor = card.color;
  if (card.color === "wild") {
    nextColor = COLORS.includes(chosenColor) ? chosenColor : COLORS[0];
  }

  // Remove card from hand & place on discard
  current.hand.splice(idx, 1);
  let discardedCount = 0;
  if (card.value === "discardAll") {
    const kept = [];
    const trashed = [];
    for (const c of current.hand) {
      if (c.color === card.color) trashed.push(c);
      else kept.push(c);
    }
    current.hand = kept;
    if (trashed.length > 0) {
      state.discard.push(...trashed);
      discardedCount = trashed.length;
    }
  }
  state.discard.push(card);
  state.activeColor = nextColor;
  state.drawnPlayableCardId = null;
  state.seq++;

  if (state.unoVulnerableId && state.unoVulnerableId !== current.id) {
    state.unoVulnerableId = null;
  }

  // Check victory BEFORE any swap/rotation
  if (current.hand.length === 0) {
    const pts = finishRound(state, current, null, card, nextColor);
    return { ok: true, event: "win", card, points: pts };
  }

  let actionText = isJumpIn
    ? `⚡ INTERCEPTION ! ${current.name} coupe avec ${cardLabelFr(card)}`
    : `${current.name} joue ${cardLabelFr(card)}`;
  let eventType = isJumpIn ? "jump_in" : "play";
  const canStack = state.rules.stackMode !== "none";
  const drawPow = DRAW_POWER[card.value] || 0;

  if (card.value === "reverse") {
    state.direction *= -1;
    eventType = "action";
    if (activePlayers(state).length === 2) {
      actionText += ` (rejoue !)`;
    } else {
      actionText += ` (sens inversé)`;
      advanceTurn(state, 1);
    }
  } else if (card.value === "skip") {
    const skipped = state.players[nextIndex(state, state.turnIndex, 1)];
    eventType = "action";
    actionText += ` (${skipped.name} passe)`;
    advanceTurn(state, 2);
  } else if (card.value === "skipAll") {
    eventType = "action";
    actionText += ` (tout le monde passe — rejoue !)`;
  } else if (card.value === "discardAll") {
    eventType = "action";
    actionText += discardedCount > 0
      ? ` (${discardedCount + 1} cartes défaussées !)`
      : ` (aucune autre carte ${COLOR_LABELS_FR[card.color]})`;
    advanceTurn(state, 1);
  } else if (card.value === "wildRoulette") {
    const victimIdx = nextIndex(state, state.turnIndex, 1);
    const victim = state.players[victimIdx];
    eventType = "roulette";
    state.pendingRoulette = { targetId: victim.id, casterId: current.id };
    state.turnIndex = victimIdx;
    state.drawnPlayableCardId = null;
    actionText = `🎰 ${current.name} lance la Roulette Couleur sur ${victim.name} !`;
  } else if (drawPow > 0) {
    eventType = "penalty";
    if (card.value === "wildRev4") {
      state.direction *= -1;
      actionText += ` → ${COLOR_LABELS_FR[nextColor]}`;
    } else if (card.color === "wild") {
      actionText += ` → ${COLOR_LABELS_FR[nextColor]}`;
    }

    if (canStack) {
      state.pendingDraw += drawPow;
      state.pendingDrawType = card.value;
      actionText += ` (cumul : +${state.pendingDraw} !)`;
      advanceTurn(state, 1);
    } else {
      const victim = state.players[nextIndex(state, state.turnIndex, 1)];
      for (let i = 0; i < drawPow; i++) {
        const c = drawOneRaw(state);
        if (c) victim.hand.push(c);
      }
      victim.calledUno = false;
      actionText += ` (${victim.name} pioche ${drawPow})`;
      advanceTurn(state, 2);
      pushLog(state, actionText, eventType);
      state.lastAction = { type: eventType, playerId: current.id, card, color: nextColor, text: actionText };
      checkMercyEliminations(state);
      return { ok: true, event: eventType, card, color: nextColor };
    }
  } else if (card.value === "wild") {
    eventType = "wild";
    actionText += ` → ${COLOR_LABELS_FR[nextColor]}`;
    advanceTurn(state, 1);
  } else if (state.rules.sevenZero && card.value === "0") {
    eventType = "action";
    const alive = activePlayers(state);
    if (alive.length > 1) {
      const hands = alive.map((p) => p.hand);
      const n = alive.length;
      for (let i = 0; i < n; i++) {
        const fromIdx = (i - state.direction + n) % n;
        alive[i].hand = hands[fromIdx];
        alive[i].calledUno = false;
      }
      actionText += ` (rotation des mains !)`;
    }
    advanceTurn(state, 1);
  } else if (state.rules.sevenZero && card.value === "7") {
    const opponents = state.players.filter((p) => p.id !== current.id && !p.eliminated);
    let target = swapTargetId ? opponents.find((p) => p.id === swapTargetId) : null;
    if (!target && opponents.length > 0) {
      target = [...opponents].sort((a, b) => a.hand.length - b.hand.length)[0];
    }
    if (target) {
      const tmp = current.hand;
      current.hand = target.hand;
      target.hand = tmp;
      current.calledUno = false;
      target.calledUno = false;
      eventType = "action";
      actionText += ` (échange avec ${target.name} !)`;
    }
    advanceTurn(state, 1);
  } else {
    advanceTurn(state, 1);
  }

  // Update UNO vulnerability
  if (state.rules.unoPenalty && !current.eliminated && current.hand.length === 1) {
    if (!current.calledUno) state.unoVulnerableId = current.id;
  } else {
    if (current.hand.length !== 1) current.calledUno = false;
    if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;
  }

  pushLog(state, actionText, eventType);
  state.lastAction = {
    type: eventType,
    playerId: current.id,
    card,
    color: nextColor,
    discardedCount,
    jumpIn: isJumpIn,
    text: actionText
  };

  return { ok: true, event: eventType, card, color: nextColor, jumpIn: isJumpIn };
}

export function resolveRoulette(state, targetId, chosenColor) {
  if (state.status !== "playing") return { ok: false, error: "La manche est terminée." };
  if (!state.pendingRoulette || state.pendingRoulette.targetId !== targetId) {
    return { ok: false, error: "Aucune roulette en attente." };
  }
  const victim = state.players.find((p) => p.id === targetId);
  if (!victim || victim.eliminated) {
    state.pendingRoulette = null;
    return { ok: false };
  }
  const color = COLORS.includes(chosenColor) ? chosenColor : COLORS[0];
  const limit = state.rules.mercyLimit || MERCY_LIMIT;

  state.activeColor = color;
  state.pendingRoulette = null;
  state.seq++;

  let drawn = 0;
  while (drawn < 40) {
    const c = drawOneRaw(state);
    if (!c) break;
    victim.hand.push(c);
    drawn++;
    if (state.rules.noMercy && victim.hand.length >= limit) break;
    if (c.color === color) break;
  }
  victim.calledUno = false;
  if (state.unoVulnerableId === victim.id) state.unoVulnerableId = null;

  const msg = `🎰 ${victim.name} choisit ${COLOR_LABELS_FR[color]} et pioche ${drawn} carte${drawn > 1 ? "s" : ""} !`;
  pushLog(state, msg, "penalty");
  state.lastAction = { type: "roulette_draw", playerId: victim.id, color, count: drawn, text: msg };
  advanceTurn(state, 1);
  checkMercyEliminations(state);
  return { ok: true, event: "penalty_draw", color, count: drawn };
}

export function drawFromDeck(state, playerId) {
  if (state.status !== "playing") return { ok: false, error: "La manche est terminée." };
  if (state.pendingRoulette) return { ok: false, error: "Choisissez d'abord la couleur de la Roulette !" };
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId || current.eliminated) {
    return { ok: false, error: "Ce n'est pas votre tour." };
  }
  if (state.drawnPlayableCardId) {
    return { ok: false, error: "Vous avez déjà pioché une carte jouable." };
  }

  state.seq++;

  // Absorb accumulated penalty stack
  if (state.pendingDraw > 0) {
    const count = state.pendingDraw;
    const drawn = [];
    for (let i = 0; i < count; i++) {
      const c = drawOneRaw(state);
      if (c) {
        current.hand.push(c);
        drawn.push(c);
      }
    }
    current.calledUno = false;
    if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;
    state.pendingDraw = 0;
    state.pendingDrawType = null;
    const msg = `${current.name} pioche ${drawn.length} cartes (pénalité).`;
    pushLog(state, msg, "penalty");
    state.lastAction = { type: "penalty_draw", playerId: current.id, count: drawn.length, text: msg };
    advanceTurn(state, 1);
    checkMercyEliminations(state);
    return { ok: true, event: "penalty_draw", count: drawn.length, canPlayDrawn: false };
  }

  // Draw until playable
  if (state.rules.drawUntilPlayable) {
    let drawnCount = 0;
    let lastPlayable = null;
    while (drawnCount < 40) {
      const c = drawOneRaw(state);
      if (!c) break;
      current.hand.push(c);
      drawnCount++;
      if (state.rules.noMercy && current.hand.length >= (state.rules.mercyLimit || MERCY_LIMIT)) {
        break;
      }
      if (isCardPlayable(state, playerId, c)) {
        lastPlayable = c;
        break;
      }
    }
    current.calledUno = false;
    if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;

    if (state.rules.noMercy && current.hand.length >= (state.rules.mercyLimit || MERCY_LIMIT)) {
      checkMercyEliminations(state);
      return { ok: true, event: "eliminated", count: drawnCount, canPlayDrawn: false };
    }

    if (lastPlayable) {
      state.drawnPlayableCardId = lastPlayable.id;
      const msg = drawnCount === 1
        ? `${current.name} pioche 1 carte jouable.`
        : `${current.name} pioche ${drawnCount} cartes jusqu'à pouvoir jouer.`;
      pushLog(state, msg, "draw");
      state.lastAction = { type: "draw", playerId: current.id, count: drawnCount, text: msg };
      return { ok: true, event: "draw_playable", card: lastPlayable, count: drawnCount, canPlayDrawn: true };
    }

    const msg = drawnCount > 0
      ? `${current.name} pioche ${drawnCount} carte(s) et passe.`
      : `La pioche est vide, ${current.name} passe.`;
    pushLog(state, msg, "draw");
    state.lastAction = { type: "draw_pass", playerId: current.id, count: drawnCount, text: msg };
    advanceTurn(state, 1);
    return { ok: true, event: "draw_pass", count: drawnCount, canPlayDrawn: false };
  }

  // Normal single draw
  const card = drawOneRaw(state);
  if (!card) {
    pushLog(state, `La pioche est vide, ${current.name} passe.`, "system");
    advanceTurn(state, 1);
    return { ok: true, event: "pass", count: 0, canPlayDrawn: false };
  }

  current.hand.push(card);
  current.calledUno = false;
  if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;

  if (state.rules.noMercy && current.hand.length >= (state.rules.mercyLimit || MERCY_LIMIT)) {
    checkMercyEliminations(state);
    return { ok: true, event: "eliminated", count: 1, canPlayDrawn: false };
  }

  const canPlay = isCardPlayable(state, playerId, card);
  if (canPlay) {
    state.drawnPlayableCardId = card.id;
    const msg = `${current.name} pioche une carte.`;
    pushLog(state, msg, "draw");
    state.lastAction = { type: "draw", playerId: current.id, count: 1, text: msg };
    return { ok: true, event: "draw_playable", card, count: 1, canPlayDrawn: true };
  }

  const msg = `${current.name} pioche une carte et passe.`;
  pushLog(state, msg, "draw");
  state.lastAction = { type: "draw_pass", playerId: current.id, count: 1, text: msg };
  advanceTurn(state, 1);
  return { ok: true, event: "draw_pass", count: 1, canPlayDrawn: false };
}

export function passAfterDraw(state, playerId) {
  if (state.status !== "playing") return { ok: false, error: "La manche est terminée." };
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId || current.eliminated) return { ok: false, error: "Ce n'est pas votre tour." };
  if (!state.drawnPlayableCardId) return { ok: false, error: "Vous devez d'abord piocher." };

  state.seq++;
  const msg = `${current.name} garde la carte piochée et passe.`;
  pushLog(state, msg, "draw");
  state.lastAction = { type: "pass", playerId: current.id, text: msg };
  advanceTurn(state, 1);
  return { ok: true };
}

export function callUno(state, playerId) {
  if (state.status !== "playing") return { ok: false };
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated) return { ok: false };
  if (player.hand.length > 2) return { ok: false, error: "Vous avez trop de cartes pour dire UNO !" };
  if (player.calledUno) return { ok: true, already: true };

  player.calledUno = true;
  if (state.unoVulnerableId === player.id) state.unoVulnerableId = null;
  state.seq++;
  const msg = `${player.name} crie UNO !`;
  pushLog(state, msg, "uno");
  state.lastAction = { type: "uno", playerId: player.id, text: msg };
  return { ok: true };
}

export function catchUno(state, catcherId, targetId = null) {
  if (state.status !== "playing" || !state.rules.unoPenalty) return { ok: false };
  const catcher = state.players.find((p) => p.id === catcherId);
  const tid = targetId || state.unoVulnerableId;
  if (!catcher || catcher.eliminated || !tid || tid === catcherId) return { ok: false };
  const target = state.players.find((p) => p.id === tid);
  if (!target || target.eliminated || target.hand.length !== 1 || target.calledUno) return { ok: false };
  if (state.rules.teamsEnabled && catcher.teamId !== null && catcher.teamId === target.teamId) {
    return { ok: false, error: "Impossible de pénaliser un coéquipier !" };
  }

  for (let i = 0; i < 2; i++) {
    const c = drawOneRaw(state);
    if (c) target.hand.push(c);
  }
  target.calledUno = false;
  state.unoVulnerableId = null;
  state.seq++;
  const msg = `Contre-UNO ! ${catcher.name} pénalise ${target.name} (+2 cartes).`;
  pushLog(state, msg, "uno");
  state.lastAction = { type: "catch_uno", playerId: catcherId, targetId: target.id, text: msg };
  return { ok: true, targetId: target.id };
}

export function serializeForPlayer(state, viewerId) {
  const current = getCurrentPlayer(state);
  const viewer = state.players.find((p) => p.id === viewerId);
  const playableIds =
    viewer && !viewer.eliminated && state.status === "playing" && current?.id === viewerId
      ? getPlayableCards(state, viewerId).map((c) => c.id)
      : [];
  const jumpInIds =
    viewer && !viewer.eliminated && state.status === "playing" && current?.id !== viewerId
      ? getJumpInCards(state, viewerId).map((c) => c.id)
      : [];

  return {
    roundNumber: state.roundNumber,
    rules: { ...state.rules },
    mercyLimit: state.rules.noMercy ? (state.rules.mercyLimit || MERCY_LIMIT) : null,
    stackDraw: state.rules.stackMode !== "none",
    status: state.status,
    winnerId: state.winnerId,
    winnerTeamId: state.winnerTeamId ?? null,
    teamScores: state.teamScores ? { ...state.teamScores } : {},
    roundPoints: state.roundPoints,
    turnIndex: state.turnIndex,
    currentPlayerId: current?.id || null,
    direction: state.direction,
    activeColor: state.activeColor,
    pendingDraw: state.pendingDraw,
    pendingDrawType: state.pendingDrawType,
    pendingRoulette: state.pendingRoulette ? { ...state.pendingRoulette } : null,
    deckCount: state.deck.length,
    topDiscard: state.discard.slice(-3),
    drawnPlayableCardId: current?.id === viewerId ? state.drawnPlayableCardId : null,
    unoVulnerableId: state.unoVulnerableId,
    lastAction: state.lastAction,
    log: state.log.slice(-30),
    playableIds,
    jumpInIds,
    myHand: viewer ? viewer.hand : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      teamId: p.teamId ?? null,
      eliminated: Boolean(p.eliminated),
      cardCount: p.hand.length,
      calledUno: p.calledUno,
      score: p.score
    }))
  };
}

// ============================================================
// Smart AI Move Selector
// ============================================================

function pickBestColor(hand) {
  const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const c of hand) {
    if (COLORS.includes(c.color)) counts[c.color]++;
  }
  let best = "red";
  let bestCount = -1;
  for (const col of COLORS) {
    if (counts[col] > bestCount) {
      bestCount = counts[col];
      best = col;
    }
  }
  return best;
}

export function chooseAIMove(state, botId) {
  const bot = state.players.find((p) => p.id === botId);
  if (!bot || bot.eliminated || state.status !== "playing") return null;
  const current = getCurrentPlayer(state);
  if (!current || current.id !== botId) return null;

  // Resolve Roulette Color if targeted
  if (state.pendingRoulette?.targetId === botId) {
    return { type: "roulette", chosenColor: pickBestColor(bot.hand) };
  }

  const playable = getPlayableCards(state, botId);

  if (state.drawnPlayableCardId) {
    const drawn = playable.find((c) => c.id === state.drawnPlayableCardId);
    if (drawn) {
      const color = drawn.color === "wild" ? pickBestColor(bot.hand) : null;
      return { type: "play", cardId: drawn.id, chosenColor: color, callUno: state.rules.unoPenalty && bot.hand.length === 2 };
    }
    return { type: "pass" };
  }

  if (playable.length === 0) {
    return { type: "draw" };
  }

  const nextPlayer = state.players[nextIndex(state, state.turnIndex, 1)];
  const nextIsLow = nextPlayer && nextPlayer.hand.length <= 2;
  const nextIsTeammate = Boolean(state.rules.teamsEnabled && nextPlayer && nextPlayer.teamId === bot.teamId);

  const scored = playable.map((card) => {
    let score = 0;
    if (card.value === "discardAll") {
      const sameColorCount = bot.hand.filter((c) => c.color === card.color).length;
      score += 40 + sameColorCount * 16;
    }
    if (card.value === "skipAll") score += 62;
    if (DRAW_POWER[card.value]) {
      if (state.pendingDraw > 0) score += 95;
      else if (nextIsTeammate) score -= 45;
      else score += nextIsLow ? 95 : 46 + DRAW_POWER[card.value] * 3;
    }
    if (card.value === "skip") {
      score += nextIsTeammate ? -35 : nextIsLow ? 75 : 35;
    }
    if (card.value === "reverse") score += nextIsLow ? 75 : 35;
    if (card.color === state.activeColor && card.color !== "wild") score += 25;
    if (/^[0-9]$/.test(card.value)) score += Number(card.value) + 18;
    if (card.value === "wild") score += playable.length === 1 ? 50 : 8;
    if (card.value === "wild6" || card.value === "wild10") score += state.pendingDraw > 0 ? 98 : nextIsTeammate ? -30 : 22;
    score += Math.random() * 6;
    return { card, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0].card;
  const chosenColor = chosen.color === "wild" ? pickBestColor(bot.hand.filter((c) => c.id !== chosen.id)) : null;
  let swapTargetId = null;
  if (state.rules.sevenZero && chosen.value === "7") {
    const alive = state.players.filter((p) => p.id !== bot.id && !p.eliminated);
    const enemyOpps = state.rules.teamsEnabled ? alive.filter((p) => p.teamId !== bot.teamId) : alive;
    const pool = enemyOpps.length > 0 ? enemyOpps : alive;
    if (pool.length > 0) {
      swapTargetId = [...pool].sort((a, b) => a.hand.length - b.hand.length)[0].id;
    }
  }
  const shouldCallUno = Boolean(state.rules.unoPenalty) && bot.hand.length === 2 && Math.random() < 0.85;

  return { type: "play", cardId: chosen.id, chosenColor, swapTargetId, callUno: shouldCallUno };
}
