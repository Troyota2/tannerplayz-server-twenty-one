const {
    getOpponentId,
    getHandValue,
    isBusted,
    calculateBustProbability,
    MIN_CARD_VALUE,
    MAX_CARD_VALUE,
    valueExistsInEitherHand,
    playTrump,
    getDistanceToLoss,
} = require('./gameLogic');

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
const DEATH_CAUTION_DISTANCE = 4;
const DEATH_CAUTION_PER_POINT = 0.03;


function getBetPoints(game) {
    return Math.min(Math.max(game.bet - 1, 0), BET_CAUTION_CAP);
}

// --- STANDARD BOT NAMES ---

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

// --- REALISTIC BOT NAMES ---

const RN_FIRST_NAMES = [
    'jordan','alex','sam','riley','casey','morgan','taylor','jamie','avery','drew',
    'blake','cameron','dakota','elliot','finley','harper','hayden','jesse','kai','logan',
    'parker','quinn','reese','rowan','sage','skyler','peyton','emerson','marley','shawn',
    'tyler','austin','brandon','justin','kevin','ryan','derek','nathan','cody','trevor',
    'megan','ashley','brittany','jessica','amanda','lauren','kayla','hannah','chloe','olivia',
];

const RN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

const RN_ADJECTIVES = [
    'shadow','silent','crimson','frozen','lucky','swift','lazy','sneaky','rusty','golden',
    'midnight','electric','feral','stormy','quiet','wild','iron','dizzy','salty','mellow',
    'grumpy','sly','rogue','solar','arctic','crazy','chill','toxic','vivid','lone',
];

const RN_NOUNS = [
    'falcon','wolf','otter','panther','viper','raven','tiger','fox','hawk','bear',
    'dragon','phoenix','koala','penguin','badger','lynx','cobra','shark','moose','yeti',
    'goblin','wizard','ranger','pirate','ninja','knight','samurai','pilot','rider','nomad',
];

const RN_HOBBY_WORDS = [
    'coder','gamer','bookworm','runner','baker','biker','hiker','skater','painter','chef',
    'gardener','angler','climber',
];

const RN_LEET_MAP = { a: '4', e: '3', i: '1', o: '0', s: '5' };

function rnPick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function rnCap(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function rnLeetify(str, intensity = 0.4) {
    return str.split('').map(ch => {
        const lower = ch.toLowerCase();
        if (RN_LEET_MAP[lower] && Math.random() < intensity) return RN_LEET_MAP[lower];
        return ch;
    }).join('');
}

function rnNumberSuffix() {
    const roll = Math.random();
    if (roll < 0.35) return '';                                         // no number at all
    if (roll < 0.55) return String(Math.floor(Math.random() * 10));     // single digit
    if (roll < 0.8) return String(Math.floor(Math.random() * 89) + 10); // 2-digit
    const years = ['97','98','99','00','01','02','03','04','05','06','07','08','09','10','11','12','13','14','15'];
    return rnPick(years);                                               // birth-year-style
}

const RN_STRATEGIES = [
    () => rnCap(rnPick(RN_FIRST_NAMES)) + rnNumberSuffix(),                                                                     // Jordan92
    () => `${rnPick(RN_FIRST_NAMES)}_${rnPick(RN_LETTERS)}${rnNumberSuffix()}`,                                                 // sam_r14
    () => rnCap(rnPick(RN_ADJECTIVES)) + rnCap(rnPick(RN_NOUNS)) + rnNumberSuffix(),                                            // ShadowFalcon22
    () => `The${rnCap(rnPick(RN_NOUNS))}${rnNumberSuffix()}`,                                                                   // TheOtter
    () => `${rnPick(RN_HOBBY_WORDS)}_${rnPick(RN_FIRST_NAMES)}`,                                                                // coder_riley
    () => rnLeetify(rnCap(rnPick(RN_NOUNS))) + rnNumberSuffix(),                                                                // V1p3r07
    () => `${rnPick(RN_FIRST_NAMES)}${rnPick(RN_LETTERS)}`,                                                                     // megank
    () => `${rnPick(RN_LETTERS)}${rnPick(RN_LETTERS)}${rnPick(['money','dawg','fam','vibes','ttv',''])}${rnNumberSuffix()}`,    // tmoney23
    () => `${rnPick(RN_ADJECTIVES)}_${rnPick(RN_NOUNS)}`,                                                                       // lazy_koala
];

function sanitizeUsername(raw) {
    let clean = raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean.length > 16) clean = clean.slice(0, 16);
    if (clean.length < 2) clean = clean + 'x' + Math.floor(Math.random() * 9);
    return clean;
}

