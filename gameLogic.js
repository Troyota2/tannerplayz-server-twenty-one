const MIN_CARD_VALUE = 1;
const MAX_CARD_VALUE = 11;

const SAW_DISTANCE_TO_DEATH = 10;
const CHAIR_MAX_CHARGES = 16;
const BOMB_TOTAL_WIRES = 14;
const BOMB_STRIKES_TO_LOSE = 2;

function getOpponentId(game, playerId) {
  return game.turnOrder.find(id => id !== playerId);
}

function createDeck() {
  const deck = [];
  for (let value = MIN_CARD_VALUE; value <= MAX_CARD_VALUE; value++) {
    deck.push({ value });
  }
  return deck;
}

function shuffleDeck(deck) {
  const newDeck = [...deck];
  for (let i = newDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
  }
  return newDeck;
}

const TRUMP_DEFINITIONS = [
  // Number Cards
  { id: 'two_card', name: '2-Card', weight: 14, icon: '2', description: 'Draws a 2 from the deck. No effect if a 2 is already in play.' },
  { id: 'three_card', name: '3-Card', weight: 14, icon: '3', description: 'Draws a 3 from the deck. No effect if a 3 is already in play.' },
  { id: 'four_card', name: '4-Card', weight: 14, icon: '4', description: 'Draws a 4 from the deck. No effect if a 4 is already in play.' },
  { id: 'five_card', name: '5-Card', weight: 14, icon: '5', description: 'Draws a 5 from the deck. No effect if a 5 is already in play.' },
  { id: 'six_card', name: '6-Card', weight: 14, icon: '6', description: 'Draws a 6 from the deck. No effect if a 6 is already in play.' },
  { id: 'seven_card', name: '7-Card', weight: 14, icon: '7', description: 'Draws a 7 from the deck. No effect if a 7 is already in play.' },

  // Bet Changers
  { id: 'one_up', name: 'One-Up', weight: 50, icon: '+1', description: 'Stays on the table and increases the round\'s bet by 1.' },
  { id: 'two_up', name: 'Two-Up', weight: 40, icon: '+2', description: 'Stays on the table and increases the round\'s bet by 2.' },
  { id: 'shield', name: 'Shield', weight: 50, icon: '-1', description: 'Stays on the table and decreases the round\'s bet by 1.' },
  { id: 'shield_plus', name: 'Shield+', weight: 40, icon: '-2', description: 'Stays on the table and decreases the round\'s bet by 2.' },
  { id: 'bloodshed', name: 'Bloodshed', weight: 40, icon: '🩸', description: 'Draws 1 trump card immediately, then stays on the table increasing the round\'s bet by 1.' },

  // Go For's
  { id: 'go_for_seventeen', name: 'Go For 17', weight: 30, icon: '17', description: 'Stays on the table and changes the target number to 17. Removing it resets the target to 21. Placing another "Go For" trump card replaces it.' },
  { id: 'go_for_twenty_four', name: 'Go For 24', weight: 30, icon: '24', description: 'Stays on the table and changes the target number to 24. Removing it resets the target to 21. Placing another "Go For" trump card replaces it.' },
  { id: 'go_for_twenty_seven', name: 'Go For 27', weight: 30, icon: '27', description: 'Stays on the table and changes the target number to 27. Removing it resets the target to 21. Placing another "Go For" trump card replaces it.' },

  // Hand Editors
  { id: 'return', name: 'Return', weight: 50, icon: '↩️', description: 'Withdraws the most recently drawn card from your own hand and places it back randomly into the deck.' },
  { id: 'remove', name: 'Remove', weight: 50, icon: '🗑️', description: 'Withdraws the most recently drawn card from your opponent and places it back randomly into the deck.' },
  { id: 'exchange', name: 'Exchange', weight: 20, icon: '⇄', description: 'Swaps your most recently drawn card with your opponent\'s most recently drawn card.' },
  { id: 'hush', name: 'Hush', weight: 50, icon: '🤫', description: 'Immediately draws the next card from the deck as hidden. Your opponent cannot see the value of this card.' },
  { id: 'perfect_draw', name: 'Perfect Draw', weight: 50, icon: '🎯', description: 'Draws the best available card that will get you closest to the target without going over. Fails if no card is low enough.'},
  { id: 'refresh', name: 'Refresh', weight: 40, icon: '🆕', description: 'Discards your entire hand and deals you a new one.' },
  { id: 'disservice', name: 'Disservice', weight: 20, icon: '😈', description: 'Forces your opponent to immediately draw the next card from the deck.' },
  { id: 'misdeal', name: 'Misdeal', weight: 20, icon: '🔀', description: 'If your opponent\'s hand exactly equals the target number, replace their entire hand with a new one.' },
  { id: 'mulligan', name: 'Mulligan', weight: 30, icon: '♻️', description: 'Swaps your most recently drawn hidden card with the card at the top of the deck as hidden. Your opponent cannot see the value of this card.' },

  // Table Trump Removers
  { id: 'destroy', name: 'Destroy', weight: 20, icon: '💥', description: 'Removes the most recently placed trump card on your opponent\'s side of the table.' },
  { id: 'snatch', name: 'Snatch', weight: 20, icon: '🤏', description: 'Removes the most recently placed trump card on your opponent\'s side of the table and places it in your inventory.' },
  { id: 'reincarnation', name: 'Reincarnation', weight: 30, icon: '🔄', description: 'Removes the most recently played trump card on your side of the table and draws a new trump card. Does not give you a trump card if nothing removed.' },

  // Miscellaneous
  { id: 'charity', name: 'Charity', weight: 30, icon: '🎁', description: 'Whoever is the closest to death draws 1 trump card. If tied, both draw 1 trump card.'},
  { id: 'friendship', name: 'Friendship', weight: 30, icon: '🤝', description: 'Draws you 2 trump cards and your opponent 1 trump card.' },
  { id: 'spotlight', name: 'Spotlight', weight: 30, icon: '🔦', description: 'Highlights the opponent\'s current highest card. This card doesn\'t lose its highlight until the round ends.' },
  { id: 'lowlight', name: 'Lowlight', weight: 30, icon: '🌑', description: 'Highlights the opponent\'s current lowest card. This card doesn\'t lose its highlight until the round ends.' },
  { id: 'underhand', name: 'Underhand', weight: 15, icon: '⬇️', description: 'Stays on the table. At the end of the round, whoever has the lowest hand total draws 1 card. If tied, nothing happens.' },
  { id: 'second_chance', name: 'Second Chance', weight: 15, icon: '🍀', description: 'Stays on the table. If a hit puts anyone over the target, shuffle that card back into the deck. Only one triggers if there\'s multiple.' },
  { id: 'bless', name: 'Bless', weight: 15, icon: '🙏', description: 'Stays on the table. If someone is about to die this round on the killer\'s advance, they will instead be left one away from death.' },
];

