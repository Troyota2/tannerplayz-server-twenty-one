const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const {
  createRoom,
  joinRoom,
  findPublicRoom,
  startGame,
  startTutorialMatch,
  advanceTutorialStep,
  handleTutorialHit,
  handleTutorialStand,
  handleTutorialUIAction,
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
} = require('./gameRoom');

const {
  getOpponentId,
  stand,
  getHandValue,
  getTrumpDisplayInfo,
  forceKillerDeath,
} = require('./gameLogic');

const {
  TUTORIAL_SCRIPTS
} = require('./tutorialScripts');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "https://tannerplayz.com", methods: ["GET", "POST"] },
  path: "/twenty-one/socket.io"
});

process.on('uncaughtException', (err) => {
  console.error('[FATAL uncaughtException]', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[FATAL unhandledRejection]', err);
});

// --- USERNAME VALIDATION ---

const { BLOCK_ANYWHERE, BLOCK_WHOLE_WORD } = require('./bannedWords');

function containsBannedWord(name) {
  // 1. Squash out everything but letters, so "s_h_i_t" becomes "shit"
  const squashed = name.toLowerCase().replace(/[^a-z]/g, '');
  if (BLOCK_ANYWHERE.some(word => squashed.includes(word))) return true;

  // 2. Split the name into words: on _, -, digits, and camelCase ("BigDick" -> "Big Dick")
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/);
  return words.some(word => BLOCK_WHOLE_WORD.includes(word));
}

function isValidUsername(name) {
  if (!name) return 'Please enter a username.';
  if (name.length < 2 || name.length > 16) return 'Username must be 2–16 characters.';
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) return 'Username contains invalid characters (no spaces).';
  if (containsBannedWord(name)) return 'Username contains inappropriate language.';
  return null;
}

function getUniqueName(baseName, players) {
  const lowerNames = players.map(p => p.name.toLowerCase());
  if (!lowerNames.includes(baseName.toLowerCase())) {
    return baseName;
  }
  let i = 2;
  let newName;
  do {
    newName = `${baseName}(${i})`;
    i++;
  } while (lowerNames.includes(newName.toLowerCase()));
  return newName;
}

function maskPlayersForClient(players, { hideSecretBot = false } = {}) {
  return players
    .filter(p => !(hideSecretBot && p.isSecretBot))
    .map(p => ({
      id: p.id,
      name: p.name,
      status: p.status,
      isBot: p.isSecretBot ? false : !!p.isBot,
    }));
}

// --- GAME LOGIC ---

const activityLog = [];
function logActivity(msg) {
  activityLog.unshift({ time: new Date().toISOString(), msg });
  if (activityLog.length > 50) activityLog.pop();
}

// --- STATUS PAGE ---
// The page's HTML lives in statusPage.js; this just gathers the numbers.
const { renderStatusPage } = require('./statusPage');

const STATUS_GAME = {
  name: 'Twenty One',
  path: 'twenty-one',
  maxPlayers: 2,
  blurb: 'A blackjack duel with a killer twist. Win rounds, play trump cards, and push your opponent toward the saw, the chair or the bomb.',
  tags: ['2 PLAYERS', 'BOTS', 'NO ACCOUNT'],
};

function getStatusData() {
  const rooms = Object.values(getRooms());
  return {
    players: rooms.reduce((sum, r) => sum + r.players.filter(p => !p.isBot).length, 0),
    rooms: rooms
      .filter(r => r.isPublic)
      .map(r => ({ code: maskCode(r.code), players: r.players.length, started: r.started })),
    uptimeSeconds: Math.floor(process.uptime()),
    activity: activityLog.slice(0, 15),
  };
}

app.get('/twenty-one', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.send(renderStatusPage(STATUS_GAME, getStatusData()));
});

// Small summary for the servers hub. No player names or activity log.
app.get('/twenty-one/status.json', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { players, rooms, uptimeSeconds } = getStatusData();
  res.json({ ok: true, game: STATUS_GAME.name, players, publicRooms: rooms.length, uptimeSeconds });
});

setInterval(() => {
  const timedOut = checkLobbyTimeouts();
  for (const code of timedOut) {
    const socketIds = closeRoom(code);
    for (const sid of socketIds) {
      io.to(sid).emit('room_closed', { reason: 'Lobby timed out due to inactivity.' });
    }
    logActivity(`Room ${maskCode(code)} closed due to inactivity`);
  }
}, 60 * 1000);

