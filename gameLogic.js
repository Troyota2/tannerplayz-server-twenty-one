const MIN_CARD_VALUE = 1;
const MAX_CARD_VALUE = 11;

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
  { id: 'two_card', name: '2-Card', weight: 14 }, // Draws a 2 from the deck. No effect (with a message) if a 2 is already in either player's hand.
  { id: 'three_card', name: '3-Card', weight: 14 }, // Draws a 3 from the deck. No effect (with a message) if a 3 is already in either player's hand.
  { id: 'four_card', name: '4-Card', weight: 14 }, // Draws a 4 from the deck. No effect (with a message) if a 4 is already in either player's hand.
  { id: 'five_card', name: '5-Card', weight: 14 }, // Draws a 5 from the deck. No effect (with a message) if a 5 is already in either player's hand.
  { id: 'six_card', name: '6-Card', weight: 14 }, // Draws a 6 from the deck. No effect (with a message) if a 6 is already in either player's hand.
  { id: 'seven_card', name: '7-Card', weight: 14 }, // Draws a 7 from the deck. No effect (with a message) if a 7 is already in either player's hand.

  // Bet Changers
  { id: 'one_up', name: 'One-Up', weight: 50 }, // Stays on the table. Increases the round's bet by 1. Stacks with other One-Ups/Two-Ups.
  { id: 'two_up', name: 'Two-Up', weight: 40 }, // Stays on the table. Increases the round's bet by 2. Stacks with other One-Ups/Two-Ups.
  { id: 'shield', name: 'Shield', weight: 50 }, // Stays on the table. Decreases the round's bet by 1. Stacks with other Shields/Shield+'s.
  { id: 'shield_plus', name: 'Shield+', weight: 40 }, // Stays on the table. Decreases the round's bet by 2. Stacks with other Shields/Shield+'s.
  { id: 'bloodshed', name: 'Bloodshed', weight: 40 }, // Stays on the table. Draw 1 trump card, and increases the round's bet by 1.

  // Go For's
  { id: 'go_for_seventeen', name: 'Go For 17', weight: 30 }, // Stays on the table. Changes the target number to 17. Removing it (or placing another Go For) resets the target to 21.
  { id: 'go_for_twenty_four', name: 'Go For 24', weight: 30 }, // Stays on the table. Changes the target number to 24. Removing it (or placing another Go For) resets the target to 21.
  { id: 'go_for_twenty_seven', name: 'Go For 27', weight: 30 }, // Stays on the table. Changes the target number to 27. Removing it (or placing another Go For) resets the target to 21.

  // Hand Editors
  { id: 'return', name: 'Return', weight: 50 }, // Removes the most recently drawn card from your own hand and places it back randomly in the deck.
  { id: 'remove', name: 'Remove', weight: 50 }, // Removes the most recently drawn card from your opponent's hand and places it back randomly in the deck.
  { id: 'exchange', name: 'Exchange', weight: 20 }, // Swaps your most recently drawn card with your opponent's most recently drawn card.
  { id: 'hush', name: 'Hush', weight: 50 }, // Draws a card from the deck directly into your hand as a hidden card, even from yourself.
  { id: 'perfect_draw', name: 'Perfect Draw', weight: 50 }, // Draws the best available card that gets you closest to the target without going over. Fails if it would bust you, or if the deck is empty. Never gives a hidden card.
  { id: 'refresh', name: 'Refresh', weight: 40 }, // Discards your entire hand (including hidden cards) and deals you 2 brand-new cards (1 of them hidden).
  { id: 'disservice', name: 'Disservice', weight: 20 }, // Forces your opponent to immediately draw a card from the deck. That forced draw cannot trigger a trump card roll.

  // Miscellaneous
  { id: 'destroy', name: 'Destroy', weight: 20 }, // Destroys the most recently placed trump on the opponent's side of the table. No effect if the opponent has nothing on the table.
  { id: 'reincarnation', name: 'Reincarnation', weight: 20 }, // Modified: Remove the last trump card you placed on the table. Draw 1 trump card.
  { id: 'friendship', name: 'Friendship', weight: 30 }, // Modified: You draw 2 trump cards. Your opponent draws 1 trump card.
  { id: 'bless', name: 'Bless', weight: 15 }, // Stays on the table. If you're about to lose the round (the saw would reach you), you survive instead. No effect if you weren't actually about to lose.

  // New Trump Cards
  { id: 'charity', name: 'Charity', weight: 30 }, // New: The person who is the closest to losing the game draws 1 trump card.
  { id: 'even_the_odds', name: 'Even The Odds', weight: 20 }, // New: The person with the lowest total card value draws 1 card.
  { id: 'spotlight', name: 'Spotlight', weight: 30 }, // New: Highlight the opponent's current highest card.
  { id: 'lowlight', name: 'Lowlight', weight: 30 }, // New: Highlight the opponent's current lowest card.
  { id: 'misdeal', name: 'Misdeal', weight: 20 }, // New: If your opponent has a blackjack, all of your opponent's cards are replaced with a new hidden and shown card.
];