const TRUMP_SYMBOL_POOL = [
  // Letters
  'A','B','C','D','E','F','G','H','J','K','L','M',
  'N','P','Q','R','S','T','U','V','W','X','Y','Z',
  // Numbers
  '0','1','2','3','4','5','6','7','8','9',
  // Symbols
  '!','@','#','$','%','&','*','+','=','?','~','^',
];

function generateTrumpSymbolMap() {
  const shuffledSymbols = shuffleDeck(TRUMP_SYMBOL_POOL);
  const map = {};
  TRUMP_DEFINITIONS.forEach((trump, index) => {
    map[trump.id] = shuffledSymbols[index];
  });
  return map;
}

function drawTrump() {
  const totalWeight = TRUMP_DEFINITIONS.reduce((sum, t) => sum + t.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const trump of TRUMP_DEFINITIONS) {
    if (roll < trump.weight) return { ...trump };
    roll -= trump.weight;
  }
  return { ...TRUMP_DEFINITIONS[0] }; // Fallback
}

function grantTrumpToSinglePlayer(game, playerId, trump, modes) {
  if (modes.includes('quickdraw')) {
    const result = resolveTrump(game, playerId, trump);
    if (modes.includes('cipher')) {
      game.revealedTrumpIds.add(trump.id);
    }
    return { autoPlayed: true, result };
  }
  game.players[playerId].trumps.push(trump);
  return { autoPlayed: false };
}

function grantTrump(game, playerId, trump) {
  const modes = game.matchConfig.gameModes;
  const primary = grantTrumpToSinglePlayer(game, playerId, trump, modes);

  if (modes.includes('mirror')) {
    const opponentId = getOpponentId(game, playerId);
    grantTrumpToSinglePlayer(game, opponentId, { ...trump }, modes);
  }

  return { trump, autoPlayed: primary.autoPlayed, result: primary.result };
}

function createPlayer(id, name) {
  return {
    id,
    name,
    hand: [], // Array of { value, hidden }
    trumps: [],
    tableTrumps: [],
    standing: false,
    hasLoserCard: false,
  };
}

function getHandValue(player) {
  return player.hand.reduce((sum, card) => sum + card.value, 0);
}

function isBusted(player, targetNumber) {
  return getHandValue(player) > targetNumber;
}

function createKillerState(matchConfig, turnOrder) {
  switch (matchConfig.killerType) {
    case 'chair':
      return { charges: { [turnOrder[0]]: 0, [turnOrder[1]]: 0 } };
    case 'bomb':
      return {
        wires: {
          [turnOrder[0]]: Array(BOMB_TOTAL_WIRES).fill(null),
          [turnOrder[1]]: Array(BOMB_TOTAL_WIRES).fill(null),
        },
        strikes: { [turnOrder[0]]: 0, [turnOrder[1]]: 0 },
      };
    case 'saw':
    default:
      return { position: 0 };
  }
}

function initializeGameState(player1Info, player2Info, matchConfig) {
  const deck = shuffleDeck(createDeck());
  const players = {};
  players[player1Info.id] = createPlayer(player1Info.id, player1Info.name);
  players[player2Info.id] = createPlayer(player2Info.id, player2Info.name);

  const turnOrder = [player1Info.id, player2Info.id];

  return {
    players,
    deck,
    targetNumber: 21,
    bet: 1,
    baseBet: 1,
    turnOrder,
    currentPlayerIndex: 0,
    lastRoundWinnerId: null,
    roundNumber: 1,
    consecutiveStands: 0,
    matchConfig,
    killerState: createKillerState(matchConfig, turnOrder),
    gameOver: false,
    winner: null,
    trumpSymbolMap: matchConfig.gameModes.includes('cipher') ? generateTrumpSymbolMap() : null,
    revealedTrumpIds: new Set(),
    trumpPlayEvents: [],
    pendingTrumpToastEvents: [],
    pendingMoveHighlights: [],
    pendingSecondChanceEvents: [],
    standAgainNotice: null,
  };
}

function setInitialBet(game, initialBet) {
  game.initialBet = initialBet;
  game.baseBet = initialBet;
  game.bet = initialBet;
}

function dealTrumpsToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };

  if (game.roundNumber === 1) {
    return { success: true, granted: [] };
  }

  const drawCount = game.matchConfig.gameModes.includes('quickdraw') ? 1 : 2;
  const granted = [];
  for (let i = 0; i < drawCount; i++) {
    granted.push(grantTrump(game, playerId, drawTrump()));
  }
  return { success: true, granted };
}

function dealHiddenCardToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };
  const card = getNextCard(game);
  if (card === null) return { success: false, reason: 'no_cards_left' };
  player.hand.push({ ...card, hidden: true });
  return { success: true, card };
}

function dealShownCardToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };
  const card = getNextCard(game);
  if (card === null) return { success: false, reason: 'no_cards_left' };
  player.hand.push({ ...card, hidden: false });
  return { success: true, card };
}

function getTrumpDisplayInfo(game, trump) {
  const isHiddenMode = game.matchConfig.gameModes.includes('cipher');
  const isRevealed = game.revealedTrumpIds.has(trump.id);
  if (!isHiddenMode || isRevealed) {
    return { id: trump.id, name: trump.name, description: trump.description, icon: trump.icon };
  }
  return { symbol: game.trumpSymbolMap[trump.id] };
}

function resolveTrump(game, playerId, trump) {
  game.trumpPlayEvents.push({ playerId, trump });
  game.pendingTrumpToastEvents.push(playerId);
  switch (trump.id) {
    case 'two_card': return resolveNumberCardTrump(game, playerId, 2);
    case 'three_card': return resolveNumberCardTrump(game, playerId, 3);
    case 'four_card': return resolveNumberCardTrump(game, playerId, 4);
    case 'five_card': return resolveNumberCardTrump(game, playerId, 5);
    case 'six_card': return resolveNumberCardTrump(game, playerId, 6);
    case 'seven_card': return resolveNumberCardTrump(game, playerId, 7);
    case 'one_up': return resolveBetChangerTrump(game, playerId, trump, 1);
    case 'two_up': return resolveBetChangerTrump(game, playerId, trump, 2);
    case 'shield': return resolveBetChangerTrump(game, playerId, trump, -1);
    case 'shield_plus': return resolveBetChangerTrump(game, playerId, trump, -2);
    case 'bloodshed': return resolveBloodshedTrump(game, playerId, trump);
    case 'go_for_seventeen': return resolveGoForTrump(game, playerId, trump, 17);
    case 'go_for_twenty_four': return resolveGoForTrump(game, playerId, trump, 24);
    case 'go_for_twenty_seven': return resolveGoForTrump(game, playerId, trump, 27);
    case 'return': return resolveReturnTrump(game, playerId);
    case 'remove': return resolveRemoveTrump(game, playerId);
    case 'exchange': return resolveExchangeTrump(game, playerId);
    case 'hush': return resolveHushTrump(game, playerId);
    case 'perfect_draw': return resolvePerfectDrawTrump(game, playerId);
    case 'refresh': return resolveRefreshTrump(game, playerId);
    case 'disservice': return resolveDisserviceTrump(game, playerId);
    case 'misdeal': return resolveMisdealTrump(game, playerId);
    case 'mulligan': return resolveMulliganTrump(game, playerId);
    case 'destroy': return resolveDestroyTrump(game, playerId);
    case 'snatch': return resolveSnatchTrump(game, playerId);
    case 'reincarnation': return resolveReincarnationTrump(game, playerId);
    case 'charity': return resolveCharityTrump(game, playerId);
    case 'friendship': return resolveFriendshipTrump(game, playerId);
    case 'spotlight': return resolveSpotlightTrump(game, playerId);
    case 'lowlight': return resolveLowlightTrump(game, playerId);
    case 'underhand': return resolveUnderhandTrump(game, playerId, trump);
    case 'second_chance': return resolveSecondChanceTrump(game, playerId, trump);
    case 'bless': return resolveBlessTrump(game, playerId, trump);
    default:
      return { success: false, reason: 'not_implemented' };
  }
}

function resolveNumberCardTrump(game, playerId, value) {
  if (valueExistsInEitherHand(game, value)) {
    return { success: false, reason: 'value_already_in_play' };
  }

  const card = findAndRemoveCardFromDeck(game, value);
  if (card === null) {
    return { success: false, reason: 'no_cards_left' };
  }

  const player = game.players[playerId];
  player.hand.push({ ...card, hidden: false });
  return { success: true, card };
}

function resolveBetChangerTrump(game, playerId, trump, betDelta) {
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump, betDelta });
  recalculateBet(game);
  return { success: true, newBet: game.bet };
}

function resolveBloodshedTrump(game, playerId, trump) {
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump, betDelta: 1 });
  recalculateBet(game);
  const trumpDrawn = drawTrump();
  const trumpGrant = grantTrump(game, playerId, trumpDrawn);
  return { success: true, newBet: game.bet, trumpDrawn, trumpGrant };
}

function resolveGoForTrump(game, playerId, trump, targetValue) {
  removeActiveGoFor(game);
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump, targetValue });
  recalculateTargetNumber(game);
  return { success: true, newTargetNumber: game.targetNumber };
}

function resolveReturnTrump(game, playerId) {
  const player = game.players[playerId];
  if (player.hand.length === 0) {
    return { success: false, reason: 'no_card_to_return' };
  }
  const card = player.hand.pop();
  insertCardAtRandomDeckPosition(game, card);
  return { success: true, card };
}

function resolveRemoveTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];
  if (opponent.hand.length === 0) {
    return { success: false, reason: 'no_card_to_return' };
  }
  const card = opponent.hand.pop();
  insertCardAtRandomDeckPosition(game, card);
  return { success: true, card, opponentId };
}

function resolveExchangeTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const player = game.players[playerId];
  const opponent = game.players[opponentId];

  if (player.hand.length === 0 || opponent.hand.length === 0) {
    return { success: false, reason: 'nothing_to_exchange' };
  }

  const playerCard = player.hand[player.hand.length - 1];
  const opponentCard = opponent.hand[opponent.hand.length - 1];

  player.hand[player.hand.length - 1] = opponentCard;
  opponent.hand[opponent.hand.length - 1] = playerCard;

  return { success: true, playerCard: opponentCard, opponentCard: playerCard };
}

function resolveHushTrump(game, playerId) {
  const card = getNextCard(game);
  if (card === null) {
    return { success: false, reason: 'no_cards_left' };
  }
  const player = game.players[playerId];
  player.hand.push({ ...card, hidden: true });
  return { success: true, card };
}

function resolvePerfectDrawTrump(game, playerId) {
  const player = game.players[playerId];
  const currentValue = getHandValue(player);
  const room = game.targetNumber - currentValue;

  const candidates = game.deck.filter(card => card.value <= room);
  if (candidates.length === 0) {
    return { success: false, reason: room < 0 ? 'already_busted' : 'no_cards_left' };
  }

  const best = candidates.reduce((a, b) => (b.value > a.value ? b : a));
  const card = findAndRemoveCardFromDeck(game, best.value);
  player.hand.push({ ...card, hidden: false });
  return { success: true, card, room, wasExact: card.value === room };
}

function resolveRefreshTrump(game, playerId) {
  const player = game.players[playerId];
  for (const card of player.hand) {
    insertCardAtRandomDeckPosition(game, card);
  }
  player.hand = [];

  const hidden = getNextCard(game);
  const dealtHidden = hidden !== null;
  if (dealtHidden) {
    player.hand.push({ ...hidden, hidden: true });
  }

  const shown = getNextCard(game);
  const dealtShown = shown !== null;
  if (dealtShown) {
    player.hand.push({ ...shown, hidden: false });
  }

  return { success: true, dealtHidden, dealtShown };
}

function resolveDisserviceTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];
  const card = getNextCard(game);
  if (card === null) {
    return { success: false, reason: 'no_cards_left' };
  }
  opponent.hand.push({ ...card, hidden: false });
  return { success: true, card, opponentId };
}

function resolveMisdealTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];

  if (getHandValue(opponent) !== game.targetNumber) {
    return { success: false, reason: 'opponent_not_at_target' };
  }

  for (const card of opponent.hand) {
    insertCardAtRandomDeckPosition(game, card);
  }
  opponent.hand = [];

  const hidden = getNextCard(game);
  const dealtHidden = hidden !== null;
  if (dealtHidden) {
    opponent.hand.push({ ...hidden, hidden: true });
  }

  const shown = getNextCard(game);
  const dealtShown = shown !== null;
  if (dealtShown) {
    opponent.hand.push({ ...shown, hidden: false });
  }

  return { success: true, opponentId, dealtHidden, dealtShown };
}

function resolveMulliganTrump(game, playerId) {
  const player = game.players[playerId];

  let handIndex = -1;
  for (let i = player.hand.length - 1; i >= 0; i--) {
    if (player.hand[i].hidden) {
      handIndex = i;
      break;
    }
  }
  if (handIndex === -1) {
    return { success: false, reason: 'no_hidden_card' };
  }
  if (game.deck.length === 0) {
    return { success: false, reason: 'no_cards_left' };
  }

  const oldCard = player.hand[handIndex];
  const newCard = getNextCard(game);

  player.hand[handIndex] = { ...newCard, hidden: true };
  game.deck.push({ ...oldCard });

  return { success: true, oldCard, newCard, handIndex };
}

function resolveDestroyTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];
  if (opponent.tableTrumps.length === 0) {
    return { success: false, reason: 'nothing_to_destroy' };
  }
  const destroyed = opponent.tableTrumps.pop();
  recalculateBet(game);
  recalculateTargetNumber(game);
  return { success: true, destroyed, opponentId };
}

function resolveSnatchTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];
  const player = game.players[playerId];

  if (opponent.tableTrumps.length === 0) {
    return { success: false, reason: 'nothing_to_snatch' };
  }

  const snatched = opponent.tableTrumps.pop();
  recalculateBet(game);
  recalculateTargetNumber(game);

  player.trumps.push(snatched);

  return { success: true, snatched, opponentId };
}

function resolveReincarnationTrump(game, playerId) {
  const player = game.players[playerId];
  let removed = null;
  let trumpDrawn = null;
  let trumpGrant = null;

  if (player.tableTrumps.length > 0) {
    removed = player.tableTrumps.pop();
    recalculateBet(game);
    recalculateTargetNumber(game);
    trumpDrawn = drawTrump();
    trumpGrant = grantTrump(game, playerId, trumpDrawn);
  }

  return { success: true, removed, trumpDrawn, trumpGrant };
}

function resolveCharityTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const playerDistance = getDistanceToLoss(game, playerId);
  const opponentDistance = getDistanceToLoss(game, opponentId);

  const drawnFor = playerDistance === opponentDistance
    ? [playerId, opponentId]
    : [playerDistance < opponentDistance ? playerId : opponentId];
  
  const drawnTrumps = {};
  const trumpGrants = {};
  for (const id of drawnFor) {
    const trumpDrawn = drawTrump();
    trumpGrants[id] = grantTrump(game, id, trumpDrawn);
    drawnTrumps[id] = trumpDrawn;
  }

  return { success: true, drawnFor, drawnTrumps, trumpGrants };
}

