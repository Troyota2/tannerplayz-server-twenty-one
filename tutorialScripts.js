const BASICS_STEPS = [
  {
    id: 'orientation',
    instruction: "Welcome to Twenty One! You and your opponent each get a hand of cards. Your goal each round is to get as close to the Target Number as you can — without going over — beating whatever your opponent lands on. Take a look at your hand, then hit Next.",
    rig: {
      reset: true,
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 6, hidden: false }, { value: 5, hidden: false }],
      opponentHand: [{ value: 4, hidden: true }, { value: 7, hidden: false }],
      startingPlayerId: 'player',
    },
    allowedActions: [],
    requiresAction: null,
    successMessage: null,
    highlightElements: ['target-number', 'my-hand-value'],
    highlightButton: null,
  },
  {
    id: 'hit',
    instruction: "Your hand totals 11 — plenty of room before busting past 21. Tap Hit to draw another card and watch your total update.",
    rig: {
      forcedNextDraw: 3,
    },
    allowedActions: ['hit'],
    requiresAction: 'hit',
    successMessage: "Nice hit! Watch your total update below.",
    highlightElements: ['my-hand-value'],
    highlightButton: 'hit',
  },
  {
    id: 'stand',
    instruction: "Let's try a different hand. You're at 19 — right under the Target. Hitting again risks busting, and 19 is already a strong total. Tap Stand to lock it in.",
    rig: {
      reset: true,
      targetNumber: 21,
      bet: 1,
      playerHand: [{ value: 10, hidden: false }, { value: 9, hidden: false }],
      opponentHand: [{ value: 2, hidden: true }, { value: 6, hidden: false }],
      startingPlayerId: 'player',
    },
    allowedActions: ['stand'],
    requiresAction: 'stand',
    successMessage: "Smart stand — that's a strong total to lock in.",
    highlightElements: ['my-hand-value', 'target-number'],
    highlightButton: 'stand',
  },
  {
    id: 'busting',
    instruction: "This time, hitting will push you past 21 — that's a bust. Tap Hit to see what it looks like.",
    rig: {
      clearStanding: true,
      forcedNextDraw: 5,
    },
    allowedActions: ['hit'],
    requiresAction: 'hit',
    successMessage: "That's a bust! Now you've seen what happens when you go over.",
    highlightElements: ['my-hand-value', 'target-number'],
    highlightButton: 'hit',
  },
];

const TUTORIAL_SCRIPTS = {
  basics: BASICS_STEPS,
};

module.exports = {
    TUTORIAL_SCRIPTS
};