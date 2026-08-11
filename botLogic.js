const { getOpponentId, getHandValue, isBusted, calculateBustProbability, MIN_CARD_VALUE, MAX_CARD_VALUE, valueExistsInEitherHand, playTrump, getDistanceToLoss } = require('./gameLogic');

const AVERAGE_CARD_VALUE = (MIN_CARD_VALUE + MAX_CARD_VALUE) / 2;
const BUST_RISK_THRESHOLD = 0.4;
const MISTAKE_CHANCE = 0.15;
const BLITZ_MISTAKE_BONUS = 0.15;
const THRESHOLD_JITTER = 0.15;
const TRUMP_PLAY_THRESHOLD = 5;
const TRUMP_THRESHOLD_JITTER = 5;
const TRUMP_MISTAKE_CHANCE = 0.1;
const MAX_TRUMPS_PER_TURN = 10;
const BET_CAUTION_CAP = 10;
const BET_CAUTION_PER_POINT = 0.02;
const BET_TRUMP_EAGERNESS_PER_POINT = 1;
const MIN_BUST_RISK_THRESHOLD = 0.15;
const MIN_TRUMP_PLAY_THRESHOLD = -10;

function getBetPoints(game) {
    return Math.min(Math.max(game.bet - 1, 0), BET_CAUTION_CAP);
}

const BOT_NAMES = [
    "LastHandStanding",
    "DeadMansHand",
    "HitOrDie",
    "StayOrDie",
    "BetYourLife",
    "NoFoldNoEscape",
    "TheHouseCollects",
    "FinalWager",
    "BustedAndBuried",
    "WiredToLose",
    "StrappedToTheChair",
    "SawToothStakes",
    "CountdownToBust",
    "FlatlineFold",
    "BleedTheBet",
    "CashOutOrDie",
    "NoMercyDealer",
    "TwentyOneToLive",
    "LethalLimit",
    "WagerYourBreath",
    "ForcedToPlay",
    "ExitIsTheBet",
    "LastCardLastBreath",
    "StackedAgainstYou",
    "ChipsOrChains",
    "OneMoreHandOnly",
    "TrapdoorTrump",
    "MercyIsNotAnOption",
    "TheGameDecides",
    "SurvivalStakes",
    "FacedownFate",
    "GambleForAir",
    "AllInOrNothing",
    "NoSecondDeal",
    "PlayOrPerish",
    "TheBetIsBlood",
];

const BOT_SUFFIXES = [
    '.ai',
    '.bot',
    '.exe',
    '.sys',
    '.net',
    '.cpu',
    '.io',
    '.cyn',
];

function getRandomBotName(usedNames = []) {
    const lowerUsed = usedNames.map(n => n.toLowerCase());
    const available = BOT_NAMES.filter(n =>
        !lowerUsed.includes(n.toLowerCase())
    );
    const pool = available.length > 0 ? available : BOT_NAMES;
    const name = pool[Math.floor(Math.random() * pool.length)];
    const suffix = BOT_SUFFIXES[Math.floor(Math.random() * BOT_SUFFIXES.length)];
    return name + suffix;
}

function getUnseenValues(game, opponentId) {
    const selfId = getOpponentId(game, opponentId);
    const self = game.players[selfId];
    const opponent = game.players[opponentId];
    
    const seen = new Set();
    self.hand.forEach(c => seen.add(c.value));
    opponent.hand.filter(c => !c.hidden).forEach(c => seen.add(c.value));

    const unseen = [];
    for (let v = MIN_CARD_VALUE; v <= MAX_CARD_VALUE; v++) {
        if (!seen.has(v)) unseen.push(v);
    }
    return unseen;
}

function estimateHiddenCardValue(targetNumber, visibleTotalSoFar, unseen) {
    if (unseen.length === 0) return AVERAGE_CARD_VALUE;
    const room = targetNumber - visibleTotalSoFar;
    const safeValues = unseen.filter(v => v <= room);
    const pool = safeValues.length > 0 ? safeValues : unseen;
    return pool.reduce((sum, v) => sum + v, 0) / pool.length;
}

function getEstimatedOpponentTotal(game, opponentId) {
    const opponent = game.players[opponentId];
    const unseen = getUnseenValues(game, opponentId);

    let total = 0;
    let visibleRunningTotal = 0;
    for (const card of opponent.hand) {
        if (card.hidden) {
            total += estimateHiddenCardValue(game.targetNumber, visibleRunningTotal, unseen);
        } else {
            total += card.value;
            visibleRunningTotal += card.value;
        }
    }
    return total;
}