function resolveFriendshipTrump(game, playerId) {
  const opponentId = getOpponentId(game, playerId);

  const playerDrawn = [drawTrump(), drawTrump()];
  const playerGrants = playerDrawn.map(t => grantTrump(game, playerId, t));

  const opponentDrawn = drawTrump();
  const opponentGrant = grantTrump(game, opponentId, opponentDrawn);

  return { success: true, playerDrawn, opponentDrawn, playerGrants, opponentGrant };
}

function resolveHighlightTrump(game, playerId, mode) {
  const opponentId = getOpponentId(game, playerId);
  const opponent = game.players[opponentId];

  if (opponent.hand.length === 0) {
    return { success: false, reason: 'no_cards_to_highlight' };
  }

  const targetCard = mode === 'highest'
    ? opponent.hand.reduce((a, b) => (b.value > a.value ? b : a))
    : opponent.hand.reduce((a, b) => (b.value < a.value ? b : a));

  const otherValues = opponent.hand
    .filter(c => c !== targetCard)
    .map(c => c.value);

  targetCard.highlightedBy = playerId;
  targetCard.highlightMode = mode;
  targetCard.highlightBound = otherValues.length > 0
    ? (mode === 'highest' ? Math.max(...otherValues) : Math.min(...otherValues))
    : null;

  game.pendingMoveHighlights.push({ playerId: opponentId, index: opponent.hand.indexOf(targetCard) });

  return { success: true, opponentId, targetCard };
}

function resolveSpotlightTrump(game, playerId) {
  return resolveHighlightTrump(game, playerId, 'highest');
}

function resolveLowlightTrump(game, playerId) {
  return resolveHighlightTrump(game, playerId, 'lowest');
}

function resolveUnderhandTrump(game, playerId, trump) {
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump });
  return { success: true };
}

function applyUnderhandEndOfRound(game) {
  const [p1Id, p2Id] = game.turnOrder;
  const p1 = game.players[p1Id];
  const p2 = game.players[p2Id];

  const activeCount = p1.tableTrumps.filter(t => t.id === 'underhand').length
    + p2.tableTrumps.filter(t => t.id === 'underhand').length;

  const draws = [];
  for (let i = 0; i < activeCount; i++) {
    const p1Value = getHandValue(p1);
    const p2Value = getHandValue(p2);

    if (p1Value === p2Value) continue;

    const targetId = p1Value < p2Value ? p1Id : p2Id;
    const card = getNextCard(game);
    if (card === null) continue;

    game.players[targetId].hand.push({ ...card, hidden: false});
    draws.push({ targetId, card });
  }

  return draws;
}

function resolveSecondChanceTrump(game, playerId, trump) {
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump });
  return { success: true };
}

function applySecondChance(game, playerId) {
  const opponentId = getOpponentId(game, playerId);
  const player = game.players[playerId];
  const opponent = game.players[opponentId];

  let ownerId = null;
  let removeIndex = player.tableTrumps.findIndex(t => t.id === 'second_chance');

  if (removeIndex !== -1) {
    ownerId = playerId;
  } else {
    removeIndex = opponent.tableTrumps.findIndex(t => t.id === 'second_chance');
    if (removeIndex !== -1) {
      ownerId = opponentId;
    }
  }

  if (ownerId === null) {
    return { triggered: false, cardReturned: null };
  }

  const cardReturned = player.hand.length > 0 ? player.hand.pop() : null;
  if (cardReturned !== null) {
    insertCardAtRandomDeckPosition(game, cardReturned);
  }

  game.players[ownerId].tableTrumps.splice(removeIndex, 1);

  return { triggered: true, cardReturned, consumedFrom: ownerId };
}

function resolveBlessTrump(game, playerId, trump) {
  const player = game.players[playerId];
  player.tableTrumps.push({ ...trump });
  return { success: true };
}

function startRound(game) {
  game.deck = shuffleDeck(createDeck());
  game.targetNumber = 21;
  game.consecutiveStands = 0;
  game.standAgainNotice = null;
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    player.hand = [];
    player.tableTrumps = [];
    player.standing = false;
    player.hasLoserCard = false;
  }
  game.baseBet = (game.initialBet ?? 1) + (game.roundNumber - 1);
  recalculateBet(game);
}

function getNextCard(game) {
  if (game.deck.length === 0) return null;
  const card = game.deck.pop();
  const { highlightedBy, highlightMode, highlightBound, ...cleanCard } = card;
  return cleanCard;
}

function determineStartingPlayer(game) {
  const startingPlayerId = game.lastRoundWinnerId !== null
    ? game.lastRoundWinnerId
    : game.turnOrder[Math.floor(Math.random() * 2)];
  game.currentPlayerIndex = game.turnOrder.indexOf(startingPlayerId);
}

function nextTurn(game) {
  game.currentPlayerIndex = (game.currentPlayerIndex + 1) % 2;
}