function generateRealisticUsername(usedNames = []) {
    const lowerUsed = usedNames.map(n => n.toLowerCase());
    let attempt;
    let tries = 0;
    do {
        attempt = sanitizeUsername(rnPick(RN_STRATEGIES)());
        tries++;
    } while (lowerUsed.includes(attempt.toLowerCase()) && tries < 10);
    return attempt;
}

// --- BOT THINKING TIME ---

const THINK_BASE_MIN_MS = 1600;
const THINK_BASE_MAX_MS = 3400;
const THINK_PER_TRUMP_MS = 850;         // extra deliberation per trump card in hand
const THINK_TRUMP_CAP_MS = 7000;        // cap how much trump-count alone can add
const THINK_CLOSE_CALL_BONUS_MS = 2200; // extra hesitation on a coin-flip hit/stand call
const THINK_TRUMP_STEP_MIN_MS = 2200;   // pacing between individual trump plays — long
const THINK_TRUMP_STEP_MAX_MS = 3600;   // enough to register the trump toast (~2.5s on screen)

const THINK_TRUMP_FLASH_MS = 1550;              // client's "new trump" flash-reveal, per card
const THINK_ROUND_TRANSITION_BUFFER_MS = 3000;  // covers killer-intro (round 1) or the round-end
                                                // killer-bar transition wait (round 2+)
const THINK_DEAL_STEP_MS = 350;                 // must match DEAL_STEP_DELAY_MS on the client

function computeSecretBotRoundStartDelay(game) {
    const isFirstRound = game.roundNumber === 1;
    const stepCount = isFirstRound ? 4 : 6; // hidden + shown x2 players, + trump step x2 after round 1
    const dealStepsMs = stepCount * THINK_DEAL_STEP_MS;

    let trumpFlashMs = 0;
    if (!isFirstRound) {
        const drawCount = game.matchConfig.gameModes.includes('quickdraw') ? 1 : 2;
        trumpFlashMs = drawCount * THINK_TRUMP_FLASH_MS;
    }

    return THINK_ROUND_TRANSITION_BUFFER_MS + dealStepsMs + trumpFlashMs;
}

function computeSecretBotThinkDelay(game, playerId) {
    const player = game.players[playerId];
    const trumpBonus = Math.min(player.trumps.length * THINK_PER_TRUMP_MS, THINK_TRUMP_CAP_MS);

    const bustChance = calculateBustProbability(game, playerId);
    const closeCallFactor = 1 - Math.abs(bustChance - 0.5) * 2; // 0 = obvious call, 1 = coin flip
    const closeCallBonus = closeCallFactor * THINK_CLOSE_CALL_BONUS_MS;

    const min = THINK_BASE_MIN_MS + trumpBonus * 0.5 + closeCallBonus * 0.5;
    const max = THINK_BASE_MAX_MS + trumpBonus + closeCallBonus;
    return Math.round(min + Math.random() * (max - min));
}

function computeSecretBotTrumpStepDelay(trumpsPlayedSoFar = 0) {
    // Each additional trump this turn paces a little faster than the last — but even at
    // its fastest it never drops below ~1.6s, since the trump toast is on screen for
    // roughly 2.5s and a bot that outruns its own toast is the fastest possible tell.
    const decay = Math.min(trumpsPlayedSoFar, 3);
    const min = Math.max(1600, THINK_TRUMP_STEP_MIN_MS - decay * 350);
    const max = Math.max(min + 600, THINK_TRUMP_STEP_MAX_MS - decay * 600);
    return Math.round(min + Math.random() * (max - min));
}

