const {
  getOpponentId,
  initializeGameState,
  setInitialBet,
  startRound,
  dealHiddenCardToPlayer,
  dealShownCardToPlayer,
  dealTrumpsToPlayer,
  determineStartingPlayer,
  hit,
  stand,
  guessTotal,
  playTrump,
  resolveRound,
  applyKillerResult,
  getTrumpDisplayInfo,
  createDeck,
  shuffleDeck,
  TRUMP_DEFINITIONS,
  isBusted,
  forceKillerDeath,
  createKillerState,
  BOMB_TOTAL_WIRES,
} = require('./gameLogic');

const {
  TUTORIAL_SCRIPTS,
} = require('./tutorialScripts');

const {
  getBotPlay,
  getBotIntent,
  getRandomBotName,
  calculateBestMove,
  chooseBestTrumpIndex,
  getBotTrumpThreshold,
  MAX_TRUMPS_PER_TURN,
  NUMBER_TRUMP_VALUES,
  generateRealisticUsername,
  computeSecretBotThinkDelay,
  computeSecretBotTrumpStepDelay,
  computeSecretBotFollowThroughDelay,
  computeSecretBotRoundStartDelay,
} = require('./botLogic');

const GAME_HARD_CAP_MS = 1 * 60 * 60 * 1000; // 1 hour hard cap

const rooms = {}; // All active game rooms

const STANDARD_BASE_TIME_MS = 30000;
const BLITZ_BASE_TIME_MS = 45000;
const BLITZ_TRUMP_BONUS_MS = 10000;
const TRUMP_TOAST_GRACE_MS = 2500;
const BOT_TRUMP_STEP_DELAY_MS = TRUMP_TOAST_GRACE_MS;
const KILLER_TYPES = ['saw', 'chair', 'bomb'];
const KILLER_VOTE_TIME_MS = 20000;
const GAME_OVER_CLOSE_MS = 120 * 1000;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++)
    code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function createRoom(isPublic = false, perfectBotPlays = false, timerEnabled = true) {
  let code = generateRoomCode();
  while (rooms[code]) code = generateRoomCode();

  rooms[code] = {
    code,
    players: [],
    nextPlayerId: 0,
    gameState: null,
    started: false,
    lastActivity: Date.now(),
    hostId: null,
    lastSetWinnerId: null,
    isPublic: isPublic,
    assistMode: false,
    isTutorial: false,
    perfectBotPlays: perfectBotPlays,
    turnTimer: null,
    timerEnabled: timerEnabled,
    closing: false,
    hardCapTimer: null,
    blitzTimeRemaining: {},
    botMemory: {},
    killerVotes: {},
    killerVoteTimer: null,
    matchmakingTimer: null,
  };

  return rooms[code];
}

function joinRoom(code, playerName, socketId, token = null, deviceId = null) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (room.started) return { error: 'Game already started' };
  if (room.players.length >= 2) return { error: 'Room is full' };
  const existingPlayer = room.players.find(p =>
    (token && p.reconnectToken === token) ||
    (deviceId && p.deviceId === deviceId)
  );
  if (existingPlayer) {
    existingPlayer.socketId = socketId;
    existingPlayer.isConnected = true;
    existingPlayer.status = 'connected';
    existingPlayer.reconnectToken = token;
    return { success: true, player: existingPlayer, room };
  }
  const player = {
    id: room.nextPlayerId++,
    name: playerName,
    socketId,
    deviceId,
    status: "connected",
    reconnectToken: token,
    cardCount: 0,
    disconnectTimer: null,
    isConnected: true,
  };
  room.players.push(player);
  if (room.players.length === 1) room.hostId = player.id;
  room.lastActivity = Date.now();
  return { success: true, player, room };
}

function castKillerBan(code, playerId, killerType) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (!room.isPublic) return { error: 'This room does not use killer voting' };
  if (room.started) return { error: 'Game already started' };
  if (!KILLER_TYPES.includes(killerType)) return { error: 'Invalid killer type' };
  if (!room.players.some(p => p.id === playerId)) return { error: 'Not in this room' };

  room.killerVotes[playerId] = killerType;

  const voterIds = room.players.map(p => p.id);
  const allVoted = voterIds.length === 2 && voterIds.every(id => room.killerVotes[id] !== undefined);
  if (!allVoted) {
    return { success: true, resolved: false };
  }

  const banned = new Set(voterIds.map(id => room.killerVotes[id]));
  let remaining = KILLER_TYPES.filter(k => !banned.has(k));
  if (remaining.length === 0) remaining = KILLER_TYPES; // safety net, shouldn't happen
  const resolvedKiller = remaining[Math.floor(Math.random() * remaining.length)];

  return { success: true, resolved: true, killerType: resolvedKiller };
}

const MATCHMAKING_FALLBACK_MIN_MS = 15000;
const MATCHMAKING_FALLBACK_MAX_MS = 25000;
const MATCHMAKING_FALLBACK_PER_PLAYER_MS = 1200; // small nudge per other human online right now
const MATCHMAKING_FALLBACK_MAX_BONUS_MS = 10000; // caps it so a busier site never makes anyone wait too long

function getOnlineHumanCount() {
  return Object.values(rooms).reduce(
    (sum, r) => sum + r.players.filter(p => !p.isBot && p.isConnected).length,
    0
  );
}