function hit(game, playerId) {
  const player = game.players[playerId];
  if (game.turnOrder[game.currentPlayerIndex] !== playerId) {
    return { success: false, reason: 'not_your_turn' };
  }

  if (player.hasLoserCard) {
    return { success: false, reason: 'has_loser_card' };
  }

  if (isBusted(player, game.targetNumber)) {
    return { success: false, reason: 'busted' };
  }

  const card = getNextCard(game);
  if (card === null) {
    return { success: false, reason : 'no_cards_left' };
  }

  player.standing = false;
  player.hand.push({ ...card, hidden: false });
  game.consecutiveStands = 0;
  game.standAgainNotice = null;

  let secondChanceResult = null;
  if (isBusted(player, game.targetNumber)) {
    secondChanceResult = applySecondChance(game, playerId);
    if (secondChanceResult.triggered) {
      game.pendingSecondChanceEvents.push({
        savedPlayerId: playerId,
        cardValue: secondChanceResult.cardReturned ? secondChanceResult.cardReturned.value : null,
        consumedFrom: secondChanceResult.consumedFrom,
      });
    }
  }

  let trumpDrawn = null;
  let trumpGrant = null;
  const trumpChance = game.matchConfig.gameModes.includes('quickdraw') ? 0.5 : 0.25;
  if (game.roundNumber > 1 && Math.random() < trumpChance) {
    trumpDrawn = drawTrump();
    trumpGrant = grantTrump(game, playerId, trumpDrawn);
  }

  nextTurn(game);
  return { success: true, card, trumpDrawn, trumpGrant, secondChanceResult };
}

function stand(game, playerId) {
  const player = game.players[playerId];
  if (game.turnOrder[game.currentPlayerIndex] !== playerId) {
    return { success: false, reason: 'not_your_turn' };
  }

  player.standing = true;
  game.consecutiveStands++;
  game.standAgainNotice = null;
  const roundOver = game.consecutiveStands >= 2;
  nextTurn(game);
  return { success: true, roundOver };
}

function guessTotal(game, playerId, guess) {
  if (!game.matchConfig.gameModes.includes('mind_reader')) {
    return { success: false, reason: 'wrong_game_mode' };
  }

  if (game.turnOrder[game.currentPlayerIndex] !== playerId) {
    return { success: false, reason: 'not_your_turn' };
  }

  if (guess <= 0 || guess >= game.targetNumber) {
    return { success: false, reason: 'invalid_guess' };
  }

  const opponentId = getOpponentId(game, playerId);
  const actualTotal = getHandValue(game.players[opponentId]);
  const correct = guess === actualTotal;

  if (correct) {
    game.players[opponentId].hasLoserCard = true;
  } else {
    game.players[playerId].hasLoserCard = true;
  }

  return { success: true, correct, actualTotal, opponentId, roundOver: true };
}

function playTrump(game, playerId, trumpIndex) {
  if (game.turnOrder[game.currentPlayerIndex] !== playerId) {
    return { success: false, reason: 'not_your_turn' };
  }

  const player = game.players[playerId];
  const trump = player.trumps[trumpIndex];
  if (!trump) {
    return { success: false, reason: 'invalid_trump_index' };
  }

  player.trumps.splice(trumpIndex, 1);
  const result = resolveTrump(game, playerId, trump);
  const lastTrumpEvent = game.trumpPlayEvents[game.trumpPlayEvents.length - 1];
  if (lastTrumpEvent) {
    lastTrumpEvent.success = result.success;
    lastTrumpEvent.wasExact = result.wasExact ?? null;
  }
  if (game.matchConfig.gameModes.includes('cipher')) {
    game.revealedTrumpIds.add(trump.id);
  }
  game.consecutiveStands = 0;

  const opponentId = getOpponentId(game, playerId);

  if (trump.id === 'exchange' && result.success) {
    game.pendingMoveHighlights.push({ playerId, index: game.players[playerId].hand.length - 1 });
    game.pendingMoveHighlights.push({ playerId: opponentId, index: game.players[opponentId].hand.length - 1 });
  } else if (trump.id === 'mulligan' && result.success) {
    game.pendingMoveHighlights.push({ playerId, index: result.handIndex });
  }

  if (game.players[opponentId].standing) {
    game.standAgainNotice = opponentId;
  }

  return { success: true, trump, result };
}

function resolveRound(game) {
  const [p1Id, p2Id] = game.turnOrder;
  const p1 = game.players[p1Id];
  const p2 = game.players[p2Id];

  const underhandDraws = applyUnderhandEndOfRound(game);

  let loserId = null; // null means tie

  if (p1.hasLoserCard || p2.hasLoserCard) {
    if (p1.hasLoserCard && p2.hasLoserCard) {
      loserId = null;
    } else {
      loserId = p1.hasLoserCard ? p1Id : p2Id;
    }
  } else {
    const p1Busted = isBusted(p1, game.targetNumber);
    const p2Busted = isBusted(p2, game.targetNumber);

    if (p1Busted !== p2Busted) {
      loserId = p1Busted ? p1Id : p2Id;
    } else if (p1Busted && p2Busted) {
      const p1Value = getHandValue(p1);
      const p2Value = getHandValue(p2);
      loserId = p1Value === p2Value ? null : (p1Value > p2Value ? p1Id : p2Id);
    } else {
      const p1Value = getHandValue(p1);
      const p2Value = getHandValue(p2)
      loserId = p1Value === p2Value ? null : (p1Value > p2Value ? p2Id : p1Id);
    }
  }

  game.lastRoundWinnerId = loserId === null ? null : (loserId === p1Id ? p2Id : p1Id);
  game.roundNumber++;

    return { loserId, tie: loserId === null, underhandDraws };
}