io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);
  socket.on('create_room', ({ playerName, token, deviceId, isPublic, assistMode, isTutorial, perfectBotPlays, timerEnabled }) => {
    const error = isValidUsername(playerName);
    const activeElsewhere = findActiveRoomForDevice(deviceId);
    if (activeElsewhere) {
      socket.emit('error', 'You already have a game in progress elsewhere. Reconnect to that game first.');
      return;
    }
    if (error) {
      socket.emit('error', error);
      return;
    }
    const actualPerfectBots = !isPublic && !!perfectBotPlays;
    const room = createRoom(!!isPublic, actualPerfectBots, !!timerEnabled);
    room.assistMode = !!assistMode;
    room.isTutorial = !!isTutorial;
    playerName = getUniqueName(playerName, room.players);
    const result = joinRoom(room.code, playerName, socket.id, token, deviceId);
    if (result.error) { socket.emit('error', result.error); return; }
    socket.join(room.code);
    socket.emit('room_created', { 
      code: room.code, 
      player: result.player, 
      token: result.player.reconnectToken,
      assistMode: room.assistMode,
      isTutorial: room.isTutorial,
      perfectBotPlays: room.perfectBotPlays
    });
    logActivity(`Room ${maskCode(room.code)} created by ${playerName}${room.isTutorial ? ' (Practice Mode)' : ''}${actualPerfectBots ? ' (Perfect Bots ON)' : ''}`);
    if (isPublic) {
      scheduleMatchmakingFallback(room.code, handleNoOpponentFound);
    }
  });

  socket.on('join_room', ({ code, playerName, token, deviceId }) => {
    const error = isValidUsername(playerName);
    const activeElsewhere = findActiveRoomForDevice(deviceId);
    if (activeElsewhere) {
      socket.emit('error', 'You already have a game in progress elsewhere. Reconnect to that game first.');
      return;
    }
    if (error) {
      socket.emit('error', error);
      return;
    }
    const room = getRoom(code.toUpperCase());
    if (!room) {
      socket.emit('error', 'Room not found');
      return;
    }
    const existing = room.players.find(p => p.deviceId === deviceId);
    if (existing) {
      const result = joinRoom(room.code, existing.name, socket.id, token, deviceId);
      if (result.error) { socket.emit('error', result.error); return; }
      socket.join(room.code);
      socket.emit('join_ack', {
        code: room.code,
        player: result.player,
        token: result.player.reconnectToken,
        isPublic: room.isPublic,
      });
      return;
    }
    playerName = getUniqueName(playerName, room.players);
    const result = joinRoom(room.code, playerName, socket.id, token, deviceId);
    if (result.error) {
      socket.emit('error', result.error);
      return;
    }
    socket.join(room.code);
    socket.emit('join_ack', {
      code: room.code,
      player: result.player,
      token: result.player.reconnectToken,
      isPublic: room.isPublic,
    });

    io.to(room.code).emit('player_joined', {
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        status: p.status,
        isBot: p.isBot || false
      })),
      newPlayer: result.player.name,
      hostId: room.hostId
    });

    clearMatchmakingFallback(room.code);

    if (room.isPublic && room.players.length === 2) {
      startKillerVoteTimer(room.code, (c, k) => finalizeKillerVote(c, k, true));
    }

    logActivity(`${playerName} joined room ${maskCode(room.code)}`);
  });

  socket.on('find_match', ({ playerName, token, deviceId }) => {
    const error = isValidUsername(playerName);
    const activeElsewhere = findActiveRoomForDevice(deviceId);
    if (activeElsewhere) {
      socket.emit('error', 'You already have a game in progress elsewhere. Reconnect to that game first.');
      return;
    }
    if (error) {
      socket.emit('error', error);
      return;
    }
    let publicRoom = findPublicRoom();
    if (!publicRoom) {
      socket.emit('find_match_result', { found: false });
      return;
    }
    const isDuplicate = publicRoom.players.some(p => p.deviceId === deviceId);
    if (isDuplicate) {
      return socket.emit('error', 'You are already in this room in another tab.');
    }
    playerName = getUniqueName(playerName, publicRoom.players);
    const result = joinRoom(publicRoom.code, playerName, socket.id, token, deviceId, deviceId);
    if (result.error) {
      socket.emit('find_match_result', { found: false });
      return;
    }
    socket.join(publicRoom.code);
    socket.emit('find_match_result', {
      found: true,
      code: publicRoom.code,
      player: result.player,
      hostId: publicRoom.hostId
    });
    io.to(publicRoom.code).emit('player_joined', {
      players: publicRoom.players.map(p => ({
        id: p.id,
        name: p.name,
        status: p.status,
        isBot: p.isBot || false
      })),
      newPlayer: result.player.name,
      hostId: publicRoom.hostId
    });
    clearMatchmakingFallback(publicRoom.code);
    startKillerVoteTimer(publicRoom.code, (c, k) => finalizeKillerVote(c, k, true));
    logActivity(`${playerName} joined public matchmaking`);
  });

  socket.on('start_tutorial', ({ playerName, tutorialType }) => {
    const error = isValidUsername(playerName);
    if (error) { socket.emit('error', error); return; }

    const room = createRoom(false, false, false);
    room.isTutorial = true;
    room.tutorialType = tutorialType || 'basics';

    const result = joinRoom(room.code, playerName, socket.id, null, null);
    if (result.error) { socket.emit('error', result.error); return; }
    socket.join(room.code);

    addBot(room.code);

    const startResult = startTutorialMatch(room.code);
    if (startResult.error) { socket.emit('error', startResult.error); return; }

    io.to(room.code).emit('game_started', {
      code: room.code,
      tutorialPlayerId: result.player.id,
      matchConfig: room.gameState.matchConfig,
      targetNumber: room.gameState.targetNumber,
      bet: room.gameState.bet,
      turnOrder: room.gameState.turnOrder,
      timerEnabled: false,
      players: room.players.map(p => ({ id: p.id, name: p.name, isBot: p.isBot || false })),
    });

    broadcastGameState(room.code);
    logActivity(`${playerName} started the ${room.tutorialType} tutorial`);
  });

  socket.on('tutorial_next', ({ code }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room || !room.isTutorial || !room.currentTutorialStep) return;
    if (room.roundEndTimer) return;
    const step = room.currentTutorialStep;
    const canAdvance = step.requiresAction === null || room.tutorialAwaitingNext;
    if (!canAdvance) return;
    advanceTutorialStep(upperCode, broadcastGameState, step.index + 1, (payload) => {
      io.to(upperCode).emit('match_forfeited', payload);
    });
  });

  socket.on('tutorial_ui_action', ({ code, action }) => {
    const upperCode = code.toUpperCase();
    const result = handleTutorialUIAction(upperCode, socket.id, action, broadcastGameState);
    if (result.error) { socket.emit('error', result.error); return; }
  });

  socket.on('leave_lobby', (code) => {
    const result = removePlayer(socket.id);
    if (!result) return;
    socket.leave(code);
    if (result.roomClosed) {
      logActivity(`Room ${maskCode(code)} closed after ${result.player.name} left`);
      return;
    }
    io.to(code).emit('player_joined', {
      players: maskPlayersForClient(result.room.players),
      hostId: result.room.hostId
    });
    logActivity(`${result.player.name} left room ${maskCode(code)}`);
  });

  socket.on('kick_player', ({ code, targetPlayerId }) => {
    const room = getRoom(code);
    if (!room) return;
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester || requester.id !== room.hostId) return; // Only host can kick
    const result = kickPlayer(code, targetPlayerId);
    if (!result) return;
    if (result.kickedSocketId) {
      io.to(result.kickedSocketId).emit('kicked', { reason: 'You were kicked by the host.' });
    }
    io.to(code).emit('player_joined', {
      players: maskPlayersForClient(room.players),
      hostId: room.hostId
    });
    logActivity(`${result.player.name} was kicked from room ${maskCode(code)}`);
  });

  socket.on('promote_host', ({ code, targetPlayerId }) => {
    const room = getRoom(code);
    if (!room) return;
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester || requester.id !== room.hostId) return;
    const result = promotePlayerToHost(code, targetPlayerId);
    if (!result) return;
    io.to(code).emit('player_joined', {
      players: result.room.players.map(p => ({ id: p.id, name: p.name, status: p.status, isBot: p.isBot || false })),
      hostId: result.room.hostId
    });
    logActivity(`${requester.name} promoted ${result.player.name} to host in room ${maskCode(code)}`);
  });

  socket.on('fill_and_start', ({code, gameModes = [], killerType = 'saw', initialBet = 1, perfectBotPlays, timerEnabled}) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room) return;
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester || requester.id !== room.hostId) return;

    if (room.isPublic) { socket.emit('error', 'Public matches cannot be filled with a bot'); return; }
    if (room.players.length !== 1) { socket.emit('error', 'Need exactly 1 player to fill with a bot'); return; }
    addBot(upperCode);

    room.perfectBotPlays = !!perfectBotPlays;
    room.timerEnabled = timerEnabled !== undefined ? !!timerEnabled : room.timerEnabled;

    const result = startGame(upperCode, gameModes, killerType, room.isTutorial, initialBet);
    if (result.error) { socket.emit('error', result.error); return; }

    scheduleHardCap(upperCode, (roomCode, reason) => {
      io.to(roomCode).emit('room_closed', { reason });
      logActivity(`Room ${maskCode(roomCode)} closed: session expired`)
    });

    io.to(upperCode).emit('game_started', {
      matchConfig: result.gameState.matchConfig,
      targetNumber: result.gameState.targetNumber,
      bet: result.gameState.bet,
      turnOrder: result.gameState.turnOrder,
      timerEnabled: room.timerEnabled,
      players: room.players.map(p => ({ id: p.id, name: p.name, isBot: p.isBot || false })),
    })

    broadcastGameState(upperCode);
    triggerBotTurns(upperCode, broadcastGameState);
    startTurnTimer(upperCode, broadcastGameState);
    logActivity(`${requester.name} filled a bot and started room ${maskCode(upperCode)}`);
  });

  socket.on('start_game', ({ code, gameModes = [], killerType = 'saw', initialBet = 1, perfectBotPlays, timerEnabled }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room) return;
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester || requester.id !== room.hostId) { socket.emit('error', 'Only the host can start the game'); return; }

    room.perfectBotPlays = !!perfectBotPlays;
    room.timerEnabled = timerEnabled !== undefined ? !!timerEnabled : room.timerEnabled;

    const result = startGame(upperCode, gameModes, killerType, room.isTutorial, initialBet);
    if (result.error) { socket.emit('error', result.error); return; }

    scheduleHardCap(upperCode, (roomCode, reason) => {
      io.to(roomCode).emit('room_closed', { reason });
      logActivity(`Room ${maskCode(roomCode)} closed: session expired`);
    });

    io.to(upperCode).emit ('game_started', {
      matchConfig: result.gameState.matchConfig,
      targetNumber: result.gameState.targetNumber,
      bet: result.gameState.bet,
      turnOrder: result.gameState.turnOrder,
      timerEnabled: room.timerEnabled,
      players: room.players.map(p => ({ id: p.id, name: p.name, isBot: p.isBot || false })),
    });

    broadcastGameState(upperCode);
    triggerBotTurns(upperCode, broadcastGameState);
    startTurnTimer(upperCode, broadcastGameState);
  });

  function finalizeKillerVote(code, killerType, timedOut) {
    const room = getRoom(code);
    if (!room) return;

    const bans = room.players.map(p => ({
      playerId: p.id,
      name: p.name,
      killerType: room.killerVotes[p.id] || null,
    }));

    io.to(code).emit('killer_vote_resolved', { killerType, timedOut: !!timedOut, bans });

    setTimeout(() => {
      const r = getRoom(code);
      if (!r || r.started || r.closing) return;

      const startResult = startGame(code, [], killerType, r.isTutorial, 1);
      if (startResult.error) return;

      scheduleHardCap(code, (roomCode, reason) => {
        io.to(roomCode).emit('room_closed', { reason });
        logActivity(`Room ${maskCode(roomCode)} closed: session expired`);
      });

      io.to(code).emit('game_started', {
        matchConfig: startResult.gameState.matchConfig,
        targetNumber: startResult.gameState.targetNumber,
        bet: startResult.gameState.bet,
        turnOrder: startResult.gameState.turnOrder,
        timerEnabled: r.timerEnabled,
        players: maskPlayersForClient(r.players),
      });

      broadcastGameState(code);
      triggerBotTurns(code, broadcastGameState);
      startTurnTimer(code, broadcastGameState);
      logActivity(`Matchmade room ${maskCode(code)} started with killer ${killerType}${timedOut ? ' (vote timed out)' : ' (voted)'}`);
    }, 3000);
  }

  function processKillerBan(code, playerId, killerType) {
    const room = getRoom(code);
    if (!room) return { error: 'Room not found' };

    const result = castKillerBan(code, playerId, killerType);
    if (result.error) return result;

    if (!result.resolved) {
      room.players.forEach(p => {
        if (p.id !== playerId && p.socketId) {
          io.to(p.socketId).emit('killer_vote_opponent_ready');
        }
      });
      return { success: true, resolved: false };
    }

    clearKillerVoteTimer(code);
    finalizeKillerVote(code, result.killerType, false);
    return { success: true, resolved: true };
  }

  function scheduleSecretBotKillerBan(code, botPlayerId) {
    const delay = 3000 + Math.random() * 11000; // 3–14s, inside the 20s vote window
    setTimeout(() => {
      const room = getRoom(code);
      if (!room || room.started || room.closing) return;
      if (room.killerVotes[botPlayerId] !== undefined) return;
      const choice = KILLER_TYPES[Math.floor(Math.random() * KILLER_TYPES.length)];
      processKillerBan(code, botPlayerId, choice);
    }, delay);
  }

  function handleNoOpponentFound(code) {
    const room = getRoom(code);
    if (!room || room.started || room.closing) return;
    if (room.players.length !== 1) return;

    const result = addSecretBot(code);
    if (result.error) return;

    io.to(code).emit('player_joined', {
      players: maskPlayersForClient(room.players),
      newPlayer: result.bot.name,
      hostId: room.hostId,
    });
    logActivity(`${result.bot.name} joined room ${maskCode(code)}`);

    startKillerVoteTimer(code, (c, k) => finalizeKillerVote(c, k, true));
    scheduleSecretBotKillerBan(code, result.bot.id);
  }

  socket.on('ban_killer', ({ code, killerType }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room) return;
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester) return;

    const result = processKillerBan(upperCode, requester.id, killerType);
    if (result.error) { socket.emit('error', result.error); return; }
  });

  socket.on('rematch', ({ code }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room) { socket.emit('error', 'Room no longer available'); return; }
    const requester = room.players.find(p => p.socketId === socket.id);
    if (!requester) { socket.emit('error', 'Room no longer available'); return; }
    if (!room.isPublic && requester.id !== room.hostId) { socket.emit('error', 'Only the host can start a rematch'); return; }

    const result = resetRoomForRematch(upperCode);
    if (result.error) { socket.emit('error', result.error); return; }

    const secretBot = room.players.find(p => p.isSecretBot);

    io.to(upperCode).emit('rematch_ready', {
      code: upperCode,
      players: maskPlayersForClient(room.players, { hideSecretBot: !!secretBot }),
      hostId: room.hostId,
      lastMatchConfig: room.lastMatchConfig || null,
    });
    logActivity(`Rematch requested in room ${maskCode(upperCode)} — back to settings`);

    if (secretBot) {
      const rejoinDelay = 2000 + Math.random() * 6000; // 2–8s — like the same opponent clicking rematch too
      setTimeout(() => {
        const r = getRoom(upperCode);
        if (!r || r.started || r.closing) return;
        const stillThere = r.players.find(p => p.id === secretBot.id);
        if (!stillThere) return;

        io.to(upperCode).emit('player_joined', {
          players: maskPlayersForClient(r.players),
          newPlayer: stillThere.name,
          hostId: r.hostId,
        });

        if (r.isPublic && r.players.length === 2) {
          startKillerVoteTimer(upperCode, (c, k) => finalizeKillerVote(c, k, true));
          scheduleSecretBotKillerBan(upperCode, stillThere.id);
        }
      }, rejoinDelay);
    } else if (room.isPublic && room.players.length === 2) {
      startKillerVoteTimer(upperCode, (c, k) => finalizeKillerVote(c, k, true));
    }
  });

  socket.on('hit', (code) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (room && room.isTutorial) {
      const result = handleTutorialHit(upperCode, socket.id, broadcastGameState);
      if (result.error) { socket.emit('error', result.error); return; }
      return;
    }
    const result = handleHit(upperCode, socket.id, broadcastGameState);
    if (result.error) { socket.emit('error', result.error); return; }
    broadcastGameState(upperCode);
    triggerBotTurns(upperCode, broadcastGameState);
  });

  socket.on('stand', (code) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (room && room.isTutorial) {
      const result = handleTutorialStand(upperCode, socket.id, broadcastGameState);
      if (result.error) { socket.emit('error', result.error); return; }
      return;
    }
    const result = handleStand(upperCode, socket.id, broadcastGameState);
    if (result.error) { socket.emit('error', result.error); return; }
    if (!result.result.roundOver) {
      broadcastGameState(upperCode);
      triggerBotTurns(upperCode, broadcastGameState);
    }
  });

  socket.on('guess_total', ({ code, guess }) => {
    const upperCode = code.toUpperCase();
    const result = handleGuessTotal(upperCode, socket.id, guess, broadcastGameState);
    if (result.error) { socket.emit('error', result.error); return; }
  });

  socket.on('play_trump', ({ code, trumpIndex }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    const result = handlePlayTrump(upperCode, socket.id, trumpIndex, broadcastGameState);
    if (result.error) { socket.emit('error', result.error); return; }
    if (room && room.isTutorial && room.currentTutorialStep && room.currentTutorialStep.requiresAction === 'trump') {
      room.tutorialAwaitingNext = true;
    }
    broadcastGameState(upperCode);
  });

  socket.on('forfeit_match', ({ code }) => {
    const upperCode = code.toUpperCase();
    const room = getRoom(upperCode);
    if (!room || !room.gameState || room.gameState.gameOver) return;
    const player = room.players.find(p => p.socketId === socket.id);
    if (!player) return;

    if (room.roundEndTimer) { clearTimeout(room.roundEndTimer); room.roundEndTimer = null; }
    if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }

    io.to(upperCode).emit('match_forfeited', { forfeitedByPlayerId: player.id, forfeitedByName: player.name });
    logActivity(`${player.name} forfeited room ${maskCode(upperCode)}`);

    setTimeout(() => {
      const r = getRoom(upperCode);
      if (!r || !r.gameState || r.gameState.gameOver) return;
      forceKillerDeath(r.gameState, player.id);
      broadcastGameState(upperCode);
    }, 2200);
  });

  socket.on('disconnect', () => {
    const result = disconnectPlayer(socket.id, (code, room) => {
      io.to(code).emit('player_joined', {
        players: maskPlayersForClient(room.players),
        hostId: room.hostId,
      });
    });
        if (!result) return;

    const { code, room, player } = result;
    const originalNameBeforeBot = player.name;
    const realName = player.replacedPlayerName || player.name;

    if (result.roomClosed) {
      logActivity(`Room ${maskCode(code)} closed after ${realName} disconnected`);
      return;
    }

    logActivity(`${realName} disconnected from room ${maskCode(code)}`);

    if (!room.started) {
      return;
    }

    io.to(code).emit('player_joined', {
      players: maskPlayersForClient(room.players),
      hostId: room.hostId,
    });
    broadcastGameState(code);

    const anyHumanConnected = room.players.some(p => !p.isBot && p.isConnected);
    if (!anyHumanConnected) {
      room.cleanupTimer = setTimeout(() => {
        closeRoom(code);
        logActivity(`Room ${maskCode(code)} closed because all humans disconnected.`)
      }, 30000);
    }

    // Forfeit the match after 30s if they haven't reconnected
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      const currentRoom = getRoom(code);
      if (!currentRoom || !currentRoom.gameState) return;
      const currentPlayer = currentRoom.players.find(p => p.id === player.id);
      if (!currentPlayer || currentPlayer.isConnected) return;
      if (currentRoom.gameState.gameOver) return;

      if (currentRoom.roundEndTimer) { clearTimeout(currentRoom.roundEndTimer); currentRoom.roundEndTimer = null; }
      if (currentRoom.turnTimer) { clearTimeout(currentRoom.turnTimer); currentRoom.turnTimer = null; }

      io.to(code).emit('opponent_forfeited', { disconnectedPlayerName: originalNameBeforeBot });
            logActivity(`${originalNameBeforeBot} forfeited room ${maskCode(code)} after disconnecting`);

      currentRoom.forfeitDeathTimer = setTimeout(() => {
        const r = getRoom(code);
        if (!r || !r.gameState || r.gameState.gameOver) return;
        const p = r.players.find(pp => pp.id === player.id);
        if (!p || p.isConnected) return;

        forceKillerDeath(r.gameState, player.id);
        broadcastGameState(code);
      }, 2200);
    }, 30000);

    // Give them a LOSER card if it's their turn right now
    if (!room.gameState.gameOver) {
      const isCurrentTurn = room.gameState.turnOrder[room.gameState.currentPlayerIndex] === player.id;
      if (isCurrentTurn) {
        setTimeout(() => {
          const currentRoom = getRoom(code);
          if (!currentRoom || !currentRoom.gameState || currentRoom.gameState.gameOver) return;
          const currentPlayer = currentRoom.players.find(p => p.id === player.id);
          if (!currentPlayer || currentPlayer.isConnected) return;

          const gs = currentRoom.gameState;
          const stillCurrentTurn = gs.turnOrder[gs.currentPlayerIndex] === player.id;
          if (!stillCurrentTurn) return;

          gs.players[player.id].hasLoserCard = true;
          const standResult = stand(gs, player.id);
          if (standResult.roundOver) {
            handleRoundEnd(code, broadcastGameState);
          } else {
            broadcastGameState(code);
            startTurnTimer(code, broadcastGameState);
            triggerBotTurns(code, broadcastGameState);
          }
        }, 5000);
      }
    }
  });

  socket.on('reconnect_player', (token) => {
    const result = reconnectPlayer(token, socket.id);
    console.log('[RECONNECT] Result:', result.player ? `found player ${result.player.id} in room ${result.code}` : `failed - ${result.reason}`);
    if (result.failed) { socket.emit('reconnect_failed', { reason: result.reason }); return; }
    const { code, room, player } = result;
    
    // Clear any pending disconnect/cleanup timers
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

    // If a bot took this player's slot, remove it and restore the human
    if (player.isBot) {
      removeBot(code, player.id, player.replacedPlayerName || player.name, socket.id, token);
    }

    socket.join(code);

    const gs = room.gameState;
    const activePlayerId = gs ? gs.turnOrder[gs.currentPlayerIndex] : null;
    const activePlayerObj = activePlayerId !== null ? room.players.find(p => p.id === activePlayerId) : null;
    const timerShouldBeActive = !!activePlayerObj && (activePlayerObj.isBot || activePlayerObj.isConnected) && room.timerEnabled && gs && !gs.gameOver;

    if (timerShouldBeActive && !room.turnTimer) {
      startTurnTimer(code, broadcastGameState);
    }

    const isBlitz = gs && gs.matchConfig.gameModes.includes('blitz');
    const baseDurationMs = isBlitz
      ? (room.blitzTimeRemaining[activePlayerId] ?? BLITZ_BASE_TIME_MS)
      : STANDARD_BASE_TIME_MS;
    const turnElapsedMs = (timerShouldBeActive && room.turnStartTime) ? (Date.now() - room.turnStartTime) : 0;
    // Subtract 0.5s buffer so the visual bar reaches 0 slightly before or at the same time the server fires,
    // accounting for socket roundtrip delay and setInterval drift.
    const turnRemainingSeconds = Math.max(0, (baseDurationMs - turnElapsedMs) / 1000 - 0.5);

    socket.emit('reconnect_success', {
      code,
      playerId: player.id,
      hostId: room.hostId,
      isPublic: room.isPublic,
      roundTransitioning: !!room.roundEndTimer,
      ...(gs ? buildPlayerView(gs, player.id) : {}),
      matchConfig: gs ? gs.matchConfig : null,
      targetNumber: gs ? gs.targetNumber : null,
      bet: gs ? gs.bet : null,
      roundNumber: gs ? gs.roundNumber : null,
      killerState: gs ? gs.killerState : null,
      nextCardHighlight: gs ? getNextCardHighlightInfo(gs) : null,
      deckSize: gs ? gs.deck.length : null,
      currentPlayerIndex: gs ? gs.currentPlayerIndex : null,
      turnOrder: gs ? gs.turnOrder : null,
      isTutorial: room.isTutorial,
      timerEnabled: room.timerEnabled,
      timerActive: timerShouldBeActive,
      activePlayerId,
      turnRemainingSeconds,
      blitzTimeRemaining: (gs && gs.matchConfig.gameModes.includes('blitz')) ? room.blitzTimeRemaining : null,
      players: maskPlayersForClient(room.players),
    });

    io.to(code).emit('player_joined', {
      players: maskPlayersForClient(room.players),
      hostId: room.hostId
    });

    if (!timerShouldBeActive && room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    
    const realName = player.replacedPlayerName || player.name;
    logActivity(`${realName} reconnected to ${maskCode(code)}`);

    broadcastGameState(code);
  });
});