// Returns a double from -1 (losing) to +1 (winning)
function getWinConfidence(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const player = game.players[playerId];
    const opponent = game.players[opponentId];

    const ownBust = calculateBustProbability(game, playerId);
    const oppBust = calculateBustProbability(game, opponentId);

    const ownTotal = getHandValue(player);
    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId);

    const totalDiff = Math.max(-1, Math.min(1, (opponentEstimatedTotal - ownTotal) / game.targetNumber));
    const bustDiff = oppBust - ownBust;

    return Math.max(-1, Math.min(1, totalDiff * 0.5 + bustDiff));
}

function scoreOpponentTableTrumpThreat(game, playerId, tableTrump) {
    if (typeof tableTrump.betDelta === 'number') {
        const confidence = getWinConfidence(game, playerId);
        return -confidence * Math.sign(tableTrump.betDelta) * Math.abs(tableTrump.betDelta) * 10;
    }
    if (typeof tableTrump.targetValue === 'number') {
        return 10;
    }
    return 8;
}

function scoreNumberCardTrump(game, playerId, value) {
    if (valueExistsInEitherHand(game, value)) return -Infinity;
    const player = game.players[playerId];
    const newTotal = getHandValue(player) + value;
    if (newTotal > game.targetNumber) return -50;
    const remaining = game.targetNumber - newTotal;
    return 25 - remaining;
}

function scoreBetChangerTrump(game, playerId, betDelta) {
    const confidence = getWinConfidence(game, playerId);
    return confidence * Math.sign(betDelta) * Math.abs(betDelta) * 10;
}

function scoreBloodshedTrump(game, playerId) {
    return scoreBetChangerTrump(game, playerId, 1) + 8;
}

function scoreGoForTrump(game, playerId, targetValue) {
    const player = game.players[playerId];
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    const ownTotal = getHandValue(player);

    if (ownTotal > targetValue) return -50;

    const opponentVisibleTotal = opponent.hand
        .filter(c => !c.hidden)
        .reduce((sum, c) => sum + c.value, 0);
    
    let score = 0;
    if (opponentVisibleTotal > targetValue) score += 30;
    const room = targetValue - ownTotal;
    score += Math.max(0, 15 - room);
    return score;
}

function scoreReturnTrump(game, playerId) {
    const player = game.players[playerId];
    if (player.hand.length === 0) return -Infinity;
    const total = getHandValue(player);
    if (total > game.targetNumber) return (total - game.targetNumber) + 20;
    const bustChance = calculateBustProbability(game, playerId);
    return bustChance > 0.6 ? 15 : -10;
}

function scoreRemoveTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.hand.length === 0) return -Infinity;
    const room = game.targetNumber - getEstimatedOpponentTotal(game, opponentId);
    if (room < 0) return -5;
    return 20 - room;
}

function scoreExchangeTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const player = game.players[playerId];
    const opponent = game.players[opponentId];
    if (player.hand.length === 0 || opponent.hand.length === 0) return -Infinity;

    const myCard = player.hand[player.hand.length - 1];
    const theirCard = opponent.hand[opponent.hand.length - 1];
    const theirEstimatedValue = theirCard.hidden ? AVERAGE_CARD_VALUE : theirCard.value;

    const newTotal = getHandValue(player) - myCard.value + theirEstimatedValue;
    if (newTotal > game.targetNumber) return -30;

    return (myCard.value - theirEstimatedValue) * 3;
}

function scoreHushTrump(game, playerId) {
    const bustChance = calculateBustProbability(game, playerId);
    if (bustChance > 0.5) return -20;
    const player = game.players[playerId];
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    const ownTotal = getHandValue(player);
    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId);
    return ownTotal < opponentEstimatedTotal ? 12 : -5;
}

function scorePerfectDrawTrump(game, playerId) {
    const player = game.players[playerId];
    const room = game.targetNumber - getHandValue(player);
    if (room < 0) return -Infinity;
    const candidates = game.deck.filter(c => c.value <= room);
    return candidates.length === 0 ? -Infinity : 25;
}

function scoreRefreshTrump(game, playerId) {
    const player = game.players[playerId];
    const total = getHandValue(player);
    if (total > game.targetNumber) return 30;
    const bustChance = calculateBustProbability(game, playerId);
    return bustChance > 0.7 ? 20 : -15;
}

function scoreDisserviceTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const room = game.targetNumber - getEstimatedOpponentTotal(game, opponentId);
    if (room < 0) return -5;
    return 25 - room;
}

function scoreMisdealTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    const hiddenCards = opponent.hand.filter(c => c.hidden);

    if (hiddenCards.length === 0) {
        return getHandValue(opponent) === game.targetNumber ? 40 : -Infinity;
    }
    if (hiddenCards.length > 1) return -Infinity;

    const visibleTotal = opponent.hand
        .filter(c => !c.hidden)
        .reduce((sum, c) => sum + c.value, 0);
    const neededValue = game.targetNumber - visibleTotal;
    const unseen = getUnseenValues(game, opponentId);

    if (!unseen.includes(neededValue)) return -Infinity;
    return (1 / unseen.length) * 60;
}