function applyKillerResult(game, loserId) {
  switch (game.matchConfig.killerType) {
    case 'chair':
      return applyChairResult(game, loserId);
    case 'bomb':
      return applyBombResult(game, loserId);
    case 'saw':
    default:
      return applySawResult(game, loserId);
  }
}

function applySawResult(game, loserId) {
  if (loserId === null) {
    return { matchOver: false, position: game.killerState.position };
  }

  const [p1Id, p2Id] = game.turnOrder;
  const blessed = game.players[p1Id].tableTrumps.some(t => t.id === 'bless')
    || game.players[p2Id].tableTrumps.some(t => t.id === 'bless');

  const direction = loserId === game.turnOrder[0] ? -1: 1;
  const normalPosition = game.killerState.position + direction * game.bet;
  const wouldBeLethal = normalPosition <= -SAW_DISTANCE_TO_DEATH || normalPosition >= SAW_DISTANCE_TO_DEATH;
  const blessSaved = blessed && wouldBeLethal;

  if (blessSaved) {
    game.killerState.position = direction === -1 ? -(SAW_DISTANCE_TO_DEATH - 1) : (SAW_DISTANCE_TO_DEATH - 1);
  } else {
    game.killerState.position = Math.max(-SAW_DISTANCE_TO_DEATH, Math.min(SAW_DISTANCE_TO_DEATH, normalPosition));
  }

  let matchOver = false;
  if (game.killerState.position <= -SAW_DISTANCE_TO_DEATH || game.killerState.position >= SAW_DISTANCE_TO_DEATH) {
    matchOver = true;
    game.gameOver = true;
    game.winner = game.killerState.position <= -SAW_DISTANCE_TO_DEATH ? game.turnOrder[1] : game.turnOrder[0];
  }

  return { matchOver, winner: game.winner, position: game.killerState.position, blessSaved };
}

function applyChairResult(game, loserId) {
  if (loserId === null) {
    return { matchOver: false, charges: game.killerState.charges };
  }

  const [p1Id, p2Id] = game.turnOrder;
  const blessed = game.players[p1Id].tableTrumps.some(t => t.id === 'bless')
    || game.players[p2Id].tableTrumps.some(t => t.id === 'bless');

  const currentCharges = game.killerState.charges[loserId];
  const normalCharges = currentCharges + game.bet;
  const wouldBeLethal = normalCharges >= CHAIR_MAX_CHARGES;
  const blessSaved = blessed && wouldBeLethal;

  game.killerState.charges[loserId] = blessSaved
    ? CHAIR_MAX_CHARGES - 1
    : Math.min(CHAIR_MAX_CHARGES, normalCharges);

  let matchOver = false;
  if (game.killerState.charges[loserId] >= CHAIR_MAX_CHARGES) {
    matchOver = true;
    game.gameOver = true;
    game.winner = loserId === p1Id ? p2Id: p1Id;
  }

  return { matchOver, winner: game.winner, charges: game.killerState.charges, blessSaved };
}

function applyBombResult(game, loserId) {
  if (loserId === null) {
    return { matchOver: false, wires: game.killerState.wires, strikes: game.killerState.strikes };
  }

  const [p1Id, p2Id] = game.turnOrder;
  const blessed = game.players[p1Id].tableTrumps.some(t => t.id === 'bless')
    || game.players[p2Id].tableTrumps.some(t => t.id === 'bless');

  const wires = game.killerState.wires[loserId];
  const activeIndices = [];
  wires.forEach((w, i) => { if (w === null) activeIndices.push(i); });

  let wasBad = false;
  let blessSaved = false;
  let cutIndex = null;
  let badSetIndices = [];

  if (activeIndices.length > 0) {
    const badCount = Math.min(game.bet, activeIndices.length);
    const shuffled = [...activeIndices].sort(() => Math.random() - 0.5);
    badSetIndices = shuffled.slice(0, badCount);
    const badSet = new Set(badSetIndices);

    cutIndex = activeIndices[Math.floor(Math.random() * activeIndices.length)];
    wasBad = badSet.has(cutIndex);
    wires[cutIndex] = wasBad ? 'bad' : 'good';
  } else {
    wasBad = true;
  }

  if (wasBad) {
    const normalStrikes = game.killerState.strikes[loserId] + 1;
    const wouldBeLethal = normalStrikes >= BOMB_STRIKES_TO_LOSE;
    blessSaved = blessed && wouldBeLethal;

    game.killerState.strikes[loserId] = blessSaved
      ? BOMB_STRIKES_TO_LOSE - 1
      : normalStrikes;
  }

  let matchOver = false;
  if (game.killerState.strikes[loserId] >= BOMB_STRIKES_TO_LOSE) {
    matchOver = true;
    game.gameOver = true;
    game.winner = loserId === p1Id ? p2Id : p1Id;
  }

  return { matchOver, winner: game.winner, wasBad, blessSaved, cutIndex, badSetIndices, loserId, wires: game.killerState.wires, strikes: game.killerState.strikes };
}