function scheduleMatchmakingFallback(code, onNoOpponentFound) {
  const room = rooms[code];
  if (!room || !room.isPublic || room.started || room.closing) return;
  if (room.players.length !== 1) return;
  if (room.matchmakingTimer) clearTimeout(room.matchmakingTimer);

  const othersOnline = Math.max(0, getOnlineHumanCount() - 1);
  const bonus = Math.min(othersOnline * MATCHMAKING_FALLBACK_PER_PLAYER_MS, MATCHMAKING_FALLBACK_MAX_BONUS_MS);
  const delay = MATCHMAKING_FALLBACK_MIN_MS + bonus + Math.random() * (MATCHMAKING_FALLBACK_MAX_MS - MATCHMAKING_FALLBACK_MIN_MS);

  room.matchmakingTimer = setTimeout(() => {
    const r = rooms[code];
    if (!r || r.started || r.closing) return;
    r.matchmakingTimer = null;
    if (r.players.length !== 1) return;
    onNoOpponentFound(code);
  }, delay);
}

function clearMatchmakingFallback(code) {
  const room = rooms[code];
  if (room && room.matchmakingTimer) {
    clearTimeout(room.matchmakingTimer);
    room.matchmakingTimer = null;
  }
}

function startKillerVoteTimer(code, onResolved) {
  const room = rooms[code];
  if (!room || !room.isPublic || room.started || room.closing) return;
  if (room.players.length !== 2) return;
  if (room.killerVoteTimer) clearTimeout(room.killerVoteTimer);

  room.killerVoteTimer = setTimeout(() => {
    const r = rooms[code];
    if (!r || r.started || r.closing) return;
    r.killerVoteTimer = null;
    if (r.players.length !== 2) return;

    const voterIds = r.players.map(p => p.id);
    const banned = new Set(voterIds.map(id => r.killerVotes[id]).filter(Boolean));
    let remaining = KILLER_TYPES.filter(k => !banned.has(k));
    if (remaining.length === 0) remaining = KILLER_TYPES;
    const resolvedKiller = remaining[Math.floor(Math.random() * remaining.length)];

    onResolved(code, resolvedKiller);
  }, KILLER_VOTE_TIME_MS);
}

function clearKillerVoteTimer(code) {
  const room = rooms[code];
  if (room && room.killerVoteTimer) {
    clearTimeout(room.killerVoteTimer);
    room.killerVoteTimer = null;
  }
}

function findPublicRoom() {
  return Object.values(rooms).find(r =>
    r.isPublic && !r.started && r.players.length < 2
  ) || null;
}

function findActiveRoomForDevice(deviceId) {
  if (!deviceId) return null;
  for (const code in rooms) {
    const room = rooms[code];
    const player = room.players.find(p => p.deviceId === deviceId);
    if (player && room.started && room.gameState && !room.gameState.gameOver) {
      return { room, player };
    }
  }
  return null;
}

function startGame(code, gameModes, killerType, isTutorial, initialBet = 1) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (room.players.length !== 2) return { error: 'Need exactly 2 players' };

  const matchConfig = { gameModes, killerType };
  const [p1, p2] = room.players;

  room.gameState = initializeGameState(p1, p2, matchConfig);
  setInitialBet(room.gameState, initialBet);
  dealRoundStart(room);

  room.started = true;
  room.lastMatchConfig = { gameModes, killerType, initialBet };
  return { success: true, gameState: room.gameState };
}

function resetRoomForRematch(code) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (room.players.length !== 2) return { error: 'Need exactly 2 players' };
  if (!room.gameState || !room.gameState.gameOver) return { error: 'Match still in progress' };

  if (room.gameOverCloseTimer) {
    clearTimeout(room.gameOverCloseTimer);
    room.gameOverCloseTimer = null;
  }
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  if (room.roundEndTimer) {
    clearTimeout(room.roundEndTimer);
    room.roundEndTimer = null;
  }

  room.closing = false;
  room.winnerLogged = false;
  room.started = false;
  room.gameState = null;
  room.roundEndInfo = null;
  room.lastTimedOutPlayerId = null;
  room.justDealt = false;
  room.blitzTimeRemaining = {};
  room.botMemory = {};
  room.killerVotes = {};

  return { success: true };
}

function dealRoundStart(room) {
  room.botMemory = {};
  const game = room.gameState;
  startRound(game);
  determineStartingPlayer(game);

  const startingPlayerId = game.turnOrder[game.currentPlayerIndex];
  const otherPlayerId = getOpponentId(game, startingPlayerId);
  const dealOrder = [startingPlayerId, otherPlayerId];

  game.dealSequence = [];
  for (const playerId of dealOrder) {
    dealHiddenCardToPlayer(game, playerId);
    game.dealSequence.push({ playerId, type: 'hidden' });
  }
  for (const playerId of dealOrder) {
    dealShownCardToPlayer(game, playerId);
    game.dealSequence.push({ playerId, type: 'shown' });
  }
  for (const playerId of dealOrder) {
    dealTrumpsToPlayer(game, playerId);
    if (game.roundNumber !== 1) {
      game.dealSequence.push({ playerId, type: 'trump' });
    }
  }

  if (game.matchConfig.gameModes.includes('blitz')) {
    room.blitzTimeRemaining = {
      [startingPlayerId]: BLITZ_BASE_TIME_MS,
      [otherPlayerId]: BLITZ_BASE_TIME_MS,
    };
  }

  room.justDealt = true;
  room.pendingDealAnimationDelay = true;
}

function handleHit(code, socketId, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState) return { error: 'Game not found' };
  if (room.roundEndTimer) return { error: 'round_transitioning' };
  
  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };
  
  const result = hit(room.gameState, player.id);
  if (!result.success) return { error: result.reason };

  recordBlitzTimeUsage(room, player.id);
  startTurnTimer(code, onStateUpdate);
  return { success: true, gameState: room.gameState, result };
}