const THINK_FOLLOWTHROUGH_MIN_MS = 400;
const THINK_FOLLOWTHROUGH_MAX_MS = 1200;

function computeSecretBotFollowThroughDelay() {
    // Short pause after the bot's LAST trump play this turn, before it hits/stands.
    // Not a full re-think — the decision was already made, this is just the "wrapping up" beat.
    return Math.round(THINK_FOLLOWTHROUGH_MIN_MS + Math.random() * (THINK_FOLLOWTHROUGH_MAX_MS - THINK_FOLLOWTHROUGH_MIN_MS));
}

function getDeathCautionFactor(game, playerId) {
    const distance = getDistanceToLoss(game, playerId);
    if (distance >= DEATH_CAUTION_DISTANCE) return 0;
    return (DEATH_CAUTION_DISTANCE - distance) * DEATH_CAUTION_PER_POINT;
}

const NUMBER_TRUMP_VALUES = {
    two_card: 2,
    three_card: 3,
    four_card: 4,
    five_card: 5,
    six_card: 6,
    seven_card: 7,
};

function valueKnownInPlay(game, playerId, value, memory) {
    const player = game.players[playerId];
    if (player.hand.some(c => c.value === value)) return true;

    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.hand.some(c => !c.hidden && c.value === value)) return true;

    if (memory?.knownOpponentHiddenValues?.has(value)) return true;

    return false;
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

function getHighlightConstrainedPool(card, unseen) {
    if (card.highlightMode == null || card.highlightBound == null) return unseen;
    const constrained = card.highlightMode === 'highest'
        ? unseen.filter(v => v >= card.highlightBound)
        : unseen.filter(v => v <= card.highlightBound);
    return constrained.length > 0 ? constrained : unseen;
}

function getNextCardHighlight(game) {
    if (game.deck.length === 0) return null;
    const topCard = game.deck[game.deck.length - 1];
    if (topCard.highlightMode == null || topCard.highlightBound == null) return null;
    return { mode: topCard.highlightMode, bound: topCard.highlightBound };
}

function getImmediateBustRisk(game, playerId) {
    const baseBustChance = calculateBustProbability(game, playerId);
    const nextCardInfo = getNextCardHighlight(game);
    if (!nextCardInfo) return baseBustChance;

    const player = game.players[playerId];
    const room = game.targetNumber - getHandValue(player);
    if (room < 0) return 1;

    if (nextCardInfo.mode === 'highest' && nextCardInfo.bound > room) return 1;
    if (nextCardInfo.mode === 'lowest' && nextCardInfo.bound <= room) return 0;
    return baseBustChance;
}

function estimateHiddenCardValue(targetNumber, visibleTotalSoFar, unseen) {
    if (unseen.length === 0) return AVERAGE_CARD_VALUE;
    const room = targetNumber - visibleTotalSoFar;
    const safeValues = unseen.filter(v => v <= room);
    const pool = safeValues.length > 0 ? safeValues : unseen;
    return pool.reduce((sum, v) => sum + v, 0) / pool.length;
}

function getEstimatedOpponentTotal(game, opponentId, memory) {
    const opponent = game.players[opponentId];
    const baseUnseen = getUnseenValues(game, opponentId);
    const hiddenCards = opponent.hand.filter(c => c.hidden);
    const knownValues = memory?.knownOpponentHiddenValues;
    const pinpointedValue = (knownValues && knownValues.size === 1 && hiddenCards.length === 1)
        ? [...knownValues][0]
        : null;

    let total = 0;
    let visibleRunningTotal = 0;
    for (const card of opponent.hand) {
        if (card.hidden) {
            if (pinpointedValue !== null) {
                total += pinpointedValue;
            } else {
                const pool = getHighlightConstrainedPool(card, baseUnseen);
                total += estimateHiddenCardValue(game.targetNumber, visibleRunningTotal, pool);
            }
        } else {
            total += card.value;
            visibleRunningTotal += card.value;
        }
    }
    return total;
}

