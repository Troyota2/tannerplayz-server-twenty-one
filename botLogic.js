const { getHandValue, isBusted, calculateBustProbability, MIN_CARD_VALUE, MAX_CARD_VALUE } = require('./gameLogic');

const AVERAGE_CARD_VALUE = (MIN_CARD_VALUE + MAX_CARD_VALUE) / 2;
const BUST_RISK_THRESHOLD = 0.4;
const MISTAKE_CHANCE = 0.15;
const THRESHOLD_JITTER = 0.15;

function calculateBestMove(game, playerId, thresholdOverride) {
    const player = game.players[playerId];
    if (isBusted(player, game.targetNumber)) return { action: 'stand' };

    const opponentId = game.turnOrder.find(id => id !== playerId);
    const opponent = game.players[opponentId];

    const ownTotal = getHandValue(player);
    const bustChance = calculateBustProbability(game, playerId);
    const opponentVisibleTotal = opponent.hand
        .filter(c => !c.hidden)
        .reduce((sum, c) => sum + c.value, 0);
    const opponentEstimatedTotal = opponentVisibleTotal + AVERAGE_CARD_VALUE;

    const threshold = thresholdOverride ?? BUST_RISK_THRESHOLD;
    const shouldHit = bustChance <= threshold || ownTotal < opponentEstimatedTotal;

    return { action: shouldHit ? 'hit' : 'stand' };
}

function getBotPlay(game, playerId) {
    const jitter = (Math.random() * 2 - 1) * THRESHOLD_JITTER;
    const move = calculateBestMove(game, playerId, BUST_RISK_THRESHOLD + jitter);

    if (Math.random() < MISTAKE_CHANCE) {
        return { action: move.action === 'hit' ? 'stand' : 'hit' };
    }
    return move;
}

module.exports = { calculateBestMove, getBotPlay };