function handleStand(code, socketId, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState) return { error: 'Game not found' };
  if (room.roundEndTimer) return { error: 'round_transitioning' };
  
  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };
  
  const result = stand(room.gameState, player.id);
  if (!result.success) return { error: result.reason };

  recordBlitzTimeUsage(room, player.id);
  const roundEndResult = result.roundOver
    ? handleRoundEnd(code, onStateUpdate)
    : (startTurnTimer(code, onStateUpdate), null);

  return { success: true, gameState: room.gameState, result, roundEndResult };
}

function handleGuessTotal(code, socketId, guess, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState) return { error: 'Game not found' };
  if (room.roundEndTimer) return { error: 'round_transitioning' };

  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };

  const result = guessTotal(room.gameState, player.id, guess);
  if (!result.success) return { error: result.reason };

  const roundEndResult = handleRoundEnd(code, onStateUpdate);
  return { success: true, gameState: room.gameState, result, roundEndResult };
}

function handlePlayTrump(code, socketId, trumpIndex, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState) return { error: 'Game not found' };
  if (room.roundEndTimer) return { error: 'round_transitioning' };

  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };

    const result = playTrump(room.gameState, player.id, trumpIndex);
  if (!result.success) return { error: result.reason };

  recordTrumpOutcome(room, room.gameState, result);

  if (room.gameState.matchConfig.gameModes.includes('blitz')) {
    recordBlitzTimeUsage(room, player.id);
    room.blitzTimeRemaining[player.id] += BLITZ_TRUMP_BONUS_MS;
    startTurnTimer(code, onStateUpdate);
  }

  return { success: true, gameState: room.gameState, result };
}

function removePlayer(socketId) {
  for (const code in rooms) {
    const room = rooms[code];
    const index = room.players.findIndex(p => p.socketId === socketId);
    if (index !== -1) {
      const player = room.players[index];
      room.players.splice(index, 1);
      if (room.players.length === 0 || room.players.every(p => p.isBot)) {
        if (room.matchmakingTimer) clearTimeout(room.matchmakingTimer);
        if (room.killerVoteTimer) clearTimeout(room.killerVoteTimer);
        delete rooms[code];
        return { code, room, player, roomClosed: true };
      }
      if (room.hostId === player.id) promoteHost(code);
      return { code, room, player };
    }
  }
  return null;
}

function kickPlayer(code, targetPlayerId) {
  const room = rooms[code];
  if (!room) return null;
  const index = room.players.findIndex(p => p.id === targetPlayerId);
  if (index === -1) return null;
  const player = room.players[index];
  const kickedSocketId = player.socketId;
  room.players.splice(index, 1);
  if (room.hostId === player.id) promoteHost(code);
  return { kickedSocketId, player };
}

function promotePlayerToHost(code, targetPlayerId) {
  const room = rooms[code];
  if (!room) return null;
  const player = room.players.find(p => p.id === targetPlayerId);
  if (!player) return null;
  room.hostId = targetPlayerId;
  return { room, player };
}

function getRoom(code) {
  return rooms[code] || null;
}

function getRooms() {
  return rooms;
}

const LOBBY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

function closeRoom(code) {
  const room = rooms[code];
  if (!room) return [];
  const socketIds = room.players.map(p => p.socketId);
  if (room && room.turnTimer) {
    clearTimeout(room.turnTimer); // Stop the timer from firing after room is gone
    room.turnTimer = null;
  }
  if (room.hardCapTimer) {
    clearTimeout(room.hardCapTimer);
    room.hardCapTimer = null;
  }
  if (room.matchmakingTimer) {
    clearTimeout(room.matchmakingTimer);
    room.matchmakingTimer = null;
  }
  delete rooms[code];
  return socketIds;
}

function checkLobbyTimeouts() {
  const now = Date.now();
  const timedOut = [];
  for (const code in rooms) {
    const room = rooms[code];
    if (!room.started && now - room.lastActivity > LOBBY_TIMEOUT_MS) {
      timedOut.push(code);
    }
  }
  return timedOut;
}

function disconnectPlayer(socketId, onStateUpdate) {
  for (const code in rooms) {
    const room = rooms[code];
    const player = room.players.find(p => p.socketId === socketId);
    if (player) {
      player.status = 'disconnected';
      player.isConnected = false;
      player.socketId = null;

      if (!room.started) {
        const idx = room.players.findIndex(p => p.id === player.id);
        if (idx !== -1) room.players.splice(idx, 1);

        if (room.players.length === 0 || room.players.every(p => p.isBot)) {
          if (room.matchmakingTimer) clearTimeout(room.matchmakingTimer);
          if (room.killerVoteTimer) clearTimeout(room.killerVoteTimer);
          delete rooms[code];
          return { code, room, player, roomClosed: true };
        }

        if (room.hostId === player.id) promoteHost(code);
        onStateUpdate?.(code, room);
        return { code, room, player };
      }

      // In-game: mark disconnected, bot replacement handled in index.js
      if (room.hostId === player.id) promoteHost(code);
      return { code, room, player };
    }
  }
  return null;
}

function reconnectPlayer(token, newSocketId) {
  for (const code in rooms) {
    const room = rooms[code];
    const player = room.players.find(p => p.reconnectToken === token);

    if (player) {
      if (!room.started) return { failed: true, reason: 'not_started' };
      if (room.gameState && room.gameState.gameOver) return { failed: true, reason: 'game_over' };

      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      if (player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
      }
      if (room.forfeitDeathTimer) {
        clearTimeout(room.forfeitDeathTimer);
        room.forfeitDeathTimer = null;
      }

      player.isConnected = true;
      player.isBot = false;
      player.socketId = newSocketId;
      player.status = 'connected';
      return { code, room, player };
    }
  }
  return { failed: true, reason: 'not_found' };
}

