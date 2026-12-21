// Pure ES module UNO engine & AI (shared between server.js and browser).

export const COLORS = ["red", "blue", "green", "yellow"];

export const COLOR_LABELS_FR = {
  red: "Rouge",
  blue: "Bleu",
  green: "Vert",
  yellow: "Jaune"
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
  wild: 50,
  wild4: 50
};

export const BOT_NAMES = ["Nova", "Atlas", "Lumi", "Orion", "Zéphyr", "Sora", "Kael"];

export const DEFAULT_RULES = {
  stackMode: "same", // "none" | "same" (+2/+2 & +4/+4) | "all" (any +2/+4)
  drawUntilPlayable: false,
  sevenZero: false,
  unoPenalty: true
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
  return {
    stackMode,
    drawUntilPlayable: Boolean(src.drawUntilPlayable),
    sevenZero: Boolean(src.sevenZero),
    unoPenalty: src.unoPenalty === undefined ? DEFAULT_RULES.unoPenalty : Boolean(src.unoPenalty)
  };
}

export function cardLabelFr(card) {
  if (!card) return "";
  if (card.value === "wild") return "Joker";
  if (card.value === "wild4") return "Joker +4";
  const col = COLOR_LABELS_FR[card.color] || "";
  if (card.value === "skip") return `Passer ${col}`;
  if (card.value === "reverse") return `Inverser ${col}`;
  if (card.value === "draw2") return `+2 ${col}`;
  return `${card.value} ${col}`;
}

