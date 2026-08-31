// Scripted state for each tutorial. Every step "rigs" a fresh round instead of dealing
// randomly, so the player always sees exactly what the lesson needs them to see.

const BASICS_STEPS = [
  {
    id: 'orientation',
    instruction: "Welcome to Twenty One! You and your opponent each get a hand of cards. Your goal each round is to get as close to the Target Number as you can — without going over — beating whatever your opponent lands on. Take a look at your hand, then hit Next.",
    rig: {
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 6, hidden: false }, { value: 5, hidden: false }],
      opponentHand: [{ value: 4, hidden: true }, { value: 7, hidden: false }],
      startingPlayerId: 'player',
    },
    allowedActions: [],
    requiresAction: null,
  },
  {
    id: 'hit',
    instruction: "Your hand totals 11 — plenty of room before busting past 21. Tap Hit to draw another card and watch your total update.",
    rig: {
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 6, hidden: false }, { value: 5, hidden: false }],
      opponentHand: [{ value: 4, hidden: true }, { value: 7, hidden: false }],
      startingPlayerId: 'player',
      forcedNextDraw: 3,
    },
    allowedActions: ['hit'],
    requiresAction: 'hit',
  },
  {
    id: 'stand',
    instruction: "You're at 19 — right under the Target. Hitting again risks busting, and 19 is already a strong total. Tap Stand to lock it in.",
    rig: {
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 10, hidden: false }, { value: 9, hidden: false }],
      opponentHand: [{ value: 2, hidden: true }, { value: 6, hidden: false }],
      startingPlayerId: 'player',
    },
    allowedActions: ['stand'],
    requiresAction: 'stand',
  },
  {
    id: 'busting',
    instruction: "Here's a riskier hand — you're at 16. We've stacked the deck so your next card pushes you over 21. Tap Hit to see what busting looks like.",
    rig: {
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 9, hidden: false }, { value: 7, hidden: false }],
      opponentHand: [{ value: 3, hidden: true }, { value: 5, hidden: false }],
      startingPlayerId: 'player',
      forcedNextDraw: 8,
    },
    allowedActions: ['hit'],
    requiresAction: 'hit',
  },
];

const TUTORIAL_SCRIPTS = {
  basics: BASICS_STEPS,
};

module.exports = { TUTORIAL_SCRIPTS };