function promoteHost(code) {
  const room = rooms[code];
  if (!room) return;
  const nextHost = room.players.find(p => p.status === 'connected');
  if (nextHost) {
    room.hostId = nextHost.id;
  }
}

function addBot(code) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (room.started) return { error: 'Game already started' };
  if (room.players.length >= 2) return { error: 'Room is full' };

  const usedNames = room.players.map(p => p.name);
  const botName = getRandomBotName(usedNames);

  const bot = {
    id: room.nextPlayerId++,
    name: botName,
    socketId: null,
    status: 'connected',
    reconnectToken: null,
    isBot: true,
  };

  room.players.push(bot);
  room.lastActivity = Date.now();
  return { success: true, bot, room };
}

function addSecretBot(code) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (!room.isPublic) return { error: 'Secret bots are only for public matchmaking rooms' };
  if (room.started) return { error: 'Game already started' };
  if (room.players.length >= 2) return { error: 'Room is full' };

  const usedNames = room.players.map(p => p.name);
  const botName = generateRealisticUsername(usedNames);

  const bot = {
    id: room.nextPlayerId++,
    name: botName,
    socketId: null,
    status: 'connected',
    reconnectToken: null,
    isBot: true,        // keeps every existing AI-trigger code path working unmodified
    isSecretBot: true,  // internal-only — never sent to the client
    isConnected: true,
  };

  room.players.push(bot);
  room.lastActivity = Date.now();
  return { success: true, bot, room };
}

function replaceWithBot(code, playerId) {
  const room = rooms[code];
  if (!room || !room.gameState) return null;

  const player = room.players.find(p => p.id === playerId);
  if (!player) return null;

  // 1. DO NOT set player.reconnectToken = null (Removed that line)
  
  // 2. Mark as bot and set status
  player.isBot = true;
  player.status = 'connected'; 
  player.socketId = null; 
  
  // 3. Update the name with the .cyn suffix
  player.replacedPlayerName = player.name; 
  player.name = `${player.name}.cyn`; 

  return { room, player };
}

function removeBot(code, playerId, originalName, newSocketId, newToken) {
  const room = rooms[code];
  if (!room) return null;

  const player = room.players.find(p => p.id === playerId);
  if (!player || !player.isBot) return null;

  // Restore the human player into this slot, keeping the same hand in gameState
  player.name = originalName;
  player.socketId = newSocketId;
  player.status = 'connected';
  player.reconnectToken = newToken;
  player.isBot = false;
  player.replacedPlayerName = undefined;

  return { room, player };
}

function triggerBotTurns(code, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState || room.gameState.gameOver || room.closing || !rooms[code]) return;

  const useDealDelay = !!room.pendingDealAnimationDelay;
  room.pendingDealAnimationDelay = false;

  const currentPlayerId = room.gameState.turnOrder[room.gameState.currentPlayerIndex];
  const currentPlayer = room.players.find(p => p.id === currentPlayerId);

  if (!currentPlayer || !currentPlayer.isBot) return;

  const baseDelay = useDealDelay ? 5300 : 1200;
  let initialDelay = baseDelay;

  if (currentPlayer.isSecretBot) {
    let animationFloor;
    if (useDealDelay) {
      animationFloor = computeSecretBotRoundStartDelay(room.gameState);
    } else {
      const pendingEvents = room.gameState.pendingTrumpToastEvents || [];
      room.gameState.pendingTrumpToastEvents = [];
      const relevantToastCount = pendingEvents.filter(pid => pid !== currentPlayerId).length;
      animationFloor = relevantToastCount * TRUMP_TOAST_GRACE_MS;
    }
    initialDelay = Math.max(animationFloor, computeSecretBotThinkDelay(room.gameState, currentPlayerId));
  }

  setTimeout(() => {
    const gs = room.gameState;
    if (!gs || gs.gameOver) return;

    if (!room.botMemory[currentPlayerId]) room.botMemory[currentPlayerId] = {};
    const memory = room.botMemory[currentPlayerId];
    memory.trumpsPlayedThisTurn = [];
    memory.turnIntent = room.perfectBotPlays
      ? calculateBestMove(gs, currentPlayerId, undefined, memory).action
      : getBotIntent(gs, currentPlayerId, memory).action;

    const threshold = room.perfectBotPlays ? 0 : getBotTrumpThreshold(gs, currentPlayerId, memory);
    if (threshold === null) {
      finishBotTurn(code, onStateUpdate, currentPlayerId);
      return;
    }

    playNextBotTrump(code, onStateUpdate, currentPlayerId, threshold, 0, memory);
  }, initialDelay);
}

function finishBotTurnMaybeDelayed(code, onStateUpdate, playerId, trumpsPlayedThisTurn) {
  const room = rooms[code];
  if (!room) return;
  const roomPlayer = room.players.find(p => p.id === playerId);
  const shouldDelay = roomPlayer && roomPlayer.isSecretBot && trumpsPlayedThisTurn > 0;
  if (!shouldDelay) {
    finishBotTurn(code, onStateUpdate, playerId);
    return;
  }
  setTimeout(() => finishBotTurn(code, onStateUpdate, playerId), computeSecretBotFollowThroughDelay());
}