// Returns a double from -1 (losing) to +1 (winning)
function getWinConfidence(game, playerId, memory) {
    const opponentId = getOpponentId(game, playerId);
    const player = game.players[playerId];

    const ownBust = calculateBustProbability(game, playerId);
    const oppBust = calculateBustProbability(game, opponentId);

    let ownTotal = getHandValue(player);
    if (memory?.turnIntent === 'hit' && game.deck.length > 0) {
        const avgDrawValue = game.deck.reduce((sum, c) => sum + c.value, 0) / game.deck.length;
        ownTotal += avgDrawValue;
    }

    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId, memory);

    const totalDiff = Math.max(-1, Math.min(1, (opponentEstimatedTotal - ownTotal) / game.targetNumber));
    const bustDiff = oppBust - ownBust;

    return Math.max(-1, Math.min(1, totalDiff * 0.5 + bustDiff));
}

function scoreOpponentTableTrumpThreat(game, playerId, tableTrump, memory) {
    if (typeof tableTrump.betDelta === 'number') {
        const confidence = getWinConfidence(game, playerId, memory);
        return -confidence * Math.sign(tableTrump.betDelta) * Math.abs(tableTrump.betDelta) * 10;
    }
    if (typeof tableTrump.targetValue === 'number') return 10;
    return 8;
}

function scoreNumberCardTrump(game, playerId, value, memory) {
    if (valueKnownInPlay(game, playerId, value, memory)) return -Infinity;
    const player = game.players[playerId];
    const newTotal = getHandValue(player) + value;
    if (newTotal > game.targetNumber) return -50;
    const remaining = game.targetNumber - newTotal;
    return 25 - remaining;
}

function scoreBetChangerTrump(game, playerId, betDelta, memory) {
    const confidence = getWinConfidence(game, playerId, memory);
    return confidence * Math.sign(betDelta) * Math.abs(betDelta) * 10;
}

function scoreBloodshedTrump(game, playerId, memory) {
    return scoreBetChangerTrump(game, playerId, 1, memory) + 8;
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

function scoreExchangeTrump(game, playerId, memory) {
    const opponentId = getOpponentId(game, playerId);
    const player = game.players[playerId];
    const opponent = game.players[opponentId];
    if (player.hand.length === 0 || opponent.hand.length === 0) return -Infinity;

    const myCard = player.hand[player.hand.length - 1];
    const theirCard = opponent.hand[opponent.hand.length - 1];
    let theirEstimatedValue = theirCard.value;
    if (theirCard.hidden) {
        const knownValues = memory?.knownOpponentHiddenValues;
        if (knownValues && knownValues.size === 1) {
            theirEstimatedValue = [...knownValues][0];
        } else {
            const pool = getHighlightConstrainedPool(theirCard, getUnseenValues(game, opponentId));
            theirEstimatedValue = pool.reduce((sum, v) => sum + v, 0) / pool.length;
        }
    }

    const newTotal = getHandValue(player) - myCard.value + theirEstimatedValue;
    if (newTotal > game.targetNumber) return -30;
    return (myCard.value - theirEstimatedValue) * 3;
}

const HUSH_FOLLOWUP_IDS = new Set(['spotlight', 'lowlight', 'perfect_draw', 'two_card', 'three_card', 'four_card', 'five_card', 'six_card', 'seven_card']);
const HUSH_FOLLOWUP_BONUS = 10;

function scoreHushTrump(game, playerId, memory) {
    const bustChance = calculateBustProbability(game, playerId);
    if (bustChance > 0.5) return -20;
    const player = game.players[playerId];
    const opponentId = getOpponentId(game, playerId);
    const ownTotal = getHandValue(player);
    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId, memory);

    let score = ownTotal < opponentEstimatedTotal ? 12 : -5;

    const playedThisTurn = memory?.trumpsPlayedThisTurn ?? [];
    if (playedThisTurn.some(id => HUSH_FOLLOWUP_IDS.has(id))) {
        score += HUSH_FOLLOWUP_BONUS;
    }
    return score;
}