function drawTrump() {
  const totalWeight = TRUMP_DEFINITIONS.reduce((sum, t) => sum + t.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const trump of TRUMP_DEFINITIONS) {
    if (roll < trump.weight) return { ...trump };
    roll -= trump.weight;
  }
  return { ...TRUMP_DEFINITIONS[0] }; // Fallback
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
    turnOrder,
    currentPlayerIndex: 0,
    lastRoundWinnerId: null,
    roundNumber: 1,
    consecutiveStands: 0,
    matchConfig,
    killerState: { position: 0 },
    gameOver: false,
    winner: null,
  };
}

function setInitialBet(game, initialBet) {
  game.bet = initialBet;
}

function dealTrumpsToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };
  player.trumps.push(drawTrump());
  player.trumps.push(drawTrump());
  return { success: true };
}

function dealHiddenCardToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };
  const card = getNextCard(game);
  if (card === null) return { success: false, reason: 'no_cards_left' };
  player.hand.push({ value: card.value, hidden: true });
  return { success: true, card };
}

function dealShownCardToPlayer(game, playerId) {
  const player = game.players[playerId];
  if (!player) return { success: false, reason: 'invalid_player' };
  const card = getNextCard(game);
  if (card === null) return { success: false, reason: 'no_cards_left' };
  player.hand.push({ value: card.value, hidden: false });
  return { success: true, card };
}

function startRound(game) {
  game.deck = shuffleDeck(createDeck());
  game.targetNumber = 21;
  game.consecutiveStands = 0;
  for (const playerId of game.turnOrder) {
    const player = game.players[playerId];
    player.hand = [];
    player.tableTrumps = [];
    player.standing = false;
    player.hasLoserCard = false;
  }
}

function getNextCard(game) {
  if (game.deck.length === 0) return null;
  return game.deck.pop();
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

  if (isBusted(player, game.targetNumber)) {
    return { success: false, reason: 'busted' };
  }

  const card = getNextCard(game);
  if (card === null) {
    return { success: false, reason : 'no_cards_left' };
  }

  player.hand.push({ value: card.value, hidden: false });
  game.consecutiveStands = 0;

  let trumpDrawn = null;
  if (Math.random() < 0.25) {
    trumpDrawn = drawTrump();
    player.trumps.push(trumpDrawn);
  }

  nextTurn(game);
  return { success: true, card, trumpDrawn };
}

function stand(game, playerId) {
  const player = game.players[playerId];
  if (game.turnOrder[game.currentPlayerIndex] !== playerId) {
    return { success: false, reason: 'not_your_turn' };
  }

  player.standing = true;
  game.consecutiveStands++;
  const roundOver = game.consecutiveStands >= 2;
  nextTurn(game);
  return { success: true, roundOver };
}

function resolveRound(game) {
  const [p1Id, p2Id] = game.turnOrder;
  const p1 = game.players[p1Id];
  const p2 = game.players[p2Id];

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

  return { loserId, tie: loserId === null };
}

function applyKillerResult(game, loserId) {
  switch (game.matchConfig.killerType) {
    case 'saw':
      return applySawResult(game, loserId);
    default:
      return applySawResult(game, loserId);
  }
}

function applySawResult(game, loserId) {
  if (loserId === null) {
    return { matchOver: false, position: game.killerState.position };
  }

  const direction = loserId === game.turnOrder[0] ? -1: 1;
  game.killerState.position += direction * game.bet;
  game.killerState.position = Math.max(-10, Math.min(10, game.killerState.position));

  let matchOver = false;
  if (game.killerState.position <= -10 || game.killerState.position >= 10) {
    matchOver = true;
    game.gameOver = true;
    game.winner = game.killerState.position <= -10 ? game.turnOrder[1] : game.turnOrder[0];
  }

  return { matchOver, winner: game.winner, position: game.killerState.position };
}

module.exports = {
  createDeck,
  shuffleDeck,
  TRUMP_DEFINITIONS,
  drawTrump,
  createPlayer,
  getHandValue,
  isBusted,
  initializeGameState,
  setInitialBet,
  dealTrumpsToPlayer,
  dealHiddenCardToPlayer,
  dealShownCardToPlayer,
  startRound,
  getNextCard,
  determineStartingPlayer,
  nextTurn,
  hit,
  stand,
  resolveRound,
  applyKillerResult,
  applySawResult,
};