function playNextBotTrump(code, onStateUpdate, playerId, threshold, guard, memory) {
  const room = rooms[code];
  if (!room || !room.gameState || room.gameState.gameOver || room.closing) return;
  const gs = room.gameState;
  const botMemory = memory || room.botMemory[playerId];

  const player = gs.players[playerId];
  if (!player || player.trumps.length === 0 || guard >= MAX_TRUMPS_PER_TURN) {
    finishBotTurnMaybeDelayed(code, onStateUpdate, playerId, guard);
    return;
  }

  const index = chooseBestTrumpIndex(gs, playerId, threshold, botMemory);
  if (index === -1) {
    finishBotTurnMaybeDelayed(code, onStateUpdate, playerId, guard);
    return;
  }

    const result = playTrump(gs, playerId, index);
  onStateUpdate(code);
  recordTrumpOutcome(room, gs, result);

  if (result.success && botMemory) {
    if (!botMemory.trumpsPlayedThisTurn) botMemory.trumpsPlayedThisTurn = [];
    botMemory.trumpsPlayedThisTurn.push(result.trump.id);
  }

  if (!result.success) {
    finishBotTurnMaybeDelayed(code, onStateUpdate, playerId, guard);
    return;
  }

  const roomPlayer = room.players.find(p => p.id === playerId);
  const stepDelay = (roomPlayer && roomPlayer.isSecretBot)
    ? computeSecretBotTrumpStepDelay(guard + 1)
    : BOT_TRUMP_STEP_DELAY_MS;

  setTimeout(() => {
    playNextBotTrump(code, onStateUpdate, playerId, threshold, guard + 1, botMemory);
  }, stepDelay);
}

function recordTrumpOutcome(room, gs, playResult) {
  if (!playResult.success) return;
  const { trump, result } = playResult;
  if (!trump || !result) return;

  let missedValue = null;
  if (result.success === false && result.reason === 'value_already_in_play') {
    missedValue = NUMBER_TRUMP_VALUES[trump.id];
  } else if (trump.id === 'perfect_draw' && result.success && result.wasExact === false
             && result.room >= 1 && result.room <= 11) {
    missedValue = result.room;
  }
  if (missedValue == null) return;

  for (const candidateId of gs.turnOrder) {
    const candidate = room.players.find(p => p.id === candidateId);
    if (!candidate || !candidate.isBot) continue;

    const selfHand = gs.players[candidateId];
    if (selfHand.hand.some(c => c.value === missedValue)) continue;

    const otherId = getOpponentId(gs, candidateId);
    const otherHand = gs.players[otherId];
    if (otherHand.hand.some(c => !c.hidden && c.value === missedValue)) continue;

    if (!room.botMemory[candidateId]) room.botMemory[candidateId] = {};
    if (!room.botMemory[candidateId].knownOpponentHiddenValues) {
      room.botMemory[candidateId].knownOpponentHiddenValues = new Set();
    }
    room.botMemory[candidateId].knownOpponentHiddenValues.add(missedValue);
  }
}

function finishBotTurn(code, onStateUpdate, playerId) {
  const room = rooms[code];
  if (!room || !room.gameState || room.gameState.gameOver || room.closing) return;
  const gs = room.gameState;
  const memory = room.botMemory[playerId];

  const decision = room.perfectBotPlays
    ? calculateBestMove(gs, playerId, undefined, memory)
    : getBotPlay(gs, playerId, memory);

  let result = decision.action === 'hit'
    ? hit(gs, playerId)
    : stand(gs, playerId);

  if (!result.success) {
    result = stand(gs, playerId);
  }

  if (result.roundOver) {
    handleRoundEnd(code, onStateUpdate);
  } else {
    onStateUpdate(code);
    startTurnTimer(code, onStateUpdate);
    triggerBotTurns(code, onStateUpdate);
  }
}

function startTurnTimer(code, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState || room.gameState.gameOver || room.closing) return;

  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }

  if (!room.timerEnabled) return;

  const activePlayerId = room.gameState.turnOrder[room.gameState.currentPlayerIndex];
  const activePlayer = room.players.find(p => p.id === activePlayerId);

  if (activePlayer && activePlayer.isSecretBot) {
    room.turnStartTime = Date.now();
    return;
  }

  if (!activePlayer || activePlayer.isBot || !activePlayer.isConnected) {
    room.turnStartTime = null;
    return;
  }

  const pendingEvents = room.gameState.pendingTrumpToastEvents || [];
  room.gameState.pendingTrumpToastEvents = [];
  const relevantToastCount = pendingEvents.filter(playerId => playerId !== activePlayerId).length;
  const graceMs = relevantToastCount * TRUMP_TOAST_GRACE_MS;

  room.turnStartTime = null;

  if (graceMs > 0) {
    room.turnTimer = setTimeout(() => {
      const r = rooms[code];
      if (!r || !r.gameState || r.gameState.gameOver || r.closing) return;
      if (r.gameState.turnOrder[r.gameState.currentPlayerIndex] !== activePlayerId) return;
      beginTimerCountdown(code, onStateUpdate, activePlayerId);
    }, graceMs);
  } else {
    beginTimerCountdown(code, onStateUpdate, activePlayerId);
  }
}

function beginTimerCountdown(code, onStateUpdate, activePlayerId) {
  const room = rooms[code];
  if (!room || !room.gameState || room.gameState.gameOver || room.closing) return;

  room.turnStartTime = Date.now();

  const isBlitz = room.gameState.matchConfig.gameModes.includes('blitz');
  const duration = isBlitz
    ? (room.blitzTimeRemaining[activePlayerId] ?? BLITZ_BASE_TIME_MS)
    : STANDARD_BASE_TIME_MS;

  room.turnTimer = setTimeout(() => {
    const r = rooms[code];
    if (!r || !r.gameState || r.gameState.gameOver || r.closing) return;

    if (!r.timerEnabled) return;

    const gs = r.gameState;
    const currentActiveId = gs.turnOrder[gs.currentPlayerIndex];
    if (currentActiveId !== activePlayerId) return;

    const playerState = gs.players[activePlayerId];

    playerState.hasLoserCard = true;
    if (isBlitz) room.blitzTimeRemaining[activePlayerId] = 0;
    room.lastTimedOutPlayerId = activePlayerId;

    const result = stand(gs, activePlayerId);
    if (result.roundOver) {
      handleRoundEnd(code, onStateUpdate);
    } else {
      startTurnTimer(code, onStateUpdate);
      if (onStateUpdate) onStateUpdate(code);
      triggerBotTurns(code, onStateUpdate);
    }
  }, duration);

  if (onStateUpdate) onStateUpdate(code);
}