function maskHand(hand) {
  return hand.map(card => card.hidden
    ? { hidden: true, highlightedBy: card.highlightedBy || null, highlightMode: card.highlightMode || null }
    : card);
}

function getNextCardHighlightInfo(game) {
  if (!game || game.deck.length === 0) return null;
  const topCard = game.deck[game.deck.length - 1];
  return topCard.highlightMode ? { mode: topCard.highlightMode } : null;
}

function buildPlayerView(game, viewerId, revealOpponentHand = false, moveHighlights = []) {
  const opponentId = getOpponentId(game, viewerId);
  const viewer = game.players[viewerId];
  const opponent = game.players[opponentId];

  const myHighlightIndex = moveHighlights.find(h => h.playerId === viewerId)?.index ?? null;
  const opponentHighlightIndex = moveHighlights.find(h => h.playerId === opponentId)?.index ?? null;

  return {
    hand: viewer.hand,
    opponentHand: maskHand(opponent.hand),
    opponentHandRevealed: revealOpponentHand ? opponent.hand : null,
    handValue: getHandValue(viewer),
    opponentVisibleValue: opponent.hand.filter(c => !c.hidden).reduce((sum, c) => sum + c.value, 0),
    opponentHiddenCount: opponent.hand.filter(c => c.hidden).length,
    trumps: viewer.trumps.map(t => getTrumpDisplayInfo(game, t)),
    tableTrumps: viewer.tableTrumps.map(t => getTrumpDisplayInfo(game, t)),
    opponentTableTrumps: opponent.tableTrumps.map(t => getTrumpDisplayInfo(game, t)),
    opponentTrumpCount: opponent.trumps.length,
    standing: viewer.standing,
    opponentStanding: opponent.standing,
    hasLoserCard: viewer.hasLoserCard,
    opponentHasLoserCard: revealOpponentHand ? opponent.hasLoserCard : false,
    myHighlightIndex,
    opponentHighlightIndex,
  };
}