function scoreMulliganTrump(game, playerId) {
    const player = game.players[playerId];
    if (game.deck.length === 0) return -Infinity;
    let hiddenCard = null;
    for (let i = player.hand.length - 1; i >= 0; i--) {
        if (player.hand[i].hidden) { hiddenCard = player.hand[i]; break; }
    }
    if (!hiddenCard) return -Infinity;
    return (hiddenCard.value - AVERAGE_CARD_VALUE) * 4;
}

function scoreDestroyTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.tableTrumps.length === 0) return -Infinity;
    const target = opponent.tableTrumps[opponent.tableTrumps.length - 1];
    return scoreOpponentTableTrumpThreat(game, playerId, target) + 3;
}

function scoreSnatchTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.tableTrumps.length === 0) return -Infinity;
    const target = opponent.tableTrumps[opponent.tableTrumps.length - 1];
    return scoreOpponentTableTrumpThreat(game, playerId, target) + 10;
}

function scoreReincarnationTrump(game, playerId) {
    const player = game.players[playerId]
    if (player.tableTrumps.length === 0) return -Infinity;
    const own = player.tableTrumps[player.tableTrumps.length - 1];
    if (typeof own.betDelta === 'number') {
        const confidence = getWinConfidence(game, playerId);
        const helpingUs = confidence * Math.sign(own.betDelta);
        return helpingUs > 0.15 ? -10 : 12;
    }
    return 5;
}

function scoreCharityTrump(game, playerId) {
    const opponentId = getOpponentId(game, playerId);
    const playerDistance = getDistanceToLoss(game, playerId);
    const opponentDistance = getDistanceToLoss(game, opponentId);
    if (playerDistance < opponentDistance) return 15;
    if (playerDistance === opponentDistance) return 5;
    return -15;
}

function scoreFriendshipTrump(game, playerId) {
    return 20;
}

function scoreSpotlightTrump(game, playerId) {
    return 2;
}

function scoreLowlightTrump(game, playerId) {
    return 2;
}

function scoreUnderhandTrump(game, playerId) {
    const player = game.players[playerId];
    const opponentId = getOpponentId(game, playerId);
    const ownTotal = getHandValue(player);
    const estimatedOppTotal = getEstimatedOpponentTotal(game, opponentId);
    if (ownTotal < estimatedOppTotal) return 15;
    if (ownTotal === estimatedOppTotal) return 3;
    return -8;
}

function scoreSecondChanceTrump(game, playerId) {
    const bustChance = calculateBustProbability(game, playerId);
    return 10 + bustChance * 15;
}

function scoreBlessTrump(game, playerId) {
    const distance = getDistanceToLoss(game, playerId);
    return 30 - distance;
}

function scoreTrumpPlay(game, playerId, trump) {
    switch (trump.id) {
        case 'two_card': return scoreNumberCardTrump(game, playerId, 2);
        case 'three_card': return scoreNumberCardTrump(game, playerId, 3);
        case 'four_card': return scoreNumberCardTrump(game, playerId, 4);
        case 'five_card': return scoreNumberCardTrump(game, playerId, 5);
        case 'six_card': return scoreNumberCardTrump(game, playerId, 6);
        case 'seven_card': return scoreNumberCardTrump(game, playerId, 7);
        case 'one_up': return scoreBetChangerTrump(game, playerId, 1);
        case 'two_up': return scoreBetChangerTrump(game, playerId, 2);
        case 'shield': return scoreBetChangerTrump(game, playerId, -1);
        case 'shield_plus': return scoreBetChangerTrump(game, playerId, -2);
        case 'bloodshed': return scoreBloodshedTrump(game, playerId);
        case 'go_for_seventeen': return scoreGoForTrump(game, playerId, 17);
        case 'go_for_twenty_four': return scoreGoForTrump(game, playerId, 24);
        case 'go_for_twenty_seven': return scoreGoForTrump(game, playerId, 27);
        case 'return': return scoreReturnTrump(game, playerId);
        case 'remove': return scoreRemoveTrump(game, playerId);
        case 'exchange': return scoreExchangeTrump(game, playerId);
        case 'hush': return scoreHushTrump(game, playerId);
        case 'perfect_draw': return scorePerfectDrawTrump(game, playerId);
        case 'refresh': return scoreRefreshTrump(game, playerId);
        case 'disservice': return scoreDisserviceTrump(game, playerId);
        case 'misdeal': return scoreMisdealTrump(game, playerId);
        case 'mulligan': return scoreMulliganTrump(game, playerId);
        case 'destroy': return scoreDestroyTrump(game, playerId);
        case 'snatch': return scoreSnatchTrump(game, playerId);
        case 'reincarnation': return scoreReincarnationTrump(game, playerId);
        case 'charity': return scoreCharityTrump(game, playerId);
        case 'friendship': return scoreFriendshipTrump(game, playerId);
        case 'spotlight': return scoreSpotlightTrump(game, playerId);
        case 'lowlight': return scoreLowlightTrump(game, playerId);
        case 'underhand': return scoreUnderhandTrump(game, playerId);
        case 'second_chance': return scoreSecondChanceTrump(game, playerId);
        case 'bless': return scoreBlessTrump(game, playerId);
        default: return -Infinity;
    }
}