function recordBlitzTimeUsage(room, playerId) {
  if (!room.gameState.matchConfig.gameModes.includes('blitz')) return;
  if (!room.turnStartTime) return;
  const elapsed = Date.now() - room.turnStartTime;
  room.blitzTimeRemaining[playerId] = Math.max(0, (room.blitzTimeRemaining[playerId] ?? BLITZ_BASE_TIME_MS) - elapsed);
}

const ROUND_END_DELAY_MS = 9500;

function handleRoundEnd(code, onStateUpdate) {
  const room = rooms[code];
  const game = room.gameState;

  const { loserId, tie, underhandDraws } = resolveRound(game);
  const killerResult = applyKillerResult(game, loserId);

  room.roundEndInfo = { loserId, tie, roundNumber: game.roundNumber, killerResult, underhandDraws };

  if (onStateUpdate) onStateUpdate(code);

  if (game.gameOver) return { gameOver: true, killerResult };

  room.roundEndTimer = setTimeout(() => {
    const r = rooms[code];
    if (!r || !r.gameState || r.gameState.gameOver || r.closing) return;
    r.roundEndTimer = null;
    dealRoundStart(r);
    if (onStateUpdate) onStateUpdate(code);
    startTurnTimer(code, onStateUpdate)
    triggerBotTurns(code, onStateUpdate);
  }, ROUND_END_DELAY_MS);

  return { gameOver: false, killerResult };
}

function scheduleHardCap(code, emitRoomClosed) {
  const room = rooms[code];
  if (!room) return;
  if (room.hardCapTimer) clearTimeout(room.hardCapTimer);
  room.hardCapTimer = setTimeout(() => {
    const r = rooms[code];
    if (!r || r.closing) return;
    r.closing = true;
    emitRoomClosed(code, 'The game session expired after 1 hour. Thanks for playing!');
    closeRoom(code);
  }, GAME_HARD_CAP_MS);
}

function getTutorialPlayerIds(room) {
  const humanId = room.players.find(p => !p.isBot).id;
  const botId = room.players.find(p => p.isBot).id;
  return { humanId, botId };
}

function applyKillerStateOverride(killerState, killerType, override, humanId, botId) {
  if (killerType === 'saw' && override.position !== undefined) {
    killerState.position = override.position;
  } else if (killerType === 'chair' && override.charges) {
    if (override.charges.player !== undefined) killerState.charges[humanId] = override.charges.player;
    if (override.charges.bot !== undefined) killerState.charges[botId] = override.charges.bot;
  } else if (killerType === 'bomb' && override.bomb) {
    ['player', 'bot'].forEach(who => {
      const spec = override.bomb[who];
      if (!spec) return;
      const id = who === 'player' ? humanId : botId;
      const wires = Array(BOMB_TOTAL_WIRES).fill(null);
      const indices = Array.from({ length: BOMB_TOTAL_WIRES }, (_, i) => i);
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      const cutIndices = indices.slice(0, spec.cutCount || 0);
      cutIndices.forEach((wireIndex, i) => {
        wires[wireIndex] = i < (spec.badCount || 0) ? 'bad' : 'good';
      });
      killerState.wires[id] = wires;
      if (spec.strikes !== undefined) killerState.strikes[id] = spec.strikes;
    });
  }
}