function broadcastGameState(code) {
  const room = getRoom(code);
  if (!room || !room.gameState) return;
  const game = room.gameState;
  const roundJustEnded = !!room.roundEndInfo;
  const justDealt = !!room.justDealt;

  const lastTrumpPlays = (game.trumpPlayEvents || []).map(event => ({
    playerId: event.playerId,
    trump: getTrumpDisplayInfo(game, event.trump),
    success: event.success,
    wasExact: event.wasExact ?? null,
  }));
  game.trumpPlayEvents = [];

  const moveHighlights = game.pendingMoveHighlights || [];
  game.pendingMoveHighlights = [];

  const secondChanceEvents = game.pendingSecondChanceEvents || [];
  game.pendingSecondChanceEvents = [];

  const activePlayerId = game.turnOrder[game.currentPlayerIndex];
  const activePlayerObj = room.players.find(p => p.id === activePlayerId);
  const timerActive = !!activePlayerObj && (activePlayerObj.isBot || activePlayerObj.isConnected) && room.timerEnabled && !game.gameOver;

  const isBlitz = game.matchConfig.gameModes.includes('blitz');

  const baseDurationMs = isBlitz
    ? (room.blitzTimeRemaining[activePlayerId] ?? BLITZ_BASE_TIME_MS)
    : STANDARD_BASE_TIME_MS;

  const turnElapsedMs = (timerActive && room.turnStartTime) ? (Date.now() - room.turnStartTime) : 0;
  const turnRemainingSeconds = Math.max(0, (baseDurationMs - turnElapsedMs) / 1000 - 0.5);

  room.players.forEach(player => {
    if (player.isBot) return;
    const playerSocket = io.sockets.sockets.get(player.socketId);
    if (!playerSocket) return;

    const playerView = buildPlayerView(game, player.id, roundJustEnded, moveHighlights);
    if (room.isTutorial && !roundJustEnded) {
      const oppId = getOpponentId(game, player.id);
      playerView.opponentHasLoserCard = game.players[oppId].hasLoserCard;
    }

    playerSocket.emit('game_update', {
      ...playerView,
      matchConfig: game.matchConfig,
      targetNumber: game.targetNumber,
      bet: game.bet,
      killerState: game.killerState,
      turnOrder: game.turnOrder,
      currentPlayerIndex: game.currentPlayerIndex,
      consecutiveStands: game.consecutiveStands,
      standAgainNotice: game.standAgainNotice || null,
      lastTimedOutPlayerId: room.lastTimedOutPlayerId,
      lastTrumpPlays,
      secondChanceEvents,
      dealSequence: justDealt ? game.dealSequence : null,
      roundEndInfo: room.roundEndInfo,
      timerActive,
      turnRemainingSeconds,
      blitzTimeRemaining: isBlitz ? room.blitzTimeRemaining : null,
      nextCardHighlight: getNextCardHighlightInfo(game),
      deckSize: game.deck.length,
      players: maskPlayersForClient(room.players),
      gameOver: game.gameOver,
      winner: (game.winner !== null && game.winner !== undefined) ? {
        id: game.winner,
        name: room.players.find(p => p.id === game.winner)?.name || null,
      } : null,
      tutorialType: room.isTutorial ? room.tutorialType : null,
      tutorialKillerIntro: !!room.pendingTutorialKillerIntro,
      isTutorial: room.isTutorial || false,
      tutorialStep: room.isTutorial && room.currentTutorialStep ? {
        id: room.currentTutorialStep.id,
        instruction: room.currentTutorialStep.instruction,
        allowedActions: room.currentTutorialStep.allowedActions,
        requiresAction: room.currentTutorialStep.requiresAction,
        noManualAdvance: !!room.currentTutorialStep.noManualAdvance,
        holdFinalReveal: !!room.currentTutorialStep.holdFinalReveal,
        successMessage: room.currentTutorialStep.successMessage || null,
        highlightElements: room.currentTutorialStep.highlightElements || [],
        highlightButton: room.currentTutorialStep.highlightButton || null,
        stepNumber: room.currentTutorialStep.index + 1,
        totalSteps: TUTORIAL_SCRIPTS[room.tutorialType].length,
      } : null,
      tutorialAwaitingNext: !!room.tutorialAwaitingNext,
      tutorialComplete: !!room.tutorialComplete,
      tutorialTimerActive: !!room.tutorialTimerActive,
      tutorialTimerRemainingSeconds: (room.tutorialTimerActive && room.tutorialTimerStart)
        ? Math.max(0, (room.tutorialTimerDurationMs - (Date.now() - room.tutorialTimerStart)) / 1000)
        : 0,
      tutorialTimerDurationSeconds: room.tutorialTimerDurationMs ? room.tutorialTimerDurationMs / 1000 : 0,
      timerEnabled: room.timerEnabled,
    });
  });
  room.lastTimedOutPlayerId = null;
  room.roundEndInfo = null;
  room.justDealt = false;
  room.pendingTutorialKillerIntro = false;

  if (game.gameOver) {
    if (!room.winnerLogged) {
      room.winnerLogged = true;
      const winnerPlayer = room.players.find(p => p.id === game.winner);
      const winnerName = winnerPlayer?.name || 'Unknown';
      const isBot = winnerPlayer?.isBot ? ' (Bot)' : '';
      logActivity(`🏆 ${winnerName}${isBot} won in room ${maskCode(code)}`);
    }
    room.closing = true;
    if (room.gameOverCloseTimer) clearTimeout(room.gameOverCloseTimer);
    room.gameOverCloseTimer = setTimeout(() => {
      room.players.forEach(p => { p.reconnectToken = null; });
      closeRoom(code);
      logActivity(`Room ${maskCode(code)} closed after game over`);
    }, GAME_OVER_CLOSE_MS);
  }
}

function maskCode(code) {
  return code.slice(0, 2) + "**";
}

server.listen(3002, () => {
  console.log('Server running on port 3002');
});