function scorePerfectDrawTrump(game, playerId) {
    const player = game.players[playerId];
    const room = game.targetNumber - getHandValue(player);
    if (room < MAX_CARD_VALUE) return -Infinity;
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

function scoreDestroyTrump(game, playerId, memory) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.tableTrumps.length === 0) return -Infinity;
    const target = opponent.tableTrumps[opponent.tableTrumps.length - 1];
    return scoreOpponentTableTrumpThreat(game, playerId, target, memory) + 3;
}

function scoreSnatchTrump(game, playerId, memory) {
    const opponentId = getOpponentId(game, playerId);
    const opponent = game.players[opponentId];
    if (opponent.tableTrumps.length === 0) return -Infinity;
    const target = opponent.tableTrumps[opponent.tableTrumps.length - 1];
    return scoreOpponentTableTrumpThreat(game, playerId, target, memory) + 10;
}

function scoreReincarnationTrump(game, playerId, memory) {
    const player = game.players[playerId];
    if (player.tableTrumps.length === 0) return -Infinity;
    const own = player.tableTrumps[player.tableTrumps.length - 1];
    if (typeof own.betDelta === 'number') {
        const confidence = getWinConfidence(game, playerId, memory);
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
    const distance = getDistanceToLoss(game, playerId);
    const deathUrgency = Math.max(0, DEATH_CAUTION_DISTANCE - distance) * 3;
    return 10 + bustChance * 15 + deathUrgency;
}

function scoreBlessTrump(game, playerId) {
    const distance = getDistanceToLoss(game, playerId);
    return 30 - distance;
}

function scoreTrumpPlay(game, playerId, trump, memory) {
    switch (trump.id) {
        case 'two_card': return scoreNumberCardTrump(game, playerId, 2, memory);
        case 'three_card': return scoreNumberCardTrump(game, playerId, 3, memory);
        case 'four_card': return scoreNumberCardTrump(game, playerId, 4, memory);
        case 'five_card': return scoreNumberCardTrump(game, playerId, 5, memory);
        case 'six_card': return scoreNumberCardTrump(game, playerId, 6, memory);
        case 'seven_card': return scoreNumberCardTrump(game, playerId, 7, memory);
        case 'one_up': return scoreBetChangerTrump(game, playerId, 1, memory);
        case 'two_up': return scoreBetChangerTrump(game, playerId, 2, memory);
        case 'shield': return scoreBetChangerTrump(game, playerId, -1, memory);
        case 'shield_plus': return scoreBetChangerTrump(game, playerId, -2, memory);
        case 'bloodshed': return scoreBloodshedTrump(game, playerId, memory);
        case 'go_for_seventeen': return scoreGoForTrump(game, playerId, 17);
        case 'go_for_twenty_four': return scoreGoForTrump(game, playerId, 24);
        case 'go_for_twenty_seven': return scoreGoForTrump(game, playerId, 27);
        case 'return': return scoreReturnTrump(game, playerId);
        case 'remove': return scoreRemoveTrump(game, playerId);
        case 'exchange': return scoreExchangeTrump(game, playerId, memory);
        case 'hush': return scoreHushTrump(game, playerId, memory);
        case 'perfect_draw': return scorePerfectDrawTrump(game, playerId);
        case 'refresh': return scoreRefreshTrump(game, playerId);
        case 'disservice': return scoreDisserviceTrump(game, playerId);
        case 'misdeal': return scoreMisdealTrump(game, playerId);
        case 'mulligan': return scoreMulliganTrump(game, playerId);
        case 'destroy': return scoreDestroyTrump(game, playerId, memory);
        case 'snatch': return scoreSnatchTrump(game, playerId, memory);
        case 'reincarnation': return scoreReincarnationTrump(game, playerId, memory);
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

function chooseBestTrumpIndex(game, playerId, threshold, memory) {
    const player = game.players[playerId];
    let bestIndex = -1;
    let bestScore = threshold;
    player.trumps.forEach((trump, index) => {
        const score = scoreTrumpPlay(game, playerId, trump, memory);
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

function getBotTrumpThreshold(game, playerId, memory) {
    const isBlitz = game.matchConfig.gameModes.includes('blitz');
    const baseMistakeChance = isBlitz ? TRUMP_MISTAKE_CHANCE + BLITZ_MISTAKE_BONUS : TRUMP_MISTAKE_CHANCE;
    const betPoints = getBetPoints(game);
    const eagerThreshold = Math.max(MIN_TRUMP_PLAY_THRESHOLD, TRUMP_PLAY_THRESHOLD - betPoints * BET_TRUMP_EAGERNESS_PER_POINT);

    const confidenceMargin = Math.abs(getWinConfidence(game, playerId, memory));
    const mistakeChance = getMistakeChance(baseMistakeChance, confidenceMargin);

    if (Math.random() < mistakeChance) {
        if (Math.random() < 0.5) return null;
        const jitter = (Math.random() * 2 - 1) * TRUMP_THRESHOLD_JITTER;
        return (eagerThreshold + jitter) - 15;
    }

    const jitter = (Math.random() * 2 - 1) * TRUMP_THRESHOLD_JITTER;
    return eagerThreshold + jitter;
}

function calculateBestMove(game, playerId, thresholdOverride, memory) {
    const player = game.players[playerId];
    if (isBusted(player, game.targetNumber)) return { action: 'stand', margin: 1 };

    const opponentId = getOpponentId(game, playerId);
    const ownTotal = getHandValue(player);
    const bustChance = getImmediateBustRisk(game, playerId);
    const opponentEstimatedTotal = getEstimatedOpponentTotal(game, opponentId, memory);

    const threshold = thresholdOverride ?? BUST_RISK_THRESHOLD;
    const shouldHit = bustChance <= threshold || ownTotal < opponentEstimatedTotal;

    const bustMargin = Math.abs(bustChance - threshold);
    const totalMargin = Math.abs(ownTotal - opponentEstimatedTotal) / game.targetNumber;
    const margin = Math.min(1, bustMargin + totalMargin);

    return { action: shouldHit ? 'hit' : 'stand', margin };
}

function getMistakeChance(baseChance, margin) {
    const factor = Math.max(0, 1 - margin * 2);
    return baseChance * factor;
}

function getBotIntent(game, playerId, memory) {
    const jitter = (Math.random() * 2 - 1) * THRESHOLD_JITTER;
    const betPoints = getBetPoints(game);
    const deathCaution = getDeathCautionFactor(game, playerId);
    const cautiousThreshold = Math.max(MIN_BUST_RISK_THRESHOLD, BUST_RISK_THRESHOLD - betPoints * BET_CAUTION_PER_POINT - deathCaution);
    return calculateBestMove(game, playerId, cautiousThreshold + jitter, memory);
}

function getBotPlay(game, playerId, memory) {
    const move = getBotIntent(game, playerId, memory);
    const player = game.players[playerId];
    if (isBusted(player, game.targetNumber)) {
        return move;
    }

    const isBlitz = game.matchConfig.gameModes.includes('blitz');
    const baseMistakeChance = isBlitz ? MISTAKE_CHANCE + BLITZ_MISTAKE_BONUS : MISTAKE_CHANCE;
    const mistakeChance = getMistakeChance(baseMistakeChance, move.margin);

    if (Math.random() < mistakeChance) {
        return { action: move.action === 'hit' ? 'stand' : 'hit' };
    }
    return move;
}

module.exports = {
    calculateBestMove,
    getBotPlay,
    getBotIntent,
    calculateBestTrumpPlays,
    getBotTrumpPlays,
    getRandomBotName,
    chooseBestTrumpIndex,
    getBotTrumpThreshold,
    MAX_TRUMPS_PER_TURN,
    NUMBER_TRUMP_VALUES,
    generateRealisticUsername,
    computeSecretBotThinkDelay,
    computeSecretBotTrumpStepDelay,
    computeSecretBotFollowThroughDelay,
    computeSecretBotRoundStartDelay,
};