function rigRoundForTutorialStep(room, step) {
  const game = room.gameState;
  const { humanId, botId } = getTutorialPlayerIds(room);

  if (step.rig.reset) {
    game.deck = shuffleDeck(createDeck());
    game.consecutiveStands = 0;
    game.standAgainNotice = null;
    game.gameOver = false;
    game.winner = null;
    game.roundNumber = 1;
    game.trumpPlayEvents = [];
    game.pendingTrumpToastEvents = [];
    game.pendingMoveHighlights = [];
    game.pendingSecondChanceEvents = [];

    for (const playerId of game.turnOrder) {
      const player = game.players[playerId];
      player.hand = [];
      player.tableTrumps = [];
      player.trumps = [];
      player.standing = false;
      player.hasLoserCard = false;
    }

    game.targetNumber = step.rig.targetNumber ?? 21;
    game.baseBet = step.rig.bet ?? 1;
    game.bet = game.baseBet;

    const humanHand = step.rig.playerHand || [];
    const botHand = step.rig.opponentHand || [];

    [...humanHand, ...botHand].forEach(c => {
      const idx = game.deck.findIndex(d => d.value === c.value);
      if (idx !== -1) game.deck.splice(idx, 1);
    });

    game.dealSequence = [];
    const dealOrder = [humanId, botId];
    dealOrder.forEach(pid => {
      const src = pid === humanId ? humanHand : botHand;
      game.players[pid].hand.push({ ...src[0] });
      game.dealSequence.push({ playerId: pid, type: 'hidden' });
    });
    dealOrder.forEach(pid => {
      const src = pid === humanId ? humanHand : botHand;
      game.players[pid].hand.push({ ...src[1] });
      game.dealSequence.push({ playerId: pid, type: 'shown' });
    });

    if (step.rig.forceLoserCard) {
      game.players[humanId].hasLoserCard = true;
    }

    if (step.rig.grantTrumps) {
      game.players[humanId].trumps = step.rig.grantTrumps
        .map(id => TRUMP_DEFINITIONS.find(t => t.id === id))
        .filter(Boolean)
        .map(t => ({ ...t }));
      game.dealSequence.push({ playerId: humanId, type: 'trump' });
    }

    if (step.rig.grantBotTrumps) {
      game.players[botId].trumps = step.rig.grantBotTrumps
        .map(id => TRUMP_DEFINITIONS.find(t => t.id === id))
        .filter(Boolean)
        .map(t => ({ ...t }));
    }

    game.currentPlayerIndex = game.turnOrder.indexOf(
      step.rig.startingPlayerId === 'bot' ? botId : humanId
    );

    room.justDealt = true;
  } else {
    game.dealSequence = null;
    room.justDealt = false;

    if (step.rig.clearStanding) {
      game.players[humanId].standing = false;
      game.players[humanId].hasLoserCard = false;
      game.players[botId].standing = false;
    }
  }

  if (step.rig.forcedNextDraw !== undefined) {
    const idx = game.deck.findIndex(d => d.value === step.rig.forcedNextDraw);
    if (idx !== -1) game.deck.splice(idx, 1);
    game.deck.push({ value: step.rig.forcedNextDraw });
  }

  if (step.rig.killerType) {
    game.matchConfig.killerType = step.rig.killerType;
    game.killerState = createKillerState(game.matchConfig, game.turnOrder);
    room.pendingTutorialKillerIntro = true;
  }

  if (step.rig.killerStateOverride) {
    applyKillerStateOverride(game.killerState, game.matchConfig.killerType, step.rig.killerStateOverride, humanId, botId);
  }

  room.tutorialStepIndex = step.index;
  room.currentTutorialStep = step;
  room.tutorialAwaitingNext = false;
}

function startTutorialMatch(code) {
  const room = rooms[code];
  if (!room) return { error: 'Room not found' };
  if (room.players.length !== 2) return { error: 'Tutorial needs a player and a dummy opponent' };

  const [p1, p2] = room.players;
  const matchConfig = { gameModes: [], killerType: 'saw' };
  room.gameState = initializeGameState(p1, p2, matchConfig);
  setInitialBet(room.gameState, 1);
  room.started = true;
  room.tutorialTimerActive = false;

  const script = TUTORIAL_SCRIPTS[room.tutorialType];
  rigRoundForTutorialStep(room, { ...script[0], index: 0 });

  return { success: true };
}

const TUTORIAL_ROUND_END_DELAY_MS = 9000;
const TUTORIAL_BOT_THINK_MS = 3200;

function scheduleTutorialTimeout(room, code, onStateUpdate, step) {
  if (room.tutorialTimeoutTimer) clearTimeout(room.tutorialTimeoutTimer);
  room.tutorialTimerActive = true;
  room.tutorialTimerDurationMs = step.rig.simulateTimeout;
  room.tutorialTimerStart = Date.now();

  room.tutorialTimeoutTimer = setTimeout(() => {
    room.tutorialTimeoutTimer = null;
    room.tutorialTimerActive = false;
    const { humanId, botId } = getTutorialPlayerIds(room);
    const targetId = step.rig.timeoutFor === 'bot' ? botId : humanId;
    if (room.gameState && room.gameState.players[targetId]) {
      room.gameState.players[targetId].hasLoserCard = true;
    }
    room.tutorialAwaitingNext = true;
    onStateUpdate(code);
  }, step.rig.simulateTimeout);
}

function executeTutorialBotTurn(room, code, onStateUpdate, step) {
  const { botId } = getTutorialPlayerIds(room);
  const { action, forcedNextDraw, trumpId } = step.rig.botTurn;

  if (forcedNextDraw !== undefined) {
    const game = room.gameState;
    const idx = game.deck.findIndex(d => d.value === forcedNextDraw);
    if (idx !== -1) game.deck.splice(idx, 1);
    game.deck.push({ value: forcedNextDraw });
  }

  setTimeout(() => {
    const r = rooms[code];
    if (!r || !r.gameState || !r.currentTutorialStep || r.currentTutorialStep.index !== step.index) return;
    if (action === 'hit') {
      hit(r.gameState, botId);
    } else if (action === 'trump') {
      const botPlayer = r.gameState.players[botId];
      const trumpIdx = botPlayer.trumps.findIndex(t => t.id === trumpId);
      if (trumpIdx !== -1) playTrump(r.gameState, botId, trumpIdx);
    } else {
      stand(r.gameState, botId);
    }
    r.tutorialAwaitingNext = true;
    onStateUpdate(code);
  }, TUTORIAL_BOT_THINK_MS);
}

function resolveTutorialRoundStep(room, code, onStateUpdate, step) {
  const game = room.gameState;
  room.tutorialStepIndex = step.index;
  room.currentTutorialStep = step;
  room.tutorialAwaitingNext = false;

  const { loserId, tie, underhandDraws } = resolveRound(game);
  const killerResult = applyKillerResult(game, loserId);

  if (step.rig.suppressGameOver && game.gameOver) {
    game.gameOver = false;
    game.winner = null;
  }

  const roundEndInfo = { loserId, tie, roundNumber: game.roundNumber, killerResult, underhandDraws };
  room.roundEndInfo = roundEndInfo;

  onStateUpdate(code);

  room.roundEndTimer = setTimeout(() => {
    room.roundEndTimer = null;
    room.tutorialAwaitingNext = true;
    room.roundEndInfo = { ...roundEndInfo };
    onStateUpdate(code);
  }, TUTORIAL_ROUND_END_DELAY_MS);
}