export function createDeck() {
  const deck = [];
  let seq = 1;
  const push = (color, value) => {
    deck.push({ id: `c_${seq++}`, color, value });
  };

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
  }
  for (let i = 0; i < 4; i++) {
    push("wild", "wild");
    push("wild", "wild4");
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

function nextIndex(state, fromIndex = state.turnIndex, steps = 1) {
  const n = state.players.length;
  return (fromIndex + state.direction * steps + n * 100) % n;
}

function advanceTurn(state, steps = 1) {
  state.turnIndex = nextIndex(state, state.turnIndex, steps);
  state.drawnPlayableCardId = null;
}

function pushLog(state, text, type = "action") {
  state.log.push({ id: `l_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, type, ts: Date.now() });
  if (state.log.length > 60) state.log.shift();
}

export function getCurrentPlayer(state) {
  return state.players[state.turnIndex] || null;
}

export function isCardPlayable(state, playerId, card) {
  if (!state || state.status !== "playing" || !card) return false;
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId) return false;

  // If the player just drew 1 playable card, only that card can be played (or pass)
  if (state.drawnPlayableCardId) {
    return card.id === state.drawnPlayableCardId;
  }

  // Pending draw penalty stack
  if (state.pendingDraw > 0) {
    const stackMode = state.rules?.stackMode || "none";
    if (stackMode === "none") return false;
    if (stackMode === "all") {
      return card.value === "draw2" || card.value === "wild4";
    }
    // stackMode === "same": +2 only on +2, +4 only on +4
    if (state.pendingDrawType === "draw2") {
      return card.value === "draw2";
    }
    if (state.pendingDrawType === "wild4") {
      return card.value === "wild4";
    }
    return false;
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
  if (!player) return [];
  return player.hand.filter((c) => isCardPlayable(state, playerId, c));
}

function calculateRoundPoints(state, winnerId) {
  let total = 0;
  for (const p of state.players) {
    if (p.id === winnerId) continue;
    for (const c of p.hand) {
      total += CARD_POINTS[c.value] || 0;
    }
  }
  return total;
}

export function createUnoGame({ players, stackDraw, rules, roundNumber = 1 }) {
  if (!Array.isArray(players) || players.length < 2) {
    throw new Error("Il faut au moins 2 joueurs pour lancer une partie.");
  }

  const normalizedRules = normalizeRules(rules ?? (typeof stackDraw === "boolean" ? { stackDraw } : {}));
  const deck = shuffle(createDeck());
  const gamePlayers = players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: Boolean(p.isBot),
    hand: [],
    calledUno: false,
    score: Number(p.score) || 0
  }));

  const state = {
    roundNumber,
    rules: normalizedRules,
    stackDraw: normalizedRules.stackMode !== "none",
    players: gamePlayers,
    deck,
    discard: [],
    turnIndex: Math.floor(Math.random() * gamePlayers.length),
    direction: 1, // 1 = clockwise, -1 = counter-clockwise
    activeColor: "red",
    pendingDraw: 0,
    pendingDrawType: null,
    drawnPlayableCardId: null,
    unoVulnerableId: null,
    status: "playing", // "playing" | "finished"
    winnerId: null,
    roundPoints: 0,
    lastAction: null,
    log: [],
    seq: 1
  };

  // Deal 7 cards each
  for (let i = 0; i < 7; i++) {
    for (const p of state.players) {
      const card = drawOneRaw(state);
      if (card) p.hand.push(card);
    }
  }

  // Flip opening card (never start with wild4)
  let first = drawOneRaw(state);
  while (first && first.value === "wild4") {
    state.deck.unshift(first);
    state.deck = shuffle(state.deck);
    first = drawOneRaw(state);
  }
  if (!first) first = { id: "c_fallback", color: "red", value: "0" };
  state.discard.push(first);
  state.activeColor = first.color === "wild" ? COLORS[Math.floor(Math.random() * COLORS.length)] : first.color;

  const opener = getCurrentPlayer(state);
  pushLog(state, `Manche ${roundNumber} lancée ! Carte de départ : ${cardLabelFr(first)}.`, "system");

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
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId) return { ok: false, error: "Ce n'est pas votre tour." };

  const idx = current.hand.findIndex((c) => c.id === cardId);
  if (idx === -1) return { ok: false, error: "Carte introuvable dans votre main." };
  const card = current.hand[idx];

  if (!isCardPlayable(state, playerId, card)) {
    return { ok: false, error: "Cette carte ne peut pas être jouée maintenant." };
  }

  let nextColor = card.color;
  if (card.color === "wild") {
    nextColor = COLORS.includes(chosenColor) ? chosenColor : COLORS[0];
  }

  // Remove card from hand & place on discard
  current.hand.splice(idx, 1);
  state.discard.push(card);
  state.activeColor = nextColor;
  state.drawnPlayableCardId = null;
  state.seq++;

  // Clear previous vulnerable flag when turn advances
  if (state.unoVulnerableId && state.unoVulnerableId !== current.id) {
    state.unoVulnerableId = null;
  }

  // Check victory BEFORE any 7-0 swap/rotation
  if (current.hand.length === 0) {
    const pts = calculateRoundPoints(state, current.id);
    current.score += pts;
    state.status = "finished";
    state.winnerId = current.id;
    state.roundPoints = pts;
    state.pendingDraw = 0;
    state.pendingDrawType = null;
    state.unoVulnerableId = null;
    const msg = `${current.name} remporte la manche (+${pts} pts) !`;
    pushLog(state, msg, "win");
    state.lastAction = {
      type: "win",
      playerId: current.id,
      card,
      color: nextColor,
      points: pts,
      text: msg
    };
    return { ok: true, event: "win", card, points: pts };
  }

  // Apply card effects
  let actionText = `${current.name} joue ${cardLabelFr(card)}`;
  let eventType = "play";
  const canStack = state.rules.stackMode !== "none";

  if (card.value === "reverse") {
    state.direction *= -1;
    eventType = "action";
    if (state.players.length === 2) {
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
  } else if (card.value === "draw2") {
    eventType = "penalty";
    if (canStack) {
      state.pendingDraw += 2;
      state.pendingDrawType = "draw2";
      actionText += ` (cumul : +${state.pendingDraw} !)`;
      advanceTurn(state, 1);
    } else {
      const victim = state.players[nextIndex(state, state.turnIndex, 1)];
      for (let i = 0; i < 2; i++) {
        const c = drawOneRaw(state);
        if (c) victim.hand.push(c);
      }
      victim.calledUno = false;
      actionText += ` (${victim.name} pioche 2)`;
      advanceTurn(state, 2);
    }
  } else if (card.value === "wild") {
    eventType = "wild";
    actionText += ` → ${COLOR_LABELS_FR[nextColor]}`;
    advanceTurn(state, 1);
  } else if (card.value === "wild4") {
    eventType = "penalty";
    actionText += ` → ${COLOR_LABELS_FR[nextColor]}`;
    if (canStack) {
      state.pendingDraw += 4;
      state.pendingDrawType = "wild4";
      actionText += ` (cumul : +${state.pendingDraw} !)`;
      advanceTurn(state, 1);
    } else {
      const victim = state.players[nextIndex(state, state.turnIndex, 1)];
      for (let i = 0; i < 4; i++) {
        const c = drawOneRaw(state);
        if (c) victim.hand.push(c);
      }
      victim.calledUno = false;
      actionText += ` (${victim.name} pioche 4)`;
      advanceTurn(state, 2);
    }
  } else if (state.rules.sevenZero && card.value === "0") {
    // Rotate all hands by 1 seat in current direction
    eventType = "action";
    const hands = state.players.map((p) => p.hand);
    const n = state.players.length;
    for (let i = 0; i < n; i++) {
      const fromIdx = (i - state.direction + n) % n;
      state.players[i].hand = hands[fromIdx];
      state.players[i].calledUno = false;
    }
    actionText += ` (rotation des mains !)`;
    advanceTurn(state, 1);
  } else if (state.rules.sevenZero && card.value === "7") {
    // Swap hand with target opponent (fewest cards fallback if omitted)
    const opponents = state.players.filter((p) => p.id !== current.id);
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

  // Update UNO vulnerability AFTER 7-0 swaps/rotations (respecting unoPenalty rule)
  if (state.rules.unoPenalty && current.hand.length === 1) {
    if (!current.calledUno) {
      state.unoVulnerableId = current.id;
    }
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
    text: actionText
  };

  return { ok: true, event: eventType, card, color: nextColor };
}

export function drawFromDeck(state, playerId) {
  if (state.status !== "playing") return { ok: false, error: "La manche est terminée." };
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId) return { ok: false, error: "Ce n'est pas votre tour." };
  if (state.drawnPlayableCardId) {
    return { ok: false, error: "Vous avez déjà pioché une carte jouable." };
  }

  state.seq++;

  // Must absorb accumulated penalty stack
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
    return { ok: true, event: "penalty_draw", count: drawn.length, canPlayDrawn: false };
  }

  // Normal draw (single card, OR draw-until-playable if enabled)
  if (state.rules.drawUntilPlayable) {
    let drawnCount = 0;
    let lastPlayable = null;
    while (drawnCount < 40) {
      const c = drawOneRaw(state);
      if (!c) break;
      current.hand.push(c);
      drawnCount++;
      if (isCardPlayable(state, playerId, c)) {
        lastPlayable = c;
        break;
      }
    }
    current.calledUno = false;
    if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;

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

  const card = drawOneRaw(state);
  if (!card) {
    pushLog(state, `La pioche est vide, ${current.name} passe.`, "system");
    advanceTurn(state, 1);
    return { ok: true, event: "pass", count: 0, canPlayDrawn: false };
  }

  current.hand.push(card);
  current.calledUno = false;
  if (state.unoVulnerableId === current.id) state.unoVulnerableId = null;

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
  if (!current || current.id !== playerId) return { ok: false, error: "Ce n'est pas votre tour." };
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
  if (!player) return { ok: false };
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
  if (!catcher || !tid || tid === catcherId) return { ok: false };
  const target = state.players.find((p) => p.id === tid);
  if (!target || target.hand.length !== 1 || target.calledUno) return { ok: false };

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
    viewer && state.status === "playing" && current?.id === viewerId
      ? getPlayableCards(state, viewerId).map((c) => c.id)
      : [];

  return {
    roundNumber: state.roundNumber,
    rules: { ...state.rules },
    stackDraw: state.rules.stackMode !== "none",
    status: state.status,
    winnerId: state.winnerId,
    roundPoints: state.roundPoints,
    turnIndex: state.turnIndex,
    currentPlayerId: current?.id || null,
    direction: state.direction,
    activeColor: state.activeColor,
    pendingDraw: state.pendingDraw,
    pendingDrawType: state.pendingDrawType,
    deckCount: state.deck.length,
    topDiscard: state.discard.slice(-3),
    drawnPlayableCardId: current?.id === viewerId ? state.drawnPlayableCardId : null,
    unoVulnerableId: state.unoVulnerableId,
    lastAction: state.lastAction,
    log: state.log.slice(-30),
    playableIds,
    myHand: viewer ? viewer.hand : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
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
  if (!bot || state.status !== "playing") return null;
  const current = getCurrentPlayer(state);
  if (!current || current.id !== botId) return null;

  const playable = getPlayableCards(state, botId);

  // If bot drew a playable card, play it most of the time
  if (state.drawnPlayableCardId) {
    const drawn = playable.find((c) => c.id === state.drawnPlayableCardId);
    if (drawn) {
      const color = drawn.color === "wild" ? pickBestColor(bot.hand) : null;
      return { type: "play", cardId: drawn.id, chosenColor: color, callUno: bot.hand.length === 2 };
    }
    return { type: "pass" };
  }

  if (playable.length === 0) {
    return { type: "draw" };
  }

  // Score candidate cards
  const nextPlayer = state.players[nextIndex(state, state.turnIndex, 1)];
  const nextIsLow = nextPlayer && nextPlayer.hand.length <= 2;

  const scored = playable.map((card) => {
    let score = 0;
    if (card.value === "draw2") score += nextIsLow ? 90 : 45;
    if (card.value === "skip" || card.value === "reverse") score += nextIsLow ? 75 : 35;
    if (card.color === state.activeColor && card.color !== "wild") score += 25;
    if (/^[0-9]$/.test(card.value)) score += Number(card.value) + 18;
    // Save wild / wild4 if we have normal cards
    if (card.value === "wild") score += playable.length === 1 ? 50 : 8;
    if (card.value === "wild4") score += nextIsLow || state.pendingDraw > 0 ? 60 : 4;
    score += Math.random() * 6;
    return { card, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0].card;
  const chosenColor = chosen.color === "wild" ? pickBestColor(bot.hand.filter((c) => c.id !== chosen.id)) : null;
  let swapTargetId = null;
  if (state.rules.sevenZero && chosen.value === "7") {
    const opps = state.players.filter((p) => p.id !== bot.id);
    if (opps.length > 0) {
      swapTargetId = [...opps].sort((a, b) => a.hand.length - b.hand.length)[0].id;
    }
  }
  // Call UNO 85% of the time before dropping to 1 card (leaves occasional Counter-UNO fun)
  const shouldCallUno = Boolean(state.rules.unoPenalty) && bot.hand.length === 2 && Math.random() < 0.85;

  return { type: "play", cardId: chosen.id, chosenColor, swapTargetId, callUno: shouldCallUno };
}