function chooseBestTrumpIndex(game, playerId, threshold) {
    const player = game.players[playerId];
    let bestIndex = -1;
    let bestScore = threshold;
    player.trumps.forEach((trump, index) => {
        const score = scoreTrumpPlay(game, playerId, trump);
        if (score > bestScore) {
            bestScore = score;
            bestIndex = index;
        }
    });
    return bestIndex;
}

function playBotTrumps(game, playerId, threshold) {
    const played = [];
    let guard = 0;
    while (guard < MAX_TRUMPS_PER_TURN) {
        guard++;
        const player = game.players[playerId];
        if (!player || player.trumps.length === 0) break;
        const index = chooseBestTrumpIndex(game, playerId, threshold);
        if (index === -1) break;
        const result = playTrump(game, playerId, index);
        played.push(result);
        if (!result.success) break;
    }
    return played;
}

function calculateBestTrumpPlays(game, playerId) {
    return playBotTrumps(game, playerId, 0);
}

function getBotTrumpPlays(game, playerId) {
    const jitter = (Math.random() * 2 - 1) * TRUMP_THRESHOLD_JITTER;
    const threshold = TRUMP_PLAY_THRESHOLD + jitter;

    const isBlitz = game.matchConfig.gameModes.includes('blitz');
    const mistakeChance = isBlitz ? TRUMP_MISTAKE_CHANCE + BLITZ_MISTAKE_BONUS : TRUMP_MISTAKE_CHANCE;

    if (Math.random() < mistakeChance) {
        if (Math.random() < 0.5) return [];
        return playBotTrumps(game, playerId, threshold - 15);
    }

    return playBotTrumps(game, playerId, threshold);
}

function getBotTrumpThreshold(game, playerId) {
    const isBlitz = game.matchConfig.gameModes.includes('blitz');
    const mistakeChance = isBlitz ? TRUMP_MISTAKE_CHANCE + BLITZ_MISTAKE_BONUS : TRUMP_MISTAKE_CHANCE;
    const betPoints = getBetPoints(game);
    const eagerThreshold = Math.max(MIN_TRUMP_PLAY_THRESHOLD, TRUMP_PLAY_THRESHOLD - betPoints * BET_TRUMP_EAGERNESS_PER_POINT);

    if (Math.random() < mistakeChance) {
        if (Math.random() < 0.5) return null;
        const jitter = (Math.random() * 2 - 1) * TRUMP_THRESHOLD_JITTER;
        return (eagerThreshold + jitter) - 15;
    }

    const jitter = (Math.random() * 2 - 1) * TRUMP_THRESHOLD_JITTER;
    return eagerThreshold + jitter;
}

function calculateBestMove(game, playerId, thresholdOverride) {
    const player = game.players[playerId];
    if (isBusted(player, game.targetNumber)) return { action: 'stand' };

    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];

    const ownTotal = getHandValue(player);
    const bustChance = calculateBustProbability(game, playerId);
    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId);

    const threshold = thresholdOverride ?? BUST_RISK_THRESHOLD;
    const shouldHit = bustChance <= threshold || ownTotal < opponentEstimatedTotal;

    return { action: shouldHit ? 'hit' : 'stand' };
}

function getBotPlay(game, playerId) {
    const jitter = (Math.random() * 2 - 1) * THRESHOLD_JITTER;
    const betPoints = getBetPoints(game);
    const cautiousThreshold = Math.max(MIN_BUST_RISK_THRESHOLD, BUST_RISK_THRESHOLD - betPoints * BET_CAUTION_PER_POINT);
    const move = calculateBestMove(game, playerId, cautiousThreshold + jitter);

    const isBlitz = game.matchConfig.gameModes.includes('blitz');
    const mistakeChance = isBlitz ? MISTAKE_CHANCE + BLITZ_MISTAKE_BONUS : MISTAKE_CHANCE

    if (Math.random() < mistakeChance) {
        return { action: move.action === 'hit' ? 'stand' : 'hit' };
    }
    return move;
}

module.exports = { calculateBestMove, getBotPlay, calculateBestTrumpPlays, getBotTrumpPlays, getRandomBotName, chooseBestTrumpIndex, getBotTrumpThreshold, MAX_TRUMPS_PER_TURN };