const TUTORIAL_FORFEIT_DELAY_MS = 2200;

function resolveTutorialForfeitStep(room, code, onStateUpdate, emitForfeit, step) {
  const { humanId, botId } = getTutorialPlayerIds(room);
  const botPlayer = room.players.find(p => p.id === botId);
  room.tutorialStepIndex = step.index;
  room.currentTutorialStep = step;
  room.tutorialAwaitingNext = false;

  if (emitForfeit) {
    emitForfeit({ forfeitedByPlayerId: botId, forfeitedByName: botPlayer ? botPlayer.name : 'Opponent' });
  }
  onStateUpdate(code);

  setTimeout(() => {
    const r = rooms[code];
    if (!r || !r.gameState) return;
    forceKillerDeath(r.gameState, botId);
    r.gameState.gameOver = true;
    r.gameState.winner = humanId;
    r.tutorialAwaitingNext = true;
    onStateUpdate(code);
  }, TUTORIAL_FORFEIT_DELAY_MS);

function advanceTutorialStep(code, onStateUpdate, nextIndex, emitForfeit) {
  const room = rooms[code];
  if (!room || !room.isTutorial || !room.gameState) return;

  const script = TUTORIAL_SCRIPTS[room.tutorialType];
  const step = script[nextIndex];

  room.tutorialTimerActive = false;
  if (room.tutorialTimeoutTimer) { clearTimeout(room.tutorialTimeoutTimer); room.tutorialTimeoutTimer = null; }

  if (!step) {
    room.tutorialComplete = true;
    room.tutorialAwaitingNext = false;
    onStateUpdate(code);
    return;
  }

  const indexedStep = { ...step, index: nextIndex };

  if (indexedStep.rig.resolveRound) {
    resolveTutorialRoundStep(room, code, onStateUpdate, indexedStep);
    return;
  }

  if (indexedStep.rig.opponentForfeits) {
    resolveTutorialForfeitStep(room, code, onStateUpdate, emitForfeit, indexedStep);
    return;
  }

  if (indexedStep.rig.botTurn) {
    room.tutorialStepIndex = nextIndex;
    room.currentTutorialStep = indexedStep;
    room.tutorialAwaitingNext = false;
    onStateUpdate(code);
    executeTutorialBotTurn(room, code, onStateUpdate, indexedStep);
    return;
  }

  rigRoundForTutorialStep(room, indexedStep);

  if (indexedStep.rig.simulateTimeout) {
    scheduleTutorialTimeout(room, code, onStateUpdate, indexedStep);
  }

  onStateUpdate(code);
}

function handleTutorialHit(code, socketId, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState || !room.currentTutorialStep) return { error: 'Tutorial not active' };
  const step = room.currentTutorialStep;
  if (!step.allowedActions.includes('hit')) return { error: 'tutorial_action_locked' };
  if (room.tutorialAwaitingNext) return { error: 'tutorial_action_locked' };

  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };

  const result = hit(room.gameState, player.id);
  if (!result.success) return { error: result.reason };

  if (step.requiresAction === 'hit') {
    room.tutorialAwaitingNext = true;
  }

  onStateUpdate(code);
  return { success: true };
}

function handleTutorialStand(code, socketId, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState || !room.currentTutorialStep) return { error: 'Tutorial not active' };
  const step = room.currentTutorialStep;
  if (!step.allowedActions.includes('stand')) return { error: 'tutorial_action_locked' };
  if (room.tutorialAwaitingNext) return { error: 'tutorial_action_locked' };

  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };

  const result = stand(room.gameState, player.id);
  if (!result.success) return { error: result.reason };

  if (step.requiresAction === 'stand') {
    room.tutorialAwaitingNext = true;
  }

  onStateUpdate(code);
  return { success: true };
}

function handleTutorialUIAction(code, socketId, action, onStateUpdate) {
  const room = rooms[code];
  if (!room || !room.gameState || !room.currentTutorialStep) return { error: 'Tutorial not active' };
  const step = room.currentTutorialStep;
  if (step.requiresAction !== action) return { error: 'tutorial_action_locked' };
  if (room.tutorialAwaitingNext) return { error: 'tutorial_action_locked' };

  const player = room.players.find(p => p.socketId === socketId);
  if (!player) return { error: 'Player not found' };

  room.tutorialAwaitingNext = true;
  onStateUpdate(code);
  return { success: true };
}

module.exports = {

module.exports = {
  createRoom,
  joinRoom,
  findPublicRoom,
  startGame,
  resetRoomForRematch,
  dealRoundStart,
  handleHit,
  handleStand,
  handleGuessTotal,
  handlePlayTrump,
  handleRoundEnd,
  removePlayer,
  getRoom,
  getRooms,
  closeRoom,
  checkLobbyTimeouts,
  disconnectPlayer,
  reconnectPlayer,
  promoteHost,
  kickPlayer,
  promotePlayerToHost,
  addBot,
  replaceWithBot,
  removeBot,
  triggerBotTurns,
  startTurnTimer,
  scheduleHardCap,
  STANDARD_BASE_TIME_MS,
  BLITZ_BASE_TIME_MS,
  GAME_OVER_CLOSE_MS,
  castKillerBan,
  startKillerVoteTimer,
  clearKillerVoteTimer,
  findActiveRoomForDevice,
  addSecretBot,
  scheduleMatchmakingFallback,
  clearMatchmakingFallback,
  KILLER_TYPES,
  startTutorialMatch,
  advanceTutorialStep,
  handleTutorialHit,
  handleTutorialStand,
  handleTutorialUIAction,
};