function forceKillerDeath(game, loserId) {
  const opponentId = game.turnOrder.find(id => id !== loserId);
  let killerResult;
  switch (game.matchConfig.killerType) {
    case 'chair':
      game.killerState.charges[loserId] = CHAIR_MAX_CHARGES;
      killerResult = { matchOver: true, winner: opponentId, charges: game.killerState.charges, blessSaved: false };
      break;
    case 'bomb': {
      const wires = game.killerState.wires[loserId];
      const cutIndex = wires.findIndex(w => w === null);
      for (let i = 0; i < wires.length; i++) wires[i] = 'bad';
      game.killerState.strikes[loserId] = BOMB_STRIKES_TO_LOSE;
      killerResult = {
        matchOver: true,
        winner: opponentId,
        wasBad: true,
        blessSaved: false,
        cutIndex: cutIndex === -1 ? null : cutIndex,
        badSetIndices: [],
        loserId,
        wires: game.killerState.wires,
        strikes: game.killerState.strikes,
      };
      break;
    }
    case 'saw':
    default: {
      const isFirst = game.turnOrder[0] === loserId;
      game.killerState.position = isFirst ? -SAW_DISTANCE_TO_DEATH : SAW_DISTANCE_TO_DEATH;
      killerResult = { matchOver: true, winner: opponentId, position: game.killerState.position, blessSaved: false };
      break;
    }
  }
  game.gameOver = true;
  game.winner = opponentId;
  return killerResult;
}

function getDistanceToLoss(game, playerId) {
  switch (game.matchConfig.killerType) {
    case 'chair':
      return getChairDistanceToLoss(game, playerId);
    case 'bomb':
      return getBombDistanceToLoss(game, playerId);
    case 'saw':
    default:
      return getSawDistanceToLoss(game, playerId);
  }
}

function getSawDistanceToLoss(game, playerId) {
  const isFirstPlayer = game.turnOrder[0] === playerId;
  const position = game.killerState.position;
  return isFirstPlayer ? position + SAW_DISTANCE_TO_DEATH : SAW_DISTANCE_TO_DEATH - position;
}

function getChairDistanceToLoss(game, playerId) {
  return CHAIR_MAX_CHARGES - game.killerState.charges[playerId];
}

function getBombDistanceToLoss(game, playerId) {
  return BOMB_STRIKES_TO_LOSE - game.killerState.strikes[playerId];
}

function findAndRemoveCardFromDeck(game, value) {
  const index = game.deck.findIndex(card => card.value === value);
  if (index === -1) return null;
  const card = game.deck.splice(index, 1)[0];
  const { highlightedBy, highlightMode, highlightBound, ...cleanCard } = card;
  return cleanCard;
}

function insertCardAtRandomDeckPosition(game, card) {
  const index = Math.floor(Math.random() * (game.deck.length + 1));
  game.deck.splice(index, 0, { ...card });
}

function valueExistsInEitherHand(game, value) {
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    if (player.hand.some(card => card.value === value)) return true;
  }
  return false;
}

function removeActiveGoFor(game) {
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    const index = player.tableTrumps.findIndex(t => typeof t.targetValue === 'number');
    if (index !== -1) {
      return player.tableTrumps.splice(index, 1)[0];
    }
  }
  return null;
}

function computeBet(game) {
  let total = game.baseBet;
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    for (const tableTrump of player.tableTrumps) {
      if (typeof tableTrump.betDelta === 'number') {
        total += tableTrump.betDelta;
      }
    }
  }
  return Math.max(0, total);
}

function recalculateBet(game) {
  game.bet = computeBet(game);
}

function computeTargetNumber(game) {
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    const active = player.tableTrumps.find(t => typeof t.targetValue === 'number');
    if (active) return active.targetValue;
  }
  return 21;
}

function recalculateTargetNumber(game) {
  game.targetNumber = computeTargetNumber(game);
}

function calculateBustProbability(game, playerId) {
  const player = game.players[playerId];
  const room = game.targetNumber - getHandValue(player);
  if (room < 0) return 1;
  const bustingCards = game.deck.filter(c => c.value > room).length;
  return game.deck.length === 0 ? 0 : bustingCards / game.deck.length;
}

module.exports = {
  getOpponentId,
  createDeck,
  shuffleDeck,
  TRUMP_DEFINITIONS,
  drawTrump,
  grantTrump,
  generateTrumpSymbolMap,
  getTrumpDisplayInfo,
  createPlayer,
  getHandValue,
  isBusted,
  initializeGameState,
  setInitialBet,
  computeBet,
  recalculateBet,
  recalculateTargetNumber,
  dealTrumpsToPlayer,
  dealHiddenCardToPlayer,
  dealShownCardToPlayer,
  findAndRemoveCardFromDeck,
  valueExistsInEitherHand,
  resolveTrump,
  resolveNumberCardTrump,
  resolveBetChangerTrump,
  resolveBloodshedTrump,
  resolveReturnTrump,
  resolveRemoveTrump,
  resolveExchangeTrump,
  resolveHushTrump,
  resolvePerfectDrawTrump,
  resolveRefreshTrump,
  resolveDisserviceTrump,
  resolveMisdealTrump,
  resolveMulliganTrump,
  resolveDestroyTrump,
  resolveSnatchTrump,
  resolveReincarnationTrump,
  resolveCharityTrump,
  resolveFriendshipTrump,
  resolveHighlightTrump,
  resolveSpotlightTrump,
  resolveLowlightTrump,
  resolveUnderhandTrump,
  applyUnderhandEndOfRound,
  resolveSecondChanceTrump,
  applySecondChance,
  resolveBlessTrump,
  playTrump,
  startRound,
  getNextCard,
  insertCardAtRandomDeckPosition,
  determineStartingPlayer,
  nextTurn,
  hit,
  stand,
  guessTotal,
  resolveRound,
  applyKillerResult,
  applySawResult,
  applyChairResult,
  applyBombResult,
  forceKillerDeath,
  getDistanceToLoss,
  calculateBustProbability,
  MIN_CARD_VALUE,
  MAX_CARD_VALUE,
};