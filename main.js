/* Family Quiz — rebuilt engine with host controls, reusable-safe question selection,
   Jeopardy hints, gameplay curses, curse wheel, dynamic teams, timers, and detailed stats. */
(() => {
  "use strict";

  const NORMAL_VALUES = [250, 500, 750, 1000, 1250, 1500];
  const DEFAULT_VALUE_RANGES = {
    250: [5, 6], 500: [4, 5], 750: [3, 4], 1000: [2, 3], 1250: [2, 2], 1500: [2, 2]
  };
  const HIGH_VALUE_MIN = 1000;
  const HINT_BASE_PENALTY_CHANCE = 0.10;
  const HINT_PENALTY_CAP = 0.95;
  const BASE_EVENT_CHANCE = 0.15;
  const EVENT_CAP = 0.95;
  const EVENT_RAMP = 0.12;
  const MYSTERY_QUESTION_POOL_SIZE = 24;
  const MYSTERY_UNLOCK_BASE_CHANCE = 0.08;
  const MYSTERY_UNLOCK_RAMP = 0.04;
  const MYSTERY_UNLOCK_CAP = 0.60;
  const MYSTERY_QUARTER_MIN_CHANCE = 0.18;
  const MYSTERY_AUTO_UNLOCK_REMAINING = 6;
  const BIRTHDAY_TIMER_SECONDS = 45;
  const BIRTHDAY_QUESTION_VALUE = 250;
  const NORMAL_TIMER_SECONDS = { 250: 35, 500: 50, 750: 65, 1000: 80, 1250: 95, 1500: 110 };
  const REPRESENTATIVE_LADDER = [100, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000];
  const REPRESENTATIVE_SAFE = [0, 0, 0, 0, 500, 500, 1000, 1000, 1500, 5000];
  const SCOREBOARD_EVENT_BASE_CHANCE = 0.05;
  const SCOREBOARD_EVENT_RAMP = 0.05;
  const SCOREBOARD_EVENT_CAP = 1;
  const SCOREBOARD_EVENTS = [
    {id:"scoreboard-category-shuffle",name:"Category Mix-Up",description:"The complete category columns are physically shuffled. Each category heading moves with its question pools, so memorized column positions no longer match.",effect:{type:"category_shuffle"}},
    {id:"scoreboard-value-x",name:"X Marks the Values",description:"Values are hidden behind X while category columns and value tiers are rearranged into randomized positions. Selecting a clue reveals its actual category and value.",effect:{type:"value_x"}},
    {id:"scoreboard-mystery-mix-in",name:"Mystery Mix-In",description:"One normal clue is secretly replaced by an unused Mystery Question. Its location stays hidden, and every participating team gets one eligible board turn to find it.",effect:{type:"mystery_mix_in"}},
    {id:"scoreboard-value-boost",name:"Board-Wide Value Boost",description:"Every regular board clue gains the same randomly selected fixed amount: $100, $150, or $200.",effect:{type:"fixed_value_boost"}},
    {id:"scoreboard-tier-rebalance",name:"Tier Rebalance",description:"Lower-tier clues (up to $750) lose $100, while higher-tier clues ($1,000 and above) gain $100.",effect:{type:"tier_rebalance"}},
    {id:"scoreboard-guaranteed-multiplier",name:"Multiplier Round",description:"Every regular board clue pays a guaranteed 1.25×–1.35× multiplier on a correct answer. Mystery Questions are unaffected.",effect:{type:"guaranteed_multiplier"}},
    {id:"scoreboard-high-tiers-only",name:"High Stakes Only",description:"All $250–$750 clues temporarily disappear. Only $1,000, $1,250, and $1,500 clues remain selectable.",effect:{type:"high_tiers_only"}},
    {id:"scoreboard-category-isolation",name:"Category Lock",description:"One randomly selected category remains available. All other categories temporarily disappear from the board.",effect:{type:"category_isolation"}}
  ];
  const MYSTERY_REPLACEMENT_WEIGHTS={250:1.15,500:1.12,750:1.09,1000:1.06,1250:1.03,1500:1.00};
  const MULTIPLIER_EVENT_WEIGHTS={250:1.50,500:1.40,750:1.30,1000:1.20,1250:1.10,1500:1.00};
  function createScoreboardEventState(){return {active:false,eventId:null,event:null,durationTurns:0,turnsElapsed:0,turnsPerTeam:0,teamIds:[],teamTurnCounts:{},chance:SCOREBOARD_EVENT_BASE_CHANCE,misses:0,categoryOrder:null,valueOrderMap:null,mysteryTile:null,mysteryQuestionQueue:[],skipPlayerId:null,amount:0,multiplier:1,isolatedCategory:null,history:[],pendingAnnouncement:null};}

  const state = {
    mode: null, gameStarted: false, players: [], teams: [],
    questions: [], normalQuestions: [], specialQuestions: [], birthdayQuestions: [], events: [], curses: [],
    usedQuestionIds: new Set(), usedBirthdayQuestionIds: new Set(), unlockedSpecialQuestionIds: new Set(),
    boardCounts: new Map(), boardPools: new Map(),
    currentTeamIndex: 0, currentPlayerId: null, currentQuestion: null, currentSource: null,
    questionOwnerTeamIndex: null, currentAnsweringPlayerId: null, answerLocked: false, resolutionComplete: false,
    stealAvailable: false, stealTeamIndex: null, hintUsedThisQuestion: false, hintUsesThisQuestion: 0, currentEvent: null, currentEventTriggerChance: BASE_EVENT_CHANCE, currentEventValue: 0,
    jeopardyTurnSerial: 0, questionSelectingPlayerId: null, questionOpening:false, curseLetterInterval:null,
    eventChance: BASE_EVENT_CHANCE, eventTriggeredTeams: new Set(), pendingMysteryUnlockPopup: null, mysteryUnlockChance: MYSTERY_UNLOCK_BASE_CHANCE, lastMysteryEvent: null, activeCurses: [], selectedCursePlayerId: null, penaltyActive: false, penaltySequence: null,
    wager: { active: false, locked: false, amount: 0 },
    hintPenaltyChance: {}, hintSafeCounts: {}, hintEscalationApplied: {},
    timer: { id: null, remaining: 0, running: false, paused: false, mode: null, expired: false },
    normalAnswered: 0, history: [], selectedSetupPlayerId: null,
    settings: {
      normalQuestionLimit: 40, winCondition: "questions_and_birthday", targetScore: 10000, birthdayQuestionMode: "bundle",
      valueRanges: structuredClone(DEFAULT_VALUE_RANGES)
    },
    birthdayRound: { subIndex: 0, values: [], correctCount: 0, correctIndices: new Set(), streaks: {}, rotationUsage: {}, rotationMax: {}, rotationPlayers: {}, playerOrder: {}, playerIndex: {} },
    birthday: { name: "", active: false, completed: false, mode: "bundle", totalQuestions: 0, correctCount: 0 },
    scoreboardEvent: createScoreboardEventState(),
    playerStats: {},
    representative: {
      category: null, questionIndex: 0, winnings: 0, safeWinnings: 0, usedCategories: new Set(), runEnded: false,
      lives: 3, maxLives: 3, baseReviveAvailable: true, baseReviveUsed: false,
      lifelines: { fiftyFifty: "available", callAudience: "available" }, selectedLifeline: null,
      audienceUsed: false
    }
  };

  const $ = s => document.querySelector(s);
  const audioState = {
    enabled: true, volume: 0.95, context: null, master: null,
    countdownInterval: null, countdownStage: 0,
    wheelSpinTimer: null, wheelSpinToken: 0
  };

  const screens = { menu: $("#screen-menu"), setup: $("#screen-setup"), jeopardy: $("#screen-jeopardy"), categories: $("#screen-categories"), question: $("#screen-question"), results: $("#screen-results") };
  const els = {
    buttonJeopardy: $("#button-jeopardy"), buttonRepresentative: $("#button-representative"), setupMode: $("#setup-mode-label"),
    playerName: $("#player-name"), playerAge: $("#player-age-group"), playerTeam: $("#player-team"), addPlayer: $("#add-player"), playerCount: $("#player-count"), unassigned: $("#unassigned-players"), teamsContainer: $("#teams-container"), teamCount: $("#team-count"),
    questionLimit: $("#question-limit"), birthdayName: $("#birthday-name"), birthdayQuestionMode: $("#birthday-question-mode"), winCondition: $("#win-condition"), targetScore: $("#target-score"), valueRangeBody: $("#value-range-body"),
    setupBack: $("#setup-back"), startGame: $("#start-game"), setupViewRoster: $("#setup-view-roster"),
    jeopardyTurn: $("#jeopardy-turn-label"), jeopardyProgress: $("#jeopardy-progress"), jeopardyBoard: $("#jeopardy-board"), jeopardyScoreboard: $("#jeopardy-scoreboard"), jeopardyEffects: $("#jeopardy-effects"), jeopardyCurses: $("#jeopardy-curses"), jeopardyLeaderboard: $("#jeopardy-leaderboard"), jeopardyHistory: $("#jeopardy-history"), jeopardyMenu: $("#jeopardy-menu"), jeopardyViewRoster: $("#jeopardy-view-roster"), jeopardyQuestionMenu: $("#jeopardy-question-menu"),
    repTurn: $("#representative-turn-label"), repGrid: $("#category-grid"), repScoreboard: $("#representative-scoreboard"), repEffects: $("#representative-effects"), repCurses: $("#representative-curses"), repLeaderboard: $("#representative-leaderboard"), repHistory: $("#representative-history"), repMenu: $("#categories-menu"), repViewRoster: $("#representative-view-roster"), repStatus: $("#representative-status"),
    questionMode: $("#question-mode"), questionPlayer: $("#question-player"), questionAnswerer: $("#question-answerer"), questionContextBanner: $("#question-context-banner"), questionScoreboard: $("#question-scoreboard"), questionCategory: $("#question-category"), questionScore: $("#question-score"), questionText: $("#question-text"), answerGrid: $("#answer-grid"), explanation: $("#question-explanation"), explanationText: $("#question-explanation-text"), questionHint: $("#question-hint"), hintRiskContainer: $("#hint-risk-container"), questionActions: $("#question-actions"), questionContinue: $("#question-continue"), questionEffects: $("#question-effects"), questionCurses: $("#question-curses"), questionLeaderboard: $("#question-leaderboard"), questionHistory: $("#question-history"), questionWwtbamStatus: $("#question-wwtbam-status"), lifelineActions: $("#lifeline-actions"),
    resultsList: $("#results-list"), resultsAgain: $("#results-again"), resultsMenu: $("#results-menu"),
    eventOverlay: $("#event-overlay"), eventTitle: $("#event-title"), eventDescription: $("#event-description"), eventEffect: $("#event-effect"), eventTriggerChance: $("#event-trigger-chance"), eventWagerControls: $("#event-wager-controls"), eventWagerInput: $("#event-wager-input"), eventWagerLock: $("#event-wager-lock"), eventWagerLimit: $("#event-wager-limit"), eventClose: $("#event-close"),
    jeopardyQuestionMenuModal: $("#jeopardy-question-menu-modal"), jeopardyQuestionMenuBody: $("#jeopardy-question-menu-body"), jeopardyQuestionMenuClose: $("#jeopardy-question-menu-close"),
    hostHelpButton: $("#host-help-button"), hostHelpModal: $("#host-help-modal"), hostHelpClose: $("#host-help-close"), mysteryUnlockModal: $("#mystery-unlock-modal"), mysteryUnlockClose: $("#mystery-unlock-close"), mysteryUnlockBody: $("#mystery-unlock-body"),
    penaltyOverlay: $("#penalty-overlay"), penaltyStage: $("#penalty-stage"), penaltyType: $("#penalty-type"), penaltyIcon: $("#penalty-icon"), penaltyTitle: $("#penalty-title"), penaltyDescription: $("#penalty-description"), penaltyEffect: $("#penalty-effect"), penaltyClose: $("#penalty-close"), penaltyEffectHost: $("#penalty-effect-host"),
    toast: $("#toast-container"), leaderboardModal: $("#leaderboard-modal"), leaderboardModalBody: $("#leaderboard-modal-body"), leaderboardModalClose: $("#leaderboard-modal-close"),
    rosterModal: $("#team-roster-modal"), rosterBody: $("#team-roster-body"), rosterClose: $("#team-roster-close"), eventWeightsModal: $("#event-weights-modal"), eventWeightsBody: $("#event-weights-body"), eventWeightsClose: $("#event-weights-close"),
    scoreboardEventAnnouncementModal: $("#scoreboard-event-announcement-modal"), scoreboardEventAnnouncementTitle: $("#scoreboard-event-announcement-title"), scoreboardEventAnnouncementBody: $("#scoreboard-event-announcement-body"), scoreboardEventAnnouncementClose: $("#scoreboard-event-announcement-close"),
    audienceOverlay: $("#audience-overlay"), mathToolsButton: $("#math-tools-button"), mathToolsModal: $("#math-tools-modal"), mathToolsClose: $("#math-tools-close"), calcInput: $("#calc-input"), calcOutput: $("#calc-output"), calcButtons: $("#calc-buttons"), graphCanvas: $("#graph-canvas"), graphLegend: $("#graph-legend"), graphExpression: $("#graph-expression"), graphXMin: $("#graph-x-min"), graphXMax: $("#graph-x-max"), graphYMin: $("#graph-y-min"), graphYMax: $("#graph-y-max"), graphPlot: $("#graph-plot"), graphReset: $("#graph-reset"), curseDetailsModal: $("#curse-details-modal"), curseDetailsBody: $("#curse-details-body"), curseDetailsClose: $("#curse-details-close"), audienceBody: $("#audience-body"), audienceClose: $("#audience-close")
  };

  function escapeHtml(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c])); }
  function prettyMath(value) {
    const supers={"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","-":"⁻","+":"⁺"};
    const subs={"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","-":"₋","+":"₊"};
    return String(value ?? "").replace(/\\times/g,"×").replace(/\\cdot/g,"·").replace(/\\pi/g,"π")
      .replace(/\^\(?\{?([+-]?\d+)\}?\)?/g,(_,n)=>[...n].map(c=>supers[c]||c).join(""))
      .replace(/_\{?([+-]?\d+)\}?/g,(_,n)=>[...n].map(c=>subs[c]||c).join(""));
  }
  const TEX_SUPERSCRIPT_MAP = Object.freeze({"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁺":"+","⁻":"-"});
  const TEX_SUBSCRIPT_MAP = Object.freeze({"₀":"0","₁":"1","₂":"2","₃":"3","₄":"4","₅":"5","₆":"6","₇":"7","₈":"8","₉":"9","₊":"+","₋":"-","ₙ":"n"});
  function expressionToTex(value){
    let text=String(value??"").trim();
    text=text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g,group=>`^{${[...group].map(ch=>TEX_SUPERSCRIPT_MAP[ch]??ch).join("")}}`);
    text=text.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋ₙ]+/g,group=>`_{${[...group].map(ch=>TEX_SUBSCRIPT_MAP[ch]??ch).join("")}}`);
    text=text.replace(/√\(([^()]*)\)/g,"\\sqrt{$1}").replace(/√([A-Za-z0-9]+)/g,"\\sqrt{$1}");
    text=text.replace(/\(([^()]+)\)\/\(([^()]+)\)/g,"\\frac{$1}{$2}");
    text=text.replace(/\b([A-Za-z0-9.]+)\/([A-Za-z0-9.]+)\b/g,"\\frac{$1}{$2}");
    text=text.replace(/×/g,"\\times ").replace(/÷/g,"\\div ").replace(/π/g,"\\pi ").replace(/≤/g,"\\le ").replace(/≥/g,"\\ge ").replace(/≠/g,"\\ne ").replace(/−/g,"-").replace(/%/g,"\\%");
    text=text.replace(/\b(cm|km|mm|mL|mol|hours?|m)\b/gi,unit=>`\\mathrm{${unit}}`);
    return text;
  }
  function isStandaloneMathExpression(value){
    const text=String(value??"").trim();
    if(!text||text.length>120||!/[=+\-−×÷*/^¹²³⁴⁵⁶⁷⁸⁹⁰√π]/.test(text))return false;
    const withoutUnits=text.replace(/\b(?:cm|km|mm|miles?|mile|items?|cups?|students?|people|degrees?)\b/gi,"");
    if(!/^[\dA-Za-zπ√₀-₉⁰-⁹¹²³⁴⁵⁶⁷⁸⁹⁺⁻_{}().,+\-−×÷*/^:=≤≥≠|%\s]+$/.test(withoutUnits))return false;
    // Do not mistake explanatory prose such as "Using x=1 gives..." for one
    // giant equation. Only short variable names and recognized math functions
    // may appear as alphabetic tokens in a standalone expression.
    const allowedFunctions=new Set(["sin","cos","tan","asin","acos","atan","log","ln","sqrt","abs","exp","floor","ceil","round","min","max"]);
    const words=withoutUnits.match(/[A-Za-z]+/g)||[];
    return words.every(word=>word.length===1||allowedFunctions.has(word.toLowerCase()));
  }
  function autoTexMath(value,forceMath=false){
    const raw=String(value??"");
    // Explicit LaTeX always wins and is passed directly to MathJax.
    if(/\\\(|\\\[|\\begin\s*\{/.test(raw))return raw;
    const source=prettyMath(raw);
    if(!forceMath)return source;
    // A math author may provide TeX commands without delimiters; wrap the field in that case.
    if(/\\(?:frac|sqrt|pi|sum|prod|cdot|times|div|leq|geq|neq|infty|theta|alpha|beta|left|right)\b/.test(raw))return `\\(${raw}\\)`;
    if(isStandaloneMathExpression(source))return `\\(${expressionToTex(source)}\\)`;
    if(/^\s*[$]?[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:%|\s*(?:mL|m³|km²|cm²|mm²|M|mol|hours?))?\s*$/i.test(source))return `\\(${expressionToTex(source.replace(/,/g,"{,}"))}\\)`;
    const term="(?:√(?:\\([^()]*\\)|[A-Za-z0-9]+)|\\([^()]*\\)[⁰¹²³⁴⁵⁶⁷⁸⁹]*|\\d+(?:\\.\\d+)?(?:[A-Za-zπ][A-Za-z0-9₀-₉⁰-⁹¹²³⁴⁵⁶⁷⁸⁹⁺⁻]*)?(?:\\([^()]*\\))?|(?:sin|cos|tan|log|ln|exp|sqrt|abs|[A-Za-z](?:[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]|_[A-Za-z0-9]+)?)(?:\\([^()]*\\))?|π|\\|[^|]+\\|)";
    const expression=`[+\\-−]?${term}(?:\\s*(?:[+\\-−×÷*/])\\s*[+\\-−]?${term})*`;
    const equationPattern=new RegExp(`(?<![A-Za-z])${expression}\\s*(?:=|≤|≥|≠)\\s*${expression}(?:\\s*(?:=|≤|≥|≠)\\s*${expression})*`,"g");
    let prepared=source;
    // Preserve the full rational/exponential model used by one of the mystery
    // science questions instead of typesetting only its numerator.
    prepared=prepared.replace(/P\(t\)\s*=\s*1000\s*\/\s*\(1\+9e\^\(([^()]+)\)\)/g,(_,power)=>`\\(P(t)=\\frac{1000}{1+9e^{${power}}}\\)`);
    prepared=prepared.replace(/500\s*=\s*1000\s*\/\s*\(1\+9e\^\(([^()]+)\)\)/g,(_,power)=>`\\(500=\\frac{1000}{1+9e^{${power}}}\\)`);
    prepared=prepared.replace(/e\^\(([^()]+)\)\s*=\s*1\s*\/\s*9/g,(_,power)=>`\\(e^{${power}}=\\frac{1}{9}\\)`);
    prepared=prepared.replace(/t\s*=\s*2\s*ln\(9\)/g,()=>`\\(t=2\\ln(9)\\)`);
    prepared=prepared.replace(/\b([CHO])\s*=\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g,(_,symbol,numerator,denominator)=>`\\(${symbol}=\\frac{${numerator}}{${denominator}}\\)`);
    prepared=prepared.replace(/0\.028×2,000,000\s*=\s*56,000(?:\s*m³)?/g,()=>`\\(0.028\\times 2{,}000{,}000=56{,}000\\,\\mathrm{m}^{3}\\)`);
    prepared=prepared.replace(/(?:H₂A|OH⁻|CH₂O|C₂H₄O₂|C₆H₁₂O₆|CH₄O|C₂H₂O|CH₃O|C₃H₆O₃|CHO)/g,match=>`\\(\\mathrm{${expressionToTex(match)}}\\)`);
    const preparedParts=prepared.split(/(\\\([\s\S]*?\\\))/g);
    let output=preparedParts.map((part,index)=>index%2?part:part.replace(equationPattern,match=>`\\(${expressionToTex(match)}\\)`)).join("");
    // Convert additional formula fragments without re-wrapping TeX that was
    // created by an earlier pass. This keeps prose readable and math isolated.
    const wrapPlainMath=(value,pattern,formatter=expressionToTex)=>String(value)
      .split(/(\\\([\s\S]*?\\\))/g)
      .map((part,index)=>index%2?part:part.replace(pattern,match=>`\\(${formatter(match)}\\)`))
      .join("");
    output=wrapPlainMath(output,/\([A-Za-z]\s*[+\-−]\s*\d+\)\s*\([A-Za-z]\s*[+\-−]\s*\d+\)/g);
    output=wrapPlainMath(output,/\be\^\(([^()]{1,24})\)/g,match=>match.replace(/\^\(([^()]+)\)/,"^{$1}"));
    output=wrapPlainMath(output,/\b(?:sin|cos|tan|asin|acos|atan|log|ln|exp|sqrt|abs)\([^()]{1,32}\)/gi);
    output=wrapPlainMath(output,/\b(?:f|g|C|R|P)\([^()]{1,18}\)/g);
    output=wrapPlainMath(output,/\b[A-Za-z](?:[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]|_[A-Za-z0-9]+)?(?:\s*[+\-−×÷*/]\s*(?:[A-Za-z](?:[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]|_[A-Za-z0-9]+)?|\d+(?:\.\d+)?|π))+/g);
    output=wrapPlainMath(output,/\b\d+\s*[+\-−×÷*/]\s*[A-Za-z][₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]?\s*=\s*\d+(?:\.\d+)?/g);
    output=wrapPlainMath(output,/\b[A-Za-z][₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]?\s*=\s*\d+(?:\.\d+)?/g);
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?\s*[×*]\s*\d{1,3}(?:,\d{3})+\s*=\s*\d{1,3}(?:,\d{3})+/g,match=>match.replace(/,/g,"{,}").replace(/×/g,"\\times "));
    output=wrapPlainMath(output,/\b[A-Za-z]{2,3}\s*[+\-−]\s*[A-Za-z0-9]{1,3}\b/g);
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?\s*(?:cm|km|mm|m)[²³]/gi);
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?\s*(?:mol|mL|cm|km|mm|hours?|m|M)(?:[²³])?/g);
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?%/g);
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?°[NSEW]\b/g,match=>match.replace(/°([NSEW])/,"^\\circ\\mathrm{$1}"));
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?°C\b/g,match=>match.replace(/°C/,"^\\circ\\mathrm{C}"));
    output=wrapPlainMath(output,/\b\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?\b/g);
    output=wrapPlainMath(output,/\b\d+\s*:\s*\d{1,3}(?:,\d{3})*(?:\s*:\s*\d{1,3}(?:,\d{3})*)*\b/g);
    return output;
  }
  let mathTypesetQueue=Promise.resolve();
  function shouldTypesetQuestionField(_value,category=state.currentQuestion?.category){
    // Mystery questions are deliberately cross-category. Always run their
    // prompts, choices, and explanations through the same MathJax-aware path;
    // autoTexMath only wraps recognizable expressions, leaving prose intact.
    return String(category||"").toLowerCase()==="math"||state.currentSource==="jeopardy_special"||state.currentSource==="jeopardy_board_mystery";
  }
  function requestMathTypeset(element){
    if(!element)return;
    const token=(element.__familyMathTypesetToken||0)+1;
    element.__familyMathTypesetToken=token;
    let attempts=0;
    const schedule=()=>{
      if(element.__familyMathTypesetToken!==token)return;
      // Answer nodes are initially assembled off-DOM. Wait until the answer
      // button is attached before asking MathJax to measure and render it.
      if(!element.isConnected){
        if(++attempts<120)requestAnimationFrame(schedule);
        return;
      }
      const mj=window.MathJax;
      if(!mj?.typesetPromise){
        if(++attempts<120)window.setTimeout(schedule,50);
        return;
      }
      const startup=mj.startup?.promise||Promise.resolve();
      mathTypesetQueue=mathTypesetQueue.catch(()=>{}).then(()=>startup).then(()=>{
        if(element.__familyMathTypesetToken!==token||!element.isConnected)return;
        mj.typesetClear?.([element]);
        return mj.typesetPromise([element]);
      }).catch(error=>console.warn("MathJax could not typeset this question content:",error));
    };
    requestAnimationFrame(schedule);
  }
  function renderMathText(element,value,forceMath=false){
    if(!element)return;
    try{window.MathJax?.typesetClear?.([element]);}catch{}
    const formatted=autoTexMath(value,forceMath);
    element.textContent=formatted;
    if(formatted.includes("\\(")||formatted.includes("\\["))requestMathTypeset(element);
  }
  function renderAnswerMath(container,value,forceMath=false){
    const span=document.createElement("span");span.className="answer-math-content";
    span.textContent=autoTexMath(value,forceMath);
    container.appendChild(span);
    if(span.textContent.includes("\\(")||span.textContent.includes("\\["))requestMathTypeset(span);
    return span;
  }
  function formatScore(n) { return `$${Math.round(Number(n) || 0).toLocaleString()}`; }
  function formatDelta(n) { const v=Math.round(Number(n)||0); return `${v>=0?"+":"-"}${formatScore(Math.abs(v))}`; }
  function applyScoreDelta(teamIndex,delta,reason="Score adjustment"){
    const index=Number(teamIndex),target=state.teams[index];
    if(!Number.isInteger(index)||!target)throw new RangeError(`Cannot update score: team index ${teamIndex} does not exist.`);
    const amount=Math.round(Number(delta)||0);
    target.score=(Number(target.score)||0)+amount;
    // Keep every visible scoreboard and leaderboard synchronized after each change.
    renderAll();
    audioScoreDeltaCue(amount);
    const detailedBody=els.leaderboardModalBody;
    if(detailedBody&&!els.leaderboardModal?.classList.contains("hidden"))detailedBody.innerHTML=detailedLeaderboardHtml();
    document.querySelectorAll(`[data-team-index="${index}"]`).forEach(node=>{
      node.classList.remove("score-update-positive","score-update-negative");
      node.classList.add(amount>=0?"score-update-positive":"score-update-negative");
      window.setTimeout(()=>node.classList.remove("score-update-positive","score-update-negative"),900);
    });
    return target.score;
  }
  function randomInt(a,b) { return Math.floor(Math.random()*(b-a+1))+a; }
  function randomFloat(a,b) { return Math.random()*(b-a)+a; }
  function randomItem(a) { return a[Math.floor(Math.random()*a.length)]; }
  function shuffle(a) { const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; }
  function shuffleChanged(a){const original=[...a];if(original.length<2)return original;let result=shuffle(original),attempts=0;while(result.every((value,index)=>value===original[index])&&attempts++<20)result=shuffle(original);if(result.every((value,index)=>value===original[index]))result=[...original.slice(1),original[0]];return result;}
  function weightedItem(items,weightOf){
    const weighted=items.map(item=>({item,weight:Math.max(0,Number(weightOf(item))||0)})).filter(entry=>entry.weight>0);
    if(!weighted.length)return null;
    let roll=Math.random()*weighted.reduce((sum,entry)=>sum+entry.weight,0);
    for(const entry of weighted){roll-=entry.weight;if(roll<0)return entry.item;}
    return weighted[weighted.length-1].item;
  }
  function clamp(n,a,b) { return Math.max(a,Math.min(b,n)); }
  function player(id) { return state.players.find(p=>p.id===id)||null; }
  function team() { return state.teams[state.currentTeamIndex] || null; }
  function teamKey(i) { return state.teams[i]?.id || `team-${i+1}`; }
  function defaultTeamName(index) { return `Team ${index + 1}`; }
  function teamDisplay(tOrIndex) {
    const index = typeof tOrIndex === "number" ? tOrIndex : state.teams.indexOf(tOrIndex);
    const t = typeof tOrIndex === "number" ? state.teams[tOrIndex] : tOrIndex;
    const base = defaultTeamName(Math.max(0, index));
    const name = String(t?.name || base).trim() || base;
    return name.toLowerCase() === base.toLowerCase() ? base : `TEAM ${index + 1} • ${name}`;
  }
  function teamDisplayById(teamId) {
    const index = state.teams.findIndex(t => t.id === teamId);
    return index >= 0 ? teamDisplay(index) : "Unassigned";
  }
  function playerTeamLabel(p) { return p?.teamId ? teamDisplayById(p.teamId) : "Unassigned"; }
  function closeAllTransientOverlays() {
    els.eventOverlay?.classList.add("hidden");
    if (els.penaltyOverlay) els.penaltyOverlay.classList.add("hidden");
    state.penaltyActive = false;
    state.penaltySequence = null;
  }
  function toast(text,kind="") {
    if(!els.toast)return;
    const d=document.createElement("div");
    d.className=`toast${kind?` toast-${kind}`:""}`;
    d.textContent=text;
    d.setAttribute("role","status");
    d.setAttribute("aria-live","polite");
    els.toast.appendChild(d);
    window.setTimeout(()=>d.remove(),kind==="curse-broken"?5200:2800);
  }
  function ensureAudio(){
    if(!audioState.enabled||audioState.volume<=0)return null;
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    if(!AudioContextClass)return null;
    try{
      if(!audioState.context){
        audioState.context=new AudioContextClass();
        audioState.master=audioState.context.createGain();
        audioState.master.gain.value=audioState.enabled?audioState.volume:0;
        audioState.master.connect(audioState.context.destination);
      }
      if(audioState.context.state==="suspended")audioState.context.resume().catch(()=>{});
      return audioState.context;
    }catch(error){
      console.warn("Game sound effects could not be initialized.",error);
      return null;
    }
  }
  function audioTone(frequency,duration=0.18,level=0.12,wave="sine",delay=0){
    const ctx=ensureAudio();if(!ctx||!audioState.master)return;
    const start=ctx.currentTime+Math.max(0,delay),end=start+Math.max(0.06,duration);
    const oscillator=ctx.createOscillator(),envelope=ctx.createGain();
    oscillator.type=wave;oscillator.frequency.setValueAtTime(Math.max(35,frequency),start);
    envelope.gain.setValueAtTime(0.0001,start);
    // SFX were getting lost against the TV speakers. Increase the envelope itself,
    // not only the default master slider; cap peaks to keep stacked cues controlled.
    envelope.gain.exponentialRampToValueAtTime(Math.min(0.62,Math.max(0.0002,level*1.65)),start+0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001,end);
    oscillator.connect(envelope);envelope.connect(audioState.master);
    oscillator.start(start);oscillator.stop(end+0.03);
    oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
  }
  function audioChord(frequencies,duration=0.42,level=0.055,wave="sine"){
    frequencies.forEach((frequency,index)=>audioTone(frequency,duration,level,wave,index*0.012));
  }
  function questionTier(score){
    const value=Number(score)||0;
    return value>=1500?3:value>=1000?2:value>=750?1:0;
  }
  function audioQuestionCue(score,source){
    if(!audioState.enabled)return;
    const tier=questionTier(score),base=[294,330,370,415][tier];
    if(source==="representative"){
      audioTone(base,0.24,0.09,"triangle");audioTone(base*1.25,0.25,0.07,"triangle",0.16);return;
    }
    const notes=tier===3?[base,base*1.25,base*1.5,base*2]:tier===2?[base,base*1.25,base*1.5]:tier===1?[base,base*1.25]:[base,base*1.2];
    notes.forEach((note,index)=>audioTone(note,0.28+Math.min(0.1,tier*0.025),0.105+tier*0.022,"triangle",index*(tier===3?0.105:0.13)));
    if(tier>=2)audioChord([base/2,base*0.75],0.48,0.055,"sine");
  }
  function audioAnswerCue(correct,score){
    if(!audioState.enabled)return;
    const tier=questionTier(score),base=[392,440,494,587][tier];
    if(correct){
      const sequence=tier===3?[1,1.25,1.5,2,2.5]:tier===2?[1,1.25,1.5,2]:tier===1?[1,1.25,1.5]:[1,1.25];
      sequence.forEach((factor,index)=>audioTone(base*factor,0.28+tier*0.045,0.14+tier*0.035,"sine",index*(tier===3?0.09:0.12)));
      if(tier>=2)audioChord([base/2,base*0.75,base],0.65,0.07,"triangle");
    }else{
      audioTone(220-tier*14,0.3,0.16,"sawtooth");
      audioTone(164.8-tier*10,0.42,0.13,"triangle",0.17);
      audioTone(110,0.36,0.075,"sine",0.28);
    }
  }
  function audioTimeoutCue(){audioTone(155,0.38,0.075,"triangle");audioTone(110,0.46,0.055,"sine",0.2);}
  let lastHoverCueAt=0;
  function audioHoverCue(kind="board"){
    if(!audioState.enabled||audioState.volume<=0)return;
    const now=performance.now();if(now-lastHoverCueAt<75)return;lastHoverCueAt=now;
    if(kind==="answer"){
      audioTone(740,0.065,0.075,"sine");audioTone(988,0.055,0.045,"sine",0.026);
    }else{
      audioTone(520,0.075,0.065,"triangle");
    }
  }
  function audioMysteryUnlockCue(){
    if(!audioState.enabled)return;
    [523.25,659.25,783.99,1046.5].forEach((hz,i)=>audioTone(hz,0.24,0.11,"triangle",i*0.095));
    audioTone(1318.5,0.34,0.075,"sine",0.34);
  }
  function audioCoinFlipCue(){
    if(!audioState.enabled||audioState.volume<=0)return;
    // Bright metallic clinks with a decelerating rhythm, followed by a short landing chime.
    const clinks=[
      [1480,0.10,0.085,0.02],[1865,0.095,0.075,0.12],[1320,0.11,0.078,0.25],
      [1760,0.11,0.070,0.40],[1175,0.12,0.067,0.57],[1568,0.13,0.062,0.75],
      [1046,0.14,0.058,0.96],[1397,0.15,0.052,1.19],[988,0.16,0.048,1.44]
    ];
    clinks.forEach(([hz,duration,level,delay])=>{
      audioTone(hz,duration,level,"sine",delay);
      audioTone(hz*2.01,duration*0.55,level*0.32,"triangle",delay+0.012);
    });
    audioTone(784,0.22,0.075,"sine",1.68);
    audioTone(1174.66,0.30,0.055,"sine",1.72);
  }
  function audioCurseBreakCue(){
    if(!audioState.enabled||audioState.volume<=0)return;
    [523.25,659.25,783.99,1046.5].forEach((hz,index)=>audioTone(hz,0.24,0.085,"sine",index*0.10));
    audioChord([523.25,659.25,783.99],0.48,0.045,"triangle",0.18);
  }
  function audioEventCue(){audioChord([523.25,659.25,783.99],0.42,0.07,"triangle");audioTone(1046.5,0.28,0.045,"sine",0.24);}
  function audioScoreboardCue(finalBoard=false){
    if(!audioState.enabled||!state.teams.length)return;
    const scores=state.teams.map(team=>Number(team.score)||0).sort((a,b)=>b-a),lead=scores[0]-(scores[1]??0);
    const tied=lead===0,base=tied?392:lead>=3000?523.25:lead>=1000?466.16:349.23;
    const notes=finalBoard?(tied?[base,base*1.25,base*1.5]:[base,base*1.25,base*1.5,base*2]):(tied?[base,base*1.25]:[base,base*1.2,base*1.5]);
    notes.forEach((note,index)=>audioTone(note,finalBoard?0.38:0.26,finalBoard?0.075:0.05,"triangle",index*0.14));
  }
  function audioScoreDeltaCue(delta){
    if(!audioState.enabled||!delta)return;
    audioTone(delta>0?659.25:196,0.14,0.035,delta>0?"sine":"triangle");
  }
  function stopCountdownSfx(){
    if(audioState.countdownInterval!==null){clearInterval(audioState.countdownInterval);audioState.countdownInterval=null;}
    audioState.countdownStage=0;
  }
  function audioCountdownPulse(stage,step){
    const patterns={
      1:[293.66,329.63,392,329.63,293.66],
      2:[349.23,392,440,523.25],
      3:[440,523.25,587.33,659.25]
    };
    const note=patterns[stage][step%patterns[stage].length];
    const level=stage===1?0.155:stage===2?0.205:0.255;
    const wave=stage===3?"square":stage===2?"triangle":"sine";
    audioTone(note,stage===3?0.13:stage===2?0.19:0.24,level,wave);
    audioTone(note*0.5,stage===3?0.19:0.36,level*0.58,"triangle",0.025);
    if(step%2===0)audioTone(note*1.5,0.14,level*0.48,"sine",0.075);
  }
  function syncCountdownSfx(){
    const remaining=Number(state.timer.remaining)||0;
    const active=audioState.enabled&&audioState.volume>0&&state.timer.running&&!state.timer.paused&&!state.answerLocked&&remaining>0&&remaining<=15;
    if(!active){stopCountdownSfx();return;}
    const stage=remaining<=5?3:remaining<=10?2:1;
    if(audioState.countdownInterval!==null&&audioState.countdownStage===stage)return;
    stopCountdownSfx();audioState.countdownStage=stage;
    if(stage===1)audioChord([146.83,196,246.94,293.66],1.05,0.105,"triangle");
    else if(stage===2)audioChord([164.81,220,293.66,349.23],0.86,0.135,"triangle");
    else audioChord([196,293.66,392,493.88],0.62,0.17,"triangle");
    let step=0;
    audioCountdownPulse(stage,step++);
    const interval=stage===1?760:stage===2?580:390;
    audioState.countdownInterval=setInterval(()=>{
      if(!state.timer.running||state.timer.paused||state.answerLocked||!audioState.enabled||audioState.volume<=0){stopCountdownSfx();return;}
      const currentStage=state.timer.remaining<=5?3:state.timer.remaining<=10?2:1;
      if(currentStage!==audioState.countdownStage){syncCountdownSfx();return;}
      audioCountdownPulse(stage,step++);
    },interval);
  }
  function stopWheelSpinAudio(playStop=false){
    if(audioState.wheelSpinTimer!==null){clearTimeout(audioState.wheelSpinTimer);audioState.wheelSpinTimer=null;}
    audioState.wheelSpinToken++;
    if(playStop&&audioState.enabled&&audioState.volume>0){
      audioTone(174.61,0.12,0.085,"triangle");
      audioTone(659.25,0.2,0.075,"sine",0.035);
      audioTone(880,0.17,0.045,"sine",0.075);
    }
  }
  function audioWheelTick(progress,index){
    const variation=((index%3)-1)*72;
    const pitch=1120-progress*330+variation;
    audioTone(pitch,0.075,0.145,"square");
    if(index%2===0)audioTone(185+progress*35,0.09,0.065,"triangle",0.009);
  }
  function startWheelSpinAudio(duration=3300){
    if(!audioState.enabled||audioState.volume<=0)return;
    ensureAudio();stopWheelSpinAudio(false);
    const token=audioState.wheelSpinToken,start=performance.now();let tick=0;
    const playTick=()=>{
      if(token!==audioState.wheelSpinToken||!audioState.enabled||audioState.volume<=0)return;
      const progress=Math.min(1,(performance.now()-start)/duration);
      if(progress>=1){audioState.wheelSpinTimer=null;return;}
      audioWheelTick(progress,tick++);
      const delay=38+235*Math.pow(progress,2.15);
      audioState.wheelSpinTimer=setTimeout(playTick,delay);
    };
    audioTone(246.94,0.18,0.12,"sawtooth");
    playTick();
  }
  function syncAudioControls(){
    const button=$("#audio-toggle"),volume=$("#audio-volume");
    if(button){button.textContent=audioState.enabled?"Sound Effects: On":"Sound Effects: Off";button.setAttribute("aria-pressed",String(audioState.enabled));button.title=audioState.enabled?"Mute game sound effects":"Enable game sound effects";}
    if(volume&&Number(volume.value)!==Math.round(audioState.volume*100))volume.value=String(Math.round(audioState.volume*100));
  }
  function setAudioEnabled(enabled){
    audioState.enabled=Boolean(enabled);
    if(audioState.enabled){ensureAudio();audioTone(587.33,0.16,0.045,"sine");}
    else{stopCountdownSfx();stopWheelSpinAudio(false);}
    if(audioState.context&&audioState.master){
      audioState.master.gain.setTargetAtTime(audioState.enabled?audioState.volume:0,audioState.context.currentTime,0.025);
    }
    syncAudioControls();
  }
  function showScreen(s){
    Object.values(screens).forEach(x=>x?.classList.remove("active"));s?.classList.add("active");window.scrollTo(0,0);
    if(s===screens.question){audioQuestionCue(state.currentQuestion?.score,state.currentSource);}
    else if(s===screens.jeopardy){audioScoreboardCue(false);checkVirusOnPlayerTurn();}
    else if(s===screens.results){audioScoreboardCue(true);}
  }
  function addHistory(type,text) { state.history.unshift({type,text,time:new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})});if(state.history.length>100)state.history.length=100;renderHistoryAll(); }

  async function loadJson(name,fallback){
    try{
      // The downloadable package keeps its JSON data beside index.html.
      // Use one relative request instead of probing a nonexistent /data folder.
      const response=await fetch(`./${name}`,{cache:"no-store"});
      if(!response.ok)throw new Error(`${name}: ${response.status}`);
      return await response.json();
    }catch(error){
      if(fallback===null){
        console.error(`Required data file failed: ${name}`,error);
        return null;
      }
      console.warn(`Optional data file ${name} unavailable; using an empty fallback.`,error);
      return fallback;
    }
  }
  function normalizeQuestion(q,i){
    const choices=q.choices&&typeof q.choices==="object"?[q.choices.A,q.choices.B,q.choices.C,q.choices.D]:q.answers;
    const answers=Array.isArray(choices)?choices.map(String):[]; const letter=typeof q.answer==="string"?q.answer.toUpperCase():null;
    const correct=Number.isInteger(q.correctAnswer)?q.correctAnswer:(letter?"ABCD".indexOf(letter):Number(q.correct??-1));
    return {id:String(q.id??`q-${i+1}`),category:String(q.category??"General"),score:Number(q.score??q.value??0),question:String(q.question??q.text??""),answers,correctAnswer:correct,note:String(q.note??q.explanation??""),difficulty:String(q.difficulty??"medium")};
  }
  // Personalized Birthday Boy questions use questions.json > birthdayQuestions.
  // Each entry contains one interview question with four answer choices.
  function normalizeBirthdayQuestion(p){return {id:String(p.id),category:"Birthday Boy",isBirthdayQuestion:true,section:String(p.section||"Birthday Boy"),questions:(Array.isArray(p.questions)?p.questions:[]).slice(0,1).map((q,i)=>({id:String(q.id??`${p.id}-${i+1}`),question:String(q.question||""),answers:Array.isArray(q.answers)?q.answers.map(String):[],correctAnswer:Number(q.correctAnswer),note:String(q.note||"")}))};}
  function normalizeSpecialQuestion(q,i){
    const choices=q?.choices&&typeof q.choices==="object"?[q.choices.A,q.choices.B,q.choices.C,q.choices.D,q.choices.E,q.choices.F,q.choices.G,q.choices.H]:q?.answers;
    const answers=Array.isArray(choices)?choices.map(String).slice(0,8):[];
    const letter=typeof q?.answer==="string"?q.answer.toUpperCase():"";
    const correct=Number.isInteger(q?.correctAnswer)?q.correctAnswer:(letter?"ABCDEFGH".indexOf(letter):Number(q?.correct??-1));
    const rawScore=Number(q?.score??q?.value??0);
    return {id:String(q?.id??`special-${i+1}`),category:String(q?.category??"Mystery"),score:clamp(Math.round(rawScore||2000),2000,5000),question:String(q?.question??q?.text??""),answers,correctAnswer:correct,note:String(q?.note??q?.explanation??""),difficulty:String(q?.difficulty??"very-hard")};
  }

  async function loadData() {
    const [rawQ, events, curses] = await Promise.all([
      loadJson("questions.json", null), loadJson("events.json", []), loadJson("curses.json", [])
    ]);
    if (!rawQ) throw new Error("questions.json could not be loaded. No fallback question pool is allowed.");
    const normal = Array.isArray(rawQ) ? rawQ.map(normalizeQuestion) : (rawQ.questions || []).map(normalizeQuestion);
    const specialRaw = Array.isArray(rawQ) ? [] : (rawQ.jeopardyQuestionMenu || rawQ.questionMenu || rawQ.specialQuestions || []);
    const special = Array.isArray(specialRaw) ? specialRaw.map(normalizeSpecialQuestion).filter(q=>q.question && q.answers.length===8 && q.correctAnswer>=0 && q.correctAnswer<8).slice(0,MYSTERY_QUESTION_POOL_SIZE) : [];
    const birthdayPool = Array.isArray(rawQ) ? [] : (rawQ.birthdayQuestions || []).map(normalizeBirthdayQuestion);
    state.questions = [...normal, ...special, ...birthdayPool]; state.normalQuestions = normal; state.specialQuestions = special; state.birthdayQuestions = birthdayPool;
    state.events = Array.isArray(events) ? events : []; state.curses = Array.isArray(curses) ? curses : [];
    validateLoadedData();
  }

  function validateLoadedData() {
    const ids = new Set(state.normalQuestions.map(q => q.id));
    const cats = [...new Set(state.normalQuestions.map(q => q.category))];
    console.assert(ids.size === state.normalQuestions.length, "Duplicate normal question IDs");
    console.assert(cats.length === 6, "Expected 6 normal categories", cats);
    console.assert(NORMAL_VALUES.every(v => state.normalQuestions.filter(q => q.score === v).length === 48), "Unexpected value counts");
    console.assert(state.normalQuestions.length === 288, "Unexpected normal question count");
    if (state.specialQuestions.length > MYSTERY_QUESTION_POOL_SIZE) console.warn(`Mystery question pool exceeds ${MYSTERY_QUESTION_POOL_SIZE}; extras were ignored.`);
    if (state.specialQuestions.some(q => q.answers.length !== 8 || q.score < 2000 || q.score > 5000)) console.warn("Some mystery questions do not meet the 8-choice / $2,000–$5,000 specification.");
    if (state.birthdayQuestions.some(b => !Array.isArray(b.questions) || b.questions.length !== 1)) console.warn("Some Birthday Boy entries do not contain exactly one question.");
  }

  function initializeBoardPools(){
    state.boardCounts.clear();
    state.boardPools.clear();
    const groups=new Map();
    for(const q of state.normalQuestions){
      const key=`${q.category}::${q.score}`;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(q);
    }
    const cats=categories();
    for(const value of NORMAL_VALUES){
      const perCategory=cats.map(c=>groups.get(`${c}::${value}`)||[]);
      const leastAvailable=perCategory.length?Math.min(...perCategory.map(pool=>pool.length)):0;
      const configured=state.settings.valueRanges[value]||[0,0];
      const minSetting=Math.min(Number(configured[0])||0,Number(configured[1])||0);
      const maxSetting=Math.max(Number(configured[0])||0,Number(configured[1])||0);
      const safeMin=Math.min(minSetting,leastAvailable);
      const safeMax=Math.min(maxSetting,leastAvailable);
      for(const c of cats){
        const pool=groups.get(`${c}::${value}`)||[];
        const desired=pool.length?randomInt(safeMin,safeMax):0;
        state.boardCounts.set(`${c}::${value}`,desired);
        state.boardPools.set(`${c}::${value}`,shuffle(pool));
      }
    }
  }
  function categories(){return [...new Set(state.normalQuestions.map(q=>q.category))];}
  function remainingBoardCount(c,v){return state.boardCounts.get(`${c}::${v}`)||0;}
  function nextBoardQuestion(c,v){
    const key=`${c}::${v}`;let remaining=remainingBoardCount(c,v);if(!remaining)return null;const pool=state.boardPools.get(key)||[];
    while(pool.length){const q=pool.pop();if(!state.usedQuestionIds.has(q.id)){state.boardCounts.set(key,remaining-1);state.usedQuestionIds.add(q.id);return q;}}
    state.boardCounts.set(key,0);return null;
  }
  function birthdayQuestionsRemaining(){return state.birthdayQuestions.filter(p=>!state.usedBirthdayQuestionIds.has(p.id)).length;}
  function hasBirthdayQuestions(){return state.birthdayQuestions.length>0;}
  function effectiveWinCondition(){
    const wc=state.settings.winCondition;
    if(!hasBirthdayQuestions() && (wc==="questions_and_birthday"||wc==="questions_or_birthday")) return "questions_only";
    return wc;
  }
  function gameComplete(){
    const s=state.settings,wc=effectiveWinCondition();
    if(state.mode==="jeopardy" && state.birthday.name){return state.birthday.completed;}
    if(wc==="target_score")return state.teams.some(t=>t.score>=s.targetScore);
    if(wc==="questions_only")return state.normalAnswered>=s.normalQuestionLimit;
    if(wc==="questions_or_birthday")return state.normalAnswered>=s.normalQuestionLimit || birthdayQuestionsRemaining()===0;
    return state.normalAnswered>=s.normalQuestionLimit && birthdayQuestionsRemaining()===0;
  }
  function choosePlayerForTeam(index){const t=state.teams[index];if(!t?.playerIds.length)return null;const k=teamKey(index);let order=state.birthdayRound.playerOrder[k]||[];if(!order.length||order.length!==t.playerIds.length||order.some(id=>!t.playerIds.includes(id))){order=shuffle(t.playerIds);state.birthdayRound.playerOrder[k]=order;state.birthdayRound.playerIndex[k]=0;}return order[(state.birthdayRound.playerIndex[k]||0)%order.length]||null;}
  function advanceTurn(completedSource=null){
    // Only completed board clues expose a team to board disruptions. Separate
    // Mystery-menu and Birthday Boy question selections do not consume an event turn.
    // The team that selected the clue owns the turn, even if the opposing team
    // answered a steal. Event exposure and player-rotation accounting follow it.
    const completedTeamIndex=state.questionOwnerTeamIndex??state.currentTeamIndex;
    if(state.mode==="jeopardy"&&(completedSource==="jeopardy"||completedSource==="jeopardy_board_mystery"))resolveScoreboardEventPlayerTurn(state.currentPlayerId,completedTeamIndex);
    const rotationKey=teamKey(completedTeamIndex),completedPlayer=state.currentPlayerId;
    if(completedSource==="jeopardy"&&completedPlayer)advanceBombCycleForPlayer(completedPlayer);
    if(completedPlayer)state.birthdayRound.rotationPlayers[rotationKey]?.add(completedPlayer);
    if(state.mode==="jeopardy"&&completedPlayer&&["jeopardy","jeopardy_board_mystery","jeopardy_special"].includes(completedSource)){
      const playerCursesForTurn=state.activeCurses.filter(c=>c.targetPlayer===completedPlayer);
      playerCursesForTurn.forEach(c=>{c.turnsElapsed=(Number(c.turnsElapsed)||0)+1;});
      const turnExpired=playerCursesForTurn.filter(c=>c.turnsElapsed>=15);
      turnExpired.forEach(c=>{c.breakReason="15 of their turns completed";});
      if(turnExpired.length)announceCurseBreaks(completedPlayer,turnExpired);
    }
    const completedTeam=state.teams[completedTeamIndex];
    if(completedTeam?.playerIds.length&&state.birthdayRound.rotationPlayers[rotationKey]?.size>=completedTeam.playerIds.length){
      state.birthdayRound.rotationPlayers[rotationKey].clear();state.birthdayRound.rotationUsage[rotationKey]=0;state.birthdayRound.rotationMax[rotationKey]=Math.random()<.5?1:2;state.birthdayRound.playerIndex[rotationKey]=0;
      addHistory("Player rotation reset",`${completedTeam.name}: Birthday-question allowance ${state.birthdayRound.rotationMax[rotationKey]}`);
    }else if(completedTeam?.playerIds.length){
      state.birthdayRound.playerIndex[rotationKey]=(state.birthdayRound.playerIndex[rotationKey]+1)%completedTeam.playerIds.length;
    }
    // Skip empty teams so equal event quotas cannot stall on an unassigned team.
    let nextTeamIndex=state.currentTeamIndex;
    for(let checked=0;checked<state.teams.length;checked++){
      nextTeamIndex=(nextTeamIndex+1)%state.teams.length;
      if(state.teams[nextTeamIndex]?.playerIds.length)break;
    }
    state.currentTeamIndex=nextTeamIndex;state.currentPlayerId=choosePlayerForTeam(state.currentTeamIndex);state.currentAnsweringPlayerId=state.currentPlayerId;
    state.jeopardyTurnSerial++;
    state.questionOwnerTeamIndex=null;
  }

  function resetForNewGame() {
    stopTimer(); state.gameStarted = false; state.currentQuestion = null; state.currentSource = null; state.currentEvent = null; state.currentEventTriggerChance = BASE_EVENT_CHANCE;
    state.currentEventValue = 0; state.lastMysteryEvent = null; state.usedQuestionIds.clear(); state.usedBirthdayQuestionIds.clear(); state.normalAnswered = 0; state.currentTeamIndex = 0; state.questionOwnerTeamIndex = null; state.eventTriggeredTeams.clear(); state.currentPlayerId = null; state.currentAnsweringPlayerId = null;
    state.answerLocked = false; state.resolutionComplete = false; state.stealAvailable = false; state.hintUsedThisQuestion = false; state.hintUsesThisQuestion = 0; state.stealTeamIndex = null; state.wager = {active:false,locked:false,amount:0}; state.history = [];
    state.hintPenaltyChance = {}; state.hintSafeCounts = {}; state.hintEscalationApplied = {}; state.playerStats = {}; state.activeCurses = []; state.selectedCursePlayerId = null; state.penaltyActive = false; state.penaltySequence = null;
    state.jeopardyTurnSerial = 0; state.questionSelectingPlayerId = null; state.questionOpening=false;
    state.representative = { category:null, questionIndex:0, winnings:0, safeWinnings:0, usedCategories:new Set(), runEnded:false, lives:3, maxLives:3, baseReviveAvailable:true, baseReviveUsed:false, lifelines:{fiftyFifty:"available",callAudience:"available"}, selectedLifeline:null, audienceUsed:false };
    state.timer = {id:null,remaining:0,running:false,paused:false,mode:null,expired:false};
    state.birthdayRound = {subIndex:0,values:[],correctCount:0,correctIndices:new Set(),streaks:{},rotationUsage:{},rotationMax:{},rotationPlayers:{},playerOrder:{},playerIndex:{}};
    state.birthday = {name:"",active:false,completed:false,mode:state.settings.birthdayQuestionMode||"bundle",totalQuestions:0,correctCount:0};
    state.scoreboardEvent = createScoreboardEventState();
    for (const t of state.teams) t.score = 0;
  }

  function openSetup(mode) {
    state.mode = mode; if (els.setupMode) els.setupMode.textContent = mode === "jeopardy" ? "JEOPARDY SETUP" : "WHO WANTS TO BE A MILLIONAIRE SETUP";
    renderSetupSettings(); renderTeamLists(); showScreen(screens.setup); els.playerName?.focus();
  }

  function addPlayer(){
    const name=els.playerName.value.trim(),age=els.playerAge.value,teamId=els.playerTeam.value||null;if(!name)return toast("Enter a player name.");if(!age)return toast("Choose an age group.");if(state.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast("That player name is already used.");
    const p={id:`player-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,name,ageGroup:age,teamId};state.players.push(p);if(teamId)state.teams.find(t=>t.id===teamId)?.playerIds.push(p.id);state.selectedSetupPlayerId=p.id;els.playerName.value="";els.playerAge.value="";renderTeamLists();els.playerName.focus();
  }
  function setTeamCount(count) {
    count = clamp(Number(count) || 2, 2, 6);
    while (state.teams.length < count) {
      const i = state.teams.length; state.teams.push({id:`team-${i+1}`,name:defaultTeamName(i),playerIds:[],score:0});
    }
    while (state.teams.length > count) {
      const removed = state.teams.pop();
      for (const id of removed.playerIds) { const p = player(id); if (p) p.teamId = null; }
    }
    if (els.teamCount) els.teamCount.value = String(count);
    renderSetupSettings(); renderTeamLists();
  }

  function assignPlayer(id,teamId){const p=player(id);if(!p)return;state.teams.forEach(t=>t.playerIds=t.playerIds.filter(x=>x!==id));p.teamId=teamId||null;if(teamId)state.teams.find(t=>t.id===teamId)?.playerIds.push(id);state.selectedSetupPlayerId=id;renderTeamLists();}
  function renderSetupSettings() {
    if (els.questionLimit) els.questionLimit.value = String(state.settings.normalQuestionLimit);
    if (els.birthdayName) { els.birthdayName.value = state.birthday.name || ""; els.birthdayName.closest("label")?.classList.toggle("hidden", state.mode !== "jeopardy"); }
    if (els.birthdayQuestionMode) { els.birthdayQuestionMode.value = state.settings.birthdayQuestionMode || "bundle"; els.birthdayQuestionMode.closest("label")?.classList.toggle("hidden", state.mode !== "jeopardy"); }
    if (els.winCondition) {
      [...els.winCondition.options].forEach(o => { if (o.value === "questions_and_birthday" || o.value === "questions_or_birthday") o.hidden = !hasBirthdayQuestions(); });
      if (!hasBirthdayQuestions() && (state.settings.winCondition === "questions_and_birthday" || state.settings.winCondition === "questions_or_birthday")) state.settings.winCondition = "questions_only";
      els.winCondition.value = state.settings.winCondition;
    }
    if (els.targetScore) els.targetScore.value = String(state.settings.targetScore);
    els.targetScore?.closest("label")?.classList.toggle("hidden", state.settings.winCondition !== "target_score");
    renderValueRanges(); updatePlayerTeamOptions();
  }

  function syncSettings() {
    if (els.questionLimit) state.settings.normalQuestionLimit = clamp(parseInt(els.questionLimit.value,10) || 40,1,200);
    if (els.winCondition) state.settings.winCondition = els.winCondition.value;
    if (els.targetScore) state.settings.targetScore = clamp(parseInt(els.targetScore.value,10) || 10000,100,1000000);
    state.birthday.name = String(els.birthdayName?.value || "").trim().slice(0,32);
    state.settings.birthdayQuestionMode = els.birthdayQuestionMode?.value === "individual" ? "individual" : "bundle";
  }

  function renderValueRanges(){if(!els.valueRangeBody)return;els.valueRangeBody.innerHTML=NORMAL_VALUES.map(v=>{const [a,b]=state.settings.valueRanges[v]||[2,2];return `<tr><th>${formatScore(v)}</th><td><input class="range-input value-min" data-value="${v}" type="number" min="0" max="8" value="${a}"></td><td><input class="range-input value-max" data-value="${v}" type="number" min="0" max="8" value="${b}"></td><td><span class="range-preview">${a===b?a:`${a}–${b}`} per category</span></td></tr>`;}).join("");}
  function syncValueRanges(){document.querySelectorAll(".range-input").forEach(i=>{const v=Number(i.dataset.value),minEl=document.querySelector(`.value-min[data-value="${v}"]`),maxEl=document.querySelector(`.value-max[data-value="${v}"]`);let a=clamp(parseInt(minEl.value,10)||0,0,8),b=clamp(parseInt(maxEl.value,10)||0,0,8);if(a>b)[a,b]=[b,a];state.settings.valueRanges[v]=[a,b];});renderValueRanges();}
  function renderTeamLists() {
    if (!els.playerCount || !els.teamsContainer || !els.unassigned) return;
    els.playerCount.textContent = String(state.players.length); if (els.teamCount) els.teamCount.value = String(state.teams.length);
    els.unassigned.innerHTML = "";
    const unassigned = state.players.filter(p => !p.teamId);
    if (!unassigned.length) els.unassigned.innerHTML = '<div class="empty-state">No unassigned players.</div>';
    unassigned.forEach(p => els.unassigned.appendChild(playerChip(p)));
    els.teamsContainer.innerHTML = "";
    state.teams.forEach((t,i) => {
      const panel = document.createElement("section"); panel.className = `team-panel ${state.selectedSetupPlayerId && t.playerIds.includes(state.selectedSetupPlayerId) ? "team-targeted" : ""}`; panel.dataset.teamId=t.id;
      panel.innerHTML = `<div class="panel-title"><input class="team-name-input" data-team-name="${t.id}" value="${escapeHtml(t.name)}" maxlength="24"><span class="team-number">TEAM ${i+1}</span><span class="badge">${t.playerIds.length}</span></div><div class="team-player-list" data-team-zone="${t.id}"></div>`;
      const list=panel.querySelector("[data-team-zone]");
      if(!t.playerIds.length) list.innerHTML='<div class="drop-hint">No players yet. Select a player and press the team number.</div>';
      t.playerIds.map(player).filter(Boolean).forEach(p=>list.appendChild(playerChip(p)));
      els.teamsContainer.appendChild(panel);
    });
    updatePlayerTeamOptions();
    const selected=player(state.selectedSetupPlayerId); if(selected&&els.playerTeam) els.playerTeam.value=selected.teamId||"";
    document.querySelectorAll("[data-team-name]").forEach(input=>input.addEventListener("input",()=>{const t=state.teams.find(x=>x.id===input.dataset.teamName);if(t){t.name=input.value||defaultTeamName(state.teams.indexOf(t));updatePlayerTeamOptions();}}));
    document.querySelectorAll("[data-team-zone]").forEach(zone=>{zone.ondragover=e=>e.preventDefault();zone.ondrop=e=>{e.preventDefault();assignPlayer(e.dataTransfer.getData("text/plain"),zone.dataset.teamZone);};});
  }

  function updatePlayerTeamOptions() {
    if (!els.playerTeam) return;
    const current = els.playerTeam.value;
    els.playerTeam.innerHTML = '<option value="">Unassigned</option>' + state.teams.map((t,i)=>`<option value="${t.id}">${escapeHtml(teamDisplay(i))}</option>`).join("");
    const selected=player(state.selectedSetupPlayerId); els.playerTeam.value=selected?.teamId || current || "";
  }

  function playerChip(p){const d=document.createElement("div");d.className=`player-chip ${state.selectedSetupPlayerId===p.id?"selected": ""}`;d.draggable=true;d.dataset.id=p.id;d.innerHTML=`<strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(p.ageGroup)}</span><small>${p.teamId?escapeHtml(state.teams.find(t=>t.id===p.teamId)?.name||""):"Unassigned"}</small>`;d.onclick=()=>{state.selectedSetupPlayerId=p.id;renderTeamLists();toast(`${p.name} selected. Press 1–${state.teams.length} to assign.`);};d.ondragstart=e=>e.dataTransfer.setData("text/plain",p.id);return d;}

  function startGame() {
    syncSettings(); syncValueRanges();
    const valid = state.teams.filter(t => t.playerIds.length);
    if (state.players.length < 2) return toast("Add at least two players.");
    if (valid.length < 2) return toast("At least two teams need a player each.");
    state.gameStarted = true; state.currentTeamIndex=Math.max(0,state.teams.findIndex(team=>team.playerIds.length>0)); state.questionOwnerTeamIndex=null; state.currentPlayerId=null; state.currentAnsweringPlayerId=null;
    state.birthday.active=false;state.birthday.completed=false;state.birthday.mode=state.settings.birthdayQuestionMode||"bundle";state.birthday.totalQuestions=state.birthdayQuestions.length;state.birthday.correctCount=0;
    initializeBoardPools();
    for (const t of state.teams) { const k=t.id; state.birthdayRound.rotationUsage[k]=0; state.birthdayRound.rotationMax[k]=Math.random()<.5?1:2; state.birthdayRound.rotationPlayers[k]=new Set(); state.birthdayRound.playerOrder[k]=shuffle(t.playerIds); state.birthdayRound.playerIndex[k]=0; state.hintPenaltyChance[k]=HINT_BASE_PENALTY_CHANCE; state.hintSafeCounts[k]=0; state.hintEscalationApplied[k]=false; }
    state.currentPlayerId=choosePlayerForTeam(state.currentTeamIndex); state.currentAnsweringPlayerId=state.currentPlayerId; state.eventChance=BASE_EVENT_CHANCE; state.pendingMysteryUnlockPopup=null; state.mysteryUnlockChance=MYSTERY_UNLOCK_BASE_CHANCE; state.lastMysteryEvent=null; state.unlockedSpecialQuestionIds.clear();
    state.jeopardyTurnSerial=1;
    state.scoreboardEvent=createScoreboardEventState();
    for (const p of state.players) state.playerStats[p.id]={attempts:0,correct:0,gained:0,lost:0,hints:0,fiftyFifty:0,penaltiesTriggered:0};
    addHistory("Game started",`${state.mode} • ${state.teams.length} teams • ${state.settings.normalQuestionLimit} normal questions`);
    if(state.mode==="jeopardy"){renderJeopardy();showScreen(screens.jeopardy);}else{renderRepresentativeMode();showScreen(screens.categories);}
  }

  function remainingScoreboardTeamTurns(){
    const s=state.scoreboardEvent;
    if(!s?.active)return 0;
    return (s.teamIds||[]).reduce((total,id)=>total+Math.max(0,Number(s.turnsPerTeam||0)-Number(s.teamTurnCounts?.[id]||0)),0);
  }
  function validateScoreboardEventBoardSafety(){
    const s=state.scoreboardEvent;
    if(!s?.active)return true;
    const type=s.event?.effect?.type;
    const required=remainingScoreboardTeamTurns();
    if(type==="category_isolation"&&remainingCategoryQuestionCount(s.isolatedCategory)<required){
      endScoreboardEvent("category-lock safety check: the isolated category no longer has enough clues; all categories restored");
      return false;
    }
    if(type==="high_tiers_only"&&remainingHighTierQuestionCount()<required){
      endScoreboardEvent("high-tier safety check: not enough high-value clues remain; all tiers restored");
      return false;
    }
    return true;
  }

  function isJeopardyQuestionSource(source=state.currentSource){
    return source==="jeopardy"||source==="jeopardy_special"||source==="jeopardy_board_mystery";
  }
  function playerCurses(playerId){
    return state.activeCurses.filter(c=>c.targetPlayer===playerId);
  }
  function hasCurse(playerId,curseId){
    return !!playerId&&state.activeCurses.some(c=>c.targetPlayer===playerId&&c.curseId===curseId);
  }
  function curseStackLimit(curseId){
    if(curseId==="bomb")return Infinity;
    if(curseId==="half-time")return 2;
    return 1;
  }
  function curseStackCount(playerId,curseId){
    return playerCurses(playerId).filter(c=>c.curseId===curseId).length;
  }
  function canReceiveCurse(playerId,curseId){
    return curseStackCount(playerId,curseId)<curseStackLimit(curseId);
  }
  function findCurse(playerId,curseId){
    return state.activeCurses.find(c=>c.targetPlayer===playerId&&c.curseId===curseId)||null;
  }
  function currentQuestionPlayerId(){
    return state.currentAnsweringPlayerId||state.currentPlayerId||state.questionSelectingPlayerId;
  }
  function applyHalfTimeDuration(seconds,playerId=currentQuestionPlayerId()){
    const base=Math.max(0,Math.ceil(Number(seconds)||0));
    const stacks=Math.min(2,curseStackCount(playerId,"half-time"));
    return stacks?Math.max(1,Math.floor(base/(2**stacks))):base;
  }
  function answerButtonForQuestionIndex(questionIndex){
    return [...(els.answerGrid?.children||[])].find(button=>Number(button.dataset.index)===Number(questionIndex))||null;
  }
  function curseBaseQuestionValue(question=state.currentQuestion){
    return Math.max(0,Number(question?.boardBaseValue)||Number(question?.originalScore)||Number(question?.score)||0);
  }
  function createBombCells(){
    const candidates=[];
    for(const category of categories())for(const value of NORMAL_VALUES){
      if(remainingBoardCount(category,value)>0)candidates.push(`${category}::${value}`);
    }
    return shuffle(candidates).slice(0,Math.min(6,candidates.length));
  }
  function playerBombCells(playerId){
    return new Set(playerCurses(playerId).filter(c=>c.curseId==="bomb").flatMap(c=>Array.isArray(c.bombCells)?c.bombCells:[]));
  }
  function advanceBombCycleForPlayer(playerId){
    for(const curse of playerCurses(playerId).filter(c=>c.curseId==="bomb")){
      curse.bombTurnsSinceShuffle=(Number(curse.bombTurnsSinceShuffle)||0)+1;
      if(curse.bombTurnsSinceShuffle>=2){
        curse.bombCells=createBombCells();
        curse.bombTurnsSinceShuffle=0;
        addHistory("Bomb locations shuffled",`${player(playerId)?.name||"Player"}: six board locations randomized again`);
      }
    }
  }
  function clearCurseLetterInterval(){
    if(state.curseLetterInterval!==null){window.clearInterval(state.curseLetterInterval);state.curseLetterInterval=null;}
    document.querySelectorAll(".curse-letter-warning").forEach(node=>node.remove());
  }
  function weightedLetterRemoval(root){
    if(!root?.isConnected)return false;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        if(!node.nodeValue||!/[\p{L}\p{N}]/u.test(node.nodeValue))return NodeFilter.FILTER_REJECT;
        const parent=node.parentElement;
        if(parent?.closest("mjx-container,.answer-letter,script,style,[aria-hidden='true']"))return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const candidates=[];
    let node;
    while((node=walker.nextNode())){
      const value=node.nodeValue;
      for(let index=0;index<value.length;index++){
        const char=value[index];
        if(!/[\p{L}\p{N}]/u.test(char))continue;
        const wordStarter=index===0||!/[\p{L}\p{N}]/u.test(value[index-1]);
        const earlyBonus=1.8*(1-index/Math.max(1,value.length));
        const weight=(wordStarter?5:1)+earlyBonus;
        candidates.push({node,index,weight});
      }
    }
    if(!candidates.length)return false;
    const total=candidates.reduce((sum,item)=>sum+item.weight,0);
    let roll=Math.random()*total,chosen=candidates[candidates.length-1];
    for(const item of candidates){roll-=item.weight;if(roll<=0){chosen=item;break;}}
    const value=chosen.node.nodeValue;
    chosen.node.nodeValue=value.slice(0,chosen.index)+value.slice(chosen.index+1);
    return true;
  }
  function applyQuestionCursePresentation(){
    clearCurseLetterInterval();
    const playerId=currentQuestionPlayerId();
    if(!els.questionText||!els.answerGrid)return;
    const eligible=isJeopardyQuestionSource();
    const fadeQuestion=eligible&&hasCurse(playerId,"fading-question");
    const fadeAnswers=eligible&&hasCurse(playerId,"fading-answers");
    if(!fadeQuestion&&!fadeAnswers)return;
    const labels=[];
    if(fadeQuestion)labels.push("QUESTION TEXT");
    if(fadeAnswers)labels.push("ANSWER TEXT");
    const warning=document.createElement("div");
    warning.className="curse-letter-warning";
    warning.innerHTML=`<span aria-hidden="true">⌫</span><strong>${labels.join(" + ")} DISAPPEARING</strong><small>One letter every 1.5 seconds • beginning letters are more likely to vanish</small>`;
    els.questionText.parentElement?.insertBefore(warning,els.questionText);
    state.curseLetterInterval=window.setInterval(()=>{
      if(state.answerLocked||!isJeopardyQuestionSource())return clearCurseLetterInterval();
      let changed=false;
      if(fadeQuestion)changed=weightedLetterRemoval(els.questionText)||changed;
      if(fadeAnswers){
        els.answerGrid.querySelectorAll(".answer-math-content").forEach(answerText=>{
          changed=weightedLetterRemoval(answerText)||changed;
        });
      }
      if(!changed)clearCurseLetterInterval();
    },1500);
  }
  function announceCurseBreaks(playerId,expired){
    if(!expired.length)return;
    state.activeCurses=state.activeCurses.filter(c=>!expired.includes(c));
    const playerName=player(playerId)?.name||"Player";
    const names=expired.map(c=>state.curses.find(d=>d.id===c.curseId)?.name||c.curseId);
    const reasons=[...new Set(expired.map(c=>c.breakReason||"break condition met"))];
    expired.forEach(c=>addHistory("Curse broken",`${playerName}: ${state.curses.find(d=>d.id===c.curseId)?.name||c.curseId} • ${c.breakReason||reasons.join("; ")}`));
    renderCurseLists();
    toast(`✦ CURSE BROKEN — ${playerName}: ${names.join(", ")} (${reasons.join("; ")}).`,"curse-broken");
    audioCurseBreakCue();
  }
  function recordCurseAnswer(playerId,correct){
    if(!playerId||!isJeopardyQuestionSource())return;
    const expired=[];
    for(const curse of state.activeCurses){
      if(curse.targetPlayer!==playerId)continue;
      curse.correctCount=Number(curse.correctCount)||0;
      curse.consecutiveCorrect=Number(curse.consecutiveCorrect)||0;
      if(correct){curse.correctCount++;curse.consecutiveCorrect++;}
      else curse.consecutiveCorrect=0;
      if(curse.correctCount>=8)curse.breakReason="8 correct answers";
      else if(curse.consecutiveCorrect>=4)curse.breakReason="4 correct answers in a row";
      else continue;
      expired.push(curse);
    }
    if(expired.length)announceCurseBreaks(playerId,expired);
  }
  function applyCurseToPlayer(curseDefinition,targetPlayer,teamOverride=null,batchId=null){
    if(!canReceiveCurse(targetPlayer.id,curseDefinition.id))return findCurse(targetPlayer.id,curseDefinition.id);
    const targetTeam=state.teams.find(t=>t.playerIds.includes(targetPlayer.id))||teamOverride;
    const active={
      curseId:curseDefinition.id,targetPlayer:targetPlayer.id,teamId:targetTeam?.id||null,
      displayText:`${targetPlayer.name}: ${curseDefinition.name}`,
      correctCount:0,consecutiveCorrect:0,turnsElapsed:0,failedAttempts:0,virusLastTurnSerial:null,
      possessionFailedAttempts:0,possessionQuestionId:null,bombCells:curseDefinition.id==="bomb"?createBombCells():[],
      bombTurnsSinceShuffle:0,batchId
    };
    state.activeCurses.push(active);
    addHistory("Curse applied",active.displayText);
    if(isJeopardyQuestionSource()&&!state.answerLocked&&currentQuestionPlayerId()===targetPlayer.id){
      if(curseDefinition.id==="half-time"&&state.timer.running&&state.timer.remaining>1){
        state.timer.remaining=Math.max(1,Math.floor(state.timer.remaining/2));
        renderQuestionTimer();
      }
      applyQuestionCursePresentation(state.timer.remaining);
    }
    return active;
  }
  function animateCurseCursor(targetElement,{activate=false,label="↗",duration=1500}={}){
    if(!targetElement?.isConnected)return;
    const rect=targetElement.getBoundingClientRect();
    const marker=document.createElement("div");
    marker.className="curse-cursor-marker";
    marker.textContent=label;
    marker.setAttribute("aria-hidden","true");
    const startX=Math.max(12,Math.min(window.innerWidth-36,window.innerWidth*0.14));
    const startY=Math.max(12,Math.min(window.innerHeight-36,window.innerHeight*0.78));
    marker.style.left=`${startX}px`;marker.style.top=`${startY}px`;
    document.body.appendChild(marker);
    requestAnimationFrame(()=>{
      marker.style.transition=`left ${duration}ms cubic-bezier(.2,.75,.2,1), top ${duration}ms cubic-bezier(.2,.75,.2,1), opacity 300ms ease`;
      marker.style.left=`${rect.left+rect.width/2-12}px`;
      marker.style.top=`${rect.top+rect.height/2-12}px`;
    });
    window.setTimeout(()=>{
      marker.classList.add("arrived");
      if(activate&&!state.answerLocked&&targetElement.isConnected&&!targetElement.disabled)targetElement.click();
      window.setTimeout(()=>marker.remove(),350);
    },duration);
  }
  function checkVirusOnPlayerTurn(){
    if(state.mode!=="jeopardy"||!state.currentPlayerId)return;
    const targetButtons=[...(els.jeopardyBoard?.querySelectorAll(".board-cell:not(:disabled)")||[])];
    if(!targetButtons.length)return;
    for(const curse of playerCurses(state.currentPlayerId).filter(c=>c.curseId==="virus")){
      if(curse.virusLastTurnSerial===state.jeopardyTurnSerial)continue;
      curse.virusLastTurnSerial=state.jeopardyTurnSerial;
      const chance=Math.min(1,0.25+0.02*(Number(curse.failedAttempts)||0));
      if(Math.random()<chance){
        const target=randomItem(targetButtons);
        addHistory("Virus triggered",`${player(state.currentPlayerId)?.name||"Player"}: cursor drawn toward a random board clue • ${Math.round(chance*100)}%`);
        toast("VIRUS: the cursor is being pulled toward a random question.");
        animateCurseCursor(target,{activate:false,label:"☣",duration:1900});
      }else{
        curse.failedAttempts=(Number(curse.failedAttempts)||0)+1;
        addHistory("Virus resisted",`${player(state.currentPlayerId)?.name||"Player"}: ${Math.round(chance*100)}% failed; next turn +2 percentage points`);
      }
    }
  }
  function checkPossessedCursorSecond(){
    if(!isJeopardyQuestionSource()||state.answerLocked||state.penaltyActive)return;
    const playerId=currentQuestionPlayerId();
    const candidates=[...(els.answerGrid?.querySelectorAll(".answer-button:not(:disabled)")||[])];
    if(!candidates.length)return;
    for(const curse of playerCurses(playerId).filter(c=>c.curseId==="possessed-cursor")){
      if(curse.possessionQuestionId===String(state.currentQuestion?.id))continue;
      const chance=Math.min(1,0.02+0.0033*(Number(curse.possessionFailedAttempts)||0));
      if(Math.random()<chance){
        const target=randomItem(candidates);
        curse.possessionQuestionId=String(state.currentQuestion?.id);
        state.timer.paused=true;syncCountdownSfx();
        addHistory("Possessed Cursor triggered",`${player(playerId)?.name||"Player"}: random answer selected • ${chance*100>=100?100:chance*100}% chance`);
        toast("POSSESSED CURSOR: an answer is being selected automatically.");
        animateCurseCursor(target,{activate:true,label:"☠",duration:850});
        return;
      }
      curse.possessionFailedAttempts=(Number(curse.possessionFailedAttempts)||0)+1;
      addHistory("Possessed Cursor resisted",`${player(playerId)?.name||"Player"}: next second +0.33 percentage points`);
    }
  }
  function isBoardValueSelectable(category,value){
    if(remainingBoardCount(category,value)<=0)return false;
    const event=state.scoreboardEvent;
    if(isScoreboardEventAffectingTeam(state.currentTeamIndex)){
      const type=event.event?.effect?.type;
      if(type==="high_tiers_only"&&Number(value)<1000)return false;
      if(type==="category_isolation"&&category!==event.isolatedCategory)return false;
    }
    return true;
  }
  function ensureGameplaySpinOverlay(){
    let overlay=document.getElementById("gameplay-spin-overlay");
    if(!overlay){
      overlay=document.createElement("div");overlay.id="gameplay-spin-overlay";overlay.className="overlay hidden";overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");
      overlay.innerHTML=`<div class="gameplay-spin-card"><span class="eyebrow" id="gameplay-spin-eyebrow">GAMEPLAY CURSE</span><h2 id="gameplay-spin-title"></h2><div id="gameplay-spin-stage" class="gameplay-spin-stage"></div><p id="gameplay-spin-result" class="gameplay-spin-result" aria-live="polite"></p><button id="gameplay-spin-confirm" class="primary-button gameplay-spin-confirm hidden" type="button">Okay, continue</button></div>`;
      document.body.appendChild(overlay);
    }
    return {overlay,title:overlay.querySelector("#gameplay-spin-title"),eyebrow:overlay.querySelector("#gameplay-spin-eyebrow"),stage:overlay.querySelector("#gameplay-spin-stage"),result:overlay.querySelector("#gameplay-spin-result"),confirm:overlay.querySelector("#gameplay-spin-confirm")};
  }
  function waitForAnimation(ms){return new Promise(resolve=>window.setTimeout(resolve,ms));}
  function waitForSpinConfirmation(ui){
    ui.confirm.textContent="Okay, continue";
    ui.confirm.disabled=false;
    ui.confirm.classList.remove("hidden");
    ui.confirm.focus();
    return new Promise(resolve=>ui.confirm.addEventListener("click",()=>{
      ui.confirm.classList.add("hidden");
      ui.confirm.blur();
      resolve();
    },{once:true}));
  }
  async function animateCoinFlip(heads,originalValue,selectedValue,direction){
    const ui=ensureGameplaySpinOverlay();
    ui.eyebrow.textContent="COIN FLIP CURSE";ui.title.textContent="The coin decides your clue";ui.result.textContent="";ui.confirm.classList.add("hidden");
    const face=heads?"HEADS":"TAILS";
    const destination=direction==="same"?"ORIGINAL TIER":direction==="higher"?"ABOVE THE ORIGINAL":"BELOW THE ORIGINAL";
    ui.stage.innerHTML=`<div class="coin-flip-scene"><div class="coin-disc" id="gameplay-coin-disc"><span>${face}</span></div><div class="coin-outcome-route"><div><small>ORIGINAL</small><strong>${formatScore(originalValue)}</strong></div><span class="coin-route-arrow">→</span><div><small>${destination}</small><strong>${formatScore(selectedValue)}</strong></div></div></div>`;
    const coin=ui.stage.querySelector("#gameplay-coin-disc");
    coin.style.setProperty("--coin-final-rotation",heads?"1440deg":"1620deg");
    ui.overlay.classList.remove("hidden");
    requestAnimationFrame(()=>coin.classList.add("spinning"));
    audioCoinFlipCue();
    await waitForAnimation(1800);coin.classList.add("revealed");if(!heads)coin.querySelector("span").style.transform="rotateY(180deg)";
    ui.result.textContent=heads?`HEADS — keep ${formatScore(originalValue)}.`:direction==="same"?`TAILS — no other tier was available, so ${formatScore(originalValue)} stays.`:`TAILS — moved ${direction} to ${formatScore(selectedValue)}.`;
    await waitForSpinConfirmation(ui);ui.overlay.classList.add("hidden");
  }
  async function animateValueRoulette(correct,outcomeIndex,labels,fullOutcome){
    const ui=ensureGameplaySpinOverlay();
    ui.eyebrow.textContent="VALUE ROULETTE CURSE";ui.title.textContent=correct?"Spin for your reward":"Spin to determine the score change";ui.result.textContent="";ui.confirm.classList.add("hidden");
    const entries=labels.map((label,index)=>({value:index,name:label,weight:1}));
    const wheel=buildWheel(entries,outcomeIndex,"VALUE");
    ui.stage.replaceChildren(wheel.wrap);ui.overlay.classList.remove("hidden");
    const segment=360/entries.length,pad=Math.min(8,segment*.12),targetAngle=outcomeIndex*segment+pad+Math.random()*Math.max(1,segment-pad*2);
    const rotation=7*360+(360-targetAngle);
    wheel.canvas.style.transform="rotate(0deg)";wheel.canvas.offsetHeight;wheel.canvas.style.transition="transform 3.4s cubic-bezier(.08,.72,.15,1)";
    startWheelSpinAudio(3400);wheel.canvas.style.transform=`rotate(${rotation}deg)`;
    await waitForAnimation(3500);stopWheelSpinAudio(true);
    ui.result.textContent=`LANDED ON: ${fullOutcome}`;
    await waitForSpinConfirmation(ui);ui.overlay.classList.add("hidden");
  }

  async function resolveCoinFlipTier(category,requestedValue,playerId){
    if(!hasCurse(playerId,"coin-flip"))return requestedValue;
    const heads=Math.random()<0.5;
    let selected=requestedValue;
    let direction="same";
    if(!heads){
      direction=randomItem(["higher","lower"]);
      const availableInDirection=dir=>NORMAL_VALUES.filter(value=>dir==="higher"?value>requestedValue:value<requestedValue).filter(value=>isBoardValueSelectable(category,value));
      let candidates=availableInDirection(direction);
      if(!candidates.length){direction=direction==="higher"?"lower":"higher";candidates=availableInDirection(direction);}
      if(candidates.length)selected=direction==="higher"?candidates[0]:candidates[candidates.length-1];
      else direction="same";
    }
    await animateCoinFlip(heads,requestedValue,selected,direction);
    addHistory("Coin Flip",`${player(playerId)?.name||"Player"}: ${heads?"HEADS • ORIGINAL":"TAILS • "+(direction==="same"?"NO ALTERNATE TIER":""+direction.toUpperCase())} • ${category} ${formatScore(requestedValue)} → ${formatScore(selected)}`);
    return selected;
  }
  function applyBombPenaltyIfSelected(category,value,questionValue=null,playerId=state.currentPlayerId,teamIndex=state.currentTeamIndex){
    const key=`${category}::${Number(value)}`;
    // A bomb is triggered by selecting its marked board cell, not by whichever
    // player/team happens to be current after asynchronous clue routing.
    const hasSelectedBomb=playerCurses(playerId).some(c=>c.curseId==="bomb"&&(c.bombCells||[]).includes(key));
    if(!hasSelectedBomb)return false;
    const originalValue=Math.max(0,Number(questionValue)||Number(value)||0);
    const loss=Math.max(1,Math.round(originalValue/4));
    applyScoreDelta(teamIndex,-loss,"Bomb clue penalty");
    if(playerId&&state.playerStats[playerId])state.playerStats[playerId].lost+=loss;
    addHistory("Bomb clue selected",`${player(playerId)?.name||"Player"}: ${category} ${formatScore(originalValue)} original value • -${formatScore(loss)} immediately`);
    toast(`BOMB: ${formatScore(loss)} deducted for selecting this clue.`);
    renderAll();
    return true;
  }

  function renderJeopardy() {
    validateScoreboardEventBoardSafety();
    renderJeopardyTopScores();
    renderScoreboard(els.jeopardyScoreboard); renderEffects(els.jeopardyEffects); renderCurseList(els.jeopardyCurses); renderLeaderboard(els.jeopardyLeaderboard); renderHistory(els.jeopardyHistory); renderTurnBanner();
    if(els.jeopardyProgress){
      const value=`${state.normalAnswered}/${state.settings.normalQuestionLimit}`;
      els.jeopardyProgress.innerHTML=`<span>${state.birthday.name && state.normalAnswered>=state.settings.normalQuestionLimit ? "FINAL CHALLENGE" : "QUESTIONS"}</span><strong>${state.birthday.name && state.normalAnswered>=state.settings.normalQuestionLimit ? "BIRTHDAY FINALE" : value}</strong>`;
    }
    els.jeopardyBoard.innerHTML="";
    const complete=gameComplete();
    const birthdayReady=!!state.birthday.name && state.normalAnswered>=state.settings.normalQuestionLimit && !state.birthday.completed;
    const specialStack=document.querySelector(".board-special-stack");
    if(birthdayReady){
      els.jeopardyBoard.style.gridTemplateColumns="minmax(0,1fr)";
      if(specialStack)specialStack.classList.add("hidden");
      els.jeopardyBoard.classList.add("birthday-final-board");
      const selectedMode=state.settings.birthdayQuestionMode==="individual"?"individual":"bundle";
      const formatLabel=selectedMode==="bundle"?"3-QUESTION BUNDLE":"INDIVIDUAL QUESTIONS";
      const remaining=birthdayQuestionsRemaining();
      const column=document.createElement("div");column.className="board-column birthday-final-column";
      const heading=document.createElement("div");heading.className="board-category";
      heading.innerHTML=`<span>BIRTHDAY BOY</span><small>${escapeHtml(state.birthday.name)}</small>`;
      const choice=document.createElement("button");choice.type="button";choice.className="board-cell birthday-final-tile";
      choice.disabled=remaining===0;
      choice.innerHTML=`<strong>${formatScore(BIRTHDAY_QUESTION_VALUE)}</strong><span>${remaining} QUESTIONS LEFT</span><small>${formatLabel} • RANDOMIZED</small>`;
      choice.setAttribute("aria-label",`Birthday Boy, ${remaining} questions left, fixed value ${BIRTHDAY_QUESTION_VALUE}`);
      choice.addEventListener("click",startBirthdayFinaleSelection);
      column.append(heading,choice);els.jeopardyBoard.appendChild(column);
    }else{
      if(specialStack)specialStack.classList.remove("hidden");
      els.jeopardyBoard.classList.remove("birthday-final-board");
      const boardEvent=state.scoreboardEvent;
      const teamHasExposure=isScoreboardEventAffectingTeam(state.currentTeamIndex);
      const activeType=teamHasExposure?boardEvent.event?.effect?.type:null;
      const categorySequence=(teamHasExposure&&Array.isArray(boardEvent.categoryOrder)&&boardEvent.categoryOrder.length)?boardEvent.categoryOrder:categories();
      const visibleCategories=categorySequence.filter(category=>activeType!=="category_isolation"||category===boardEvent.isolatedCategory);
      const visibleValues=activeType==="high_tiers_only"?NORMAL_VALUES.filter(value=>value>=1000):NORMAL_VALUES;
      const bombCells=playerBombCells(state.currentPlayerId);
      els.jeopardyBoard.style.gridTemplateColumns=`repeat(${Math.max(1,visibleCategories.length)},minmax(0,1fr))`;
      for(const c of visibleCategories){
        const col=document.createElement("div"); col.className=visibleValues.length===3?"board-column high-tiers-only-column":"board-column";
        const columnTitle=activeType==="category_shuffle"?"Category column and its clue pools have moved to a randomized position":activeType==="value_x"?"Category column and hidden value positions are randomized":"Category";
        col.innerHTML=`<div class="board-category" title="${columnTitle}">${escapeHtml(c)}</div>`;
        const slotValues=activeType==="value_x"&&Array.isArray(boardEvent.valueOrderMap?.[c])?boardEvent.valueOrderMap[c].filter(value=>visibleValues.includes(value)):visibleValues;
        for(const v of slotValues){
          const count=remainingBoardCount(c,v),b=document.createElement("button");
          const reservedMysteryTile=boardEvent.active&&boardEvent.eventId==="scoreboard-mystery-mix-in"&&boardEvent.mysteryTile?.category===c&&Number(boardEvent.mysteryTile?.value)===Number(v);
          // Every team sees the same normal-looking tile. Teams that have already
          // used their event allowance see its original clue instead of the Mystery clue.
          const displayedCount=count+(reservedMysteryTile?1:0);
          const shownValue=getBoardValueForEvent(v);
          b.type="button";b.className="board-cell";b.disabled=(!count&&!reservedMysteryTile)||state.normalAnswered>=state.settings.normalQuestionLimit||(state.settings.winCondition==="target_score"&&complete);
          const isBomb=bombCells.has(`${c}::${v}`);
          if(isBomb){
            b.classList.add("curse-bomb");
            b.innerHTML=activeType==="value_x"?`<strong>X</strong><span>💣 BOMB • CLUE</span>`:`<strong>${formatScore(shownValue)}</strong><span>💣 BOMB • ${displayedCount} available</span>`;
            b.title="Bomb curse: selecting this clue immediately deducts one-quarter of its original value.";
          }else if(activeType==="value_x"){
            b.innerHTML=`<strong>X</strong><span>CLUE</span>`;
            b.title="The tier and its remaining count are concealed. Category columns and value-tier positions are randomized.";
          }else{
            b.innerHTML=`<strong>${formatScore(shownValue)}</strong><span>${displayedCount} available</span>`;
          }
          b.onclick=()=>openNormalQuestion(c,v);col.appendChild(b);
        }
        els.jeopardyBoard.appendChild(col);
      }
    }
    updateSpecialQuestionButton();
  }

  function renderTurnBanner(){
    const t=team();
    const p=player(state.currentPlayerId);
    const playerName=p?.name||"Player";
    if(els.jeopardyTurn)els.jeopardyTurn.textContent=`${teamDisplay(t)} • ${playerName} • YOUR TURN`;
    if(els.repTurn)els.repTurn.textContent=`${teamDisplay(t)} • ${playerName} • TURN`;
  }

  function renderJeopardyTopScores(){
    const left=document.querySelector("#jeopardy-score-left"), right=document.querySelector("#jeopardy-score-right");
    if(!left||!right)return;
    const mid=Math.ceil(state.teams.length/2);
    const make=(indices)=>indices.map(i=>{
      const t=state.teams[i],d=document.createElement("div");
      d.className=`jeopardy-top-score ${i===state.currentTeamIndex?"active":""}`;d.dataset.teamIndex=String(i);
      const activePlayer=i===state.currentTeamIndex?player(state.currentPlayerId):null;
      d.innerHTML=`<span>${escapeHtml(teamDisplay(i))}${activePlayer?` • ${escapeHtml(activePlayer.name)}`:""}</span><strong>${formatScore(t.score)}</strong>`;
      return d;
    });
    left.replaceChildren(...make([...Array(mid).keys()]));
    right.replaceChildren(...make([...Array(state.teams.length-mid).keys()].map(i=>i+mid)));
  }

  function isScoreboardEventAffectingTeam(teamIndex=state.currentTeamIndex){
    const s=state.scoreboardEvent;
    if(!s?.active||!s.event||!s.teamIds?.length)return false;
    const teamId=state.teams[teamIndex]?.id;
    if(!teamId||!s.teamIds.includes(teamId))return false;
    return Number(s.teamTurnCounts?.[teamId]||0)<Number(s.turnsPerTeam||0);
  }
  function reservedBoardMysteryQuestionIds(){
    const s=state.scoreboardEvent;
    if(!s?.active||s.eventId!=="scoreboard-mystery-mix-in")return new Set();
    const ids=[];
    if(s.mysteryTile?.questionId)ids.push(String(s.mysteryTile.questionId));
    for(const reservation of s.mysteryQuestionQueue||[])if(reservation?.questionId)ids.push(String(reservation.questionId));
    return new Set(ids);
  }
  function updateSpecialQuestionButton(){
    const b=els.jeopardyQuestionMenu;if(!b)return;
    const blocked=gameComplete(),reservedIds=reservedBoardMysteryQuestionIds();
    const unlocked=[...state.unlockedSpecialQuestionIds].filter(id=>!reservedIds.has(String(id))&&state.specialQuestions.some(q=>String(q.id)===String(id)&&!state.usedQuestionIds.has(String(q.id))));
    b.querySelector("em")?.replaceChildren(document.createTextNode(unlocked.length?`${unlocked.length}/${state.specialQuestions.length} READY • OPEN NOW`:`${unlocked.length}/${state.specialQuestions.length} LOCKED • ${Math.round(state.mysteryUnlockChance*100)}% NEXT`));
    b.classList.toggle("has-unlocked",unlocked.length>0);
    b.disabled=blocked;
    b.title=blocked?"The game has already ended.":`Open the mystery question menu. ${unlocked.length}/${MYSTERY_QUESTION_POOL_SIZE} ready. Mystery roll after each completed normal question: ${Math.round(state.mysteryUnlockChance*100)}%.`;
  }

  function updateEndBanner(){ /* progress now lives in the dedicated board heading */ }

  function winConditionLabel(){const s=state.settings,wc=effectiveWinCondition();if(state.mode==="jeopardy"&&state.birthday.name)return "question cap + Birthday Boy finale";return wc==="target_score"?`first to ${formatScore(s.targetScore)}`:wc==="questions_only"?"question limit":wc==="questions_or_birthday"?"question limit OR Birthday questions exhausted":"question limit AND Birthday questions exhausted";}
  async function openNormalQuestion(c,v){
    if(state.questionOpening)return;
    if(state.normalAnswered>=state.settings.normalQuestionLimit)return toast("The normal question limit is complete.");
    if(gameComplete())return toast("The selected win condition has already been met.");
    const selectingPlayerId=state.currentPlayerId;
    const selectingTeamIndex=state.currentTeamIndex;
    const clickedBoardValue=Number(v);
    state.questionOpening=true;
    try{
    v=await resolveCoinFlipTier(c,clickedBoardValue,selectingPlayerId);
    // Apply Bomb before Coin Flip / Mystery routing can change the effective clue.
    // This also guarantees the penalty runs once for every deliberately selected bomb cell.
    applyBombPenaltyIfSelected(c,clickedBoardValue,null,selectingPlayerId,selectingTeamIndex);
    const scoreboardEvent=state.scoreboardEvent;
    const mysteryTile=scoreboardEvent.active&&scoreboardEvent.eventId==="scoreboard-mystery-mix-in"?scoreboardEvent.mysteryTile:null;
    if(mysteryTile&&mysteryTile.category===c&&Number(mysteryTile.value)===Number(v)){
      if(isScoreboardEventAffectingTeam(state.currentTeamIndex)){
        const mysteryQuestion=state.specialQuestions.find(question=>String(question.id)===String(mysteryTile.questionId)&&!state.usedQuestionIds.has(String(question.id)));
        if(!mysteryQuestion||!mysteryTile.replacedQuestion){
          endScoreboardEvent("the reserved Mystery Question or replaced clue was no longer available");
          renderJeopardy();
          return toast("That hidden replacement is no longer available. The original clue was restored where possible.");
        }
        const originalScore=Math.max(0,Number(mysteryQuestion.score)||0);
        const mixedQuestion={...mysteryQuestion,score:Math.round(originalScore/2),originalScore};
        state.usedQuestionIds.add(String(mysteryQuestion.id));
        // Permanently consume the normal clue that was secretly replaced.
        state.usedQuestionIds.add(String(mysteryTile.replacedQuestion.id));
        scoreboardEvent.mysteryTile=null;
        state.unlockedSpecialQuestionIds.delete(String(mysteryQuestion.id));
        addHistory("Mystery Mix-In selected",`${c} • ${formatScore(mixedQuestion.score)} reward • original value ${formatScore(originalScore)} • one regular clue replaced`);
        openQuestion(mixedQuestion,"jeopardy_board_mystery");
        return;
      }
      // A team that has already received its share gets the original normal clue.
      // The hidden replacement is moved so the remaining teams retain their chance.
      const originalQuestion=mysteryTile.replacedQuestion;
      if(!originalQuestion){endScoreboardEvent("the reserved normal clue was no longer available");renderJeopardy();return toast("The hidden replacement expired because its original clue was unavailable.");}
      state.usedQuestionIds.add(String(originalQuestion.id));
      scoreboardEvent.mysteryTile=null;
      const relocated=buildScoreboardMysteryTile(String(mysteryTile.questionId),Boolean(mysteryTile.wasUnlocked));
      if(relocated)scoreboardEvent.mysteryTile=relocated;
      else{
        if(mysteryTile.wasUnlocked&&!state.usedQuestionIds.has(String(mysteryTile.questionId)))state.unlockedSpecialQuestionIds.add(String(mysteryTile.questionId));
        endScoreboardEvent("no replacement clue remained for the teams still eligible");
      }
      addHistory("Reserved normal clue selected",`${c} • ${formatScore(Number(originalQuestion.score)||Number(v))} • Mystery Mix-In relocated for teams still eligible`);
      const baseValue=Number(originalQuestion.score)||Number(v);
      const adjustedValue=getBoardValueForEvent(baseValue,state.currentTeamIndex);
      const playableQuestion=adjustedValue===baseValue?originalQuestion:{...originalQuestion,score:adjustedValue,boardBaseValue:baseValue};
      openQuestion(playableQuestion,"jeopardy");
      return;
    }
    const q=nextBoardQuestion(c,v);
    if(!q)return toast("No questions remain in that board cell.");
    const baseValue=Number(q.score)||Number(v);
    const adjustedValue=getBoardValueForEvent(baseValue);
    const playableQuestion=adjustedValue===baseValue?q:{...q,score:adjustedValue,boardBaseValue:baseValue};
    if(adjustedValue!==baseValue)addHistory("Board value adjusted",`${c}: ${formatScore(baseValue)} → ${formatScore(adjustedValue)}`);
    openQuestion(playableQuestion,"jeopardy");
    }finally{state.questionOpening=false;}
  }

  function openSpecialQuestion(q){
    if(reservedBoardMysteryQuestionIds().has(String(q?.id)))return toast("That Mystery Question is currently reserved for the hidden board event.");
    stopTimer();
    state.currentQuestion=q;state.currentSource="jeopardy_special";state.questionOwnerTeamIndex=state.currentTeamIndex;state.currentAnsweringPlayerId=state.currentPlayerId;
    state.answerLocked=false;state.resolutionComplete=false;state.stealAvailable=false;state.stealTeamIndex=null;state.wager={active:false,locked:false,amount:0};state.currentEvent=null;state.currentEventTriggerChance=0;state.currentEventValue=Number(q.score);state.timer.expired=false;state.hintUsedThisQuestion=false;state.usedQuestionIds.add(String(q.id));
    renderQuestionShell("JEOPARDY • MYSTERY",q.category,q.score);renderNormalAnswers(q);showScreen(screens.question);startTimer(120,"special");applyQuestionCursePresentation(state.timer.remaining);
    renderEventBanner();
    addHistory("Mystery question opened",`${teamDisplay(state.questionOwnerTeamIndex)} • ${formatScore(q.score)} • ${q.category} revealed`);
  }

  function mysteryNormalRemaining(){ return Math.max(0,state.settings.normalQuestionLimit-state.normalAnswered); }
  function mysteryUnlockCandidates(){ const reserved=reservedBoardMysteryQuestionIds();return state.specialQuestions.filter(q=>!reserved.has(String(q.id))&&!state.usedQuestionIds.has(String(q.id))&&!state.unlockedSpecialQuestionIds.has(String(q.id))); }
  function applyMysteryUnlockMiss(){
    const remaining=mysteryNormalRemaining(), halfway=Math.max(1,Math.ceil(state.settings.normalQuestionLimit/2)), quarter=Math.max(1,Math.ceil(state.settings.normalQuestionLimit/4));
    let next=clamp(state.mysteryUnlockChance+MYSTERY_UNLOCK_RAMP,MYSTERY_UNLOCK_BASE_CHANCE,MYSTERY_UNLOCK_CAP);
    if(remaining<=halfway)next=Math.max(next,MYSTERY_UNLOCK_BASE_CHANCE);
    if(remaining<=quarter)next=Math.max(next,MYSTERY_QUARTER_MIN_CHANCE);
    state.mysteryUnlockChance=clamp(next,MYSTERY_UNLOCK_BASE_CHANCE,MYSTERY_UNLOCK_CAP);
  }
  function showMysteryUnlockPopup(unlockedAll=false){
    const modal=document.getElementById("mystery-unlock-modal");
    const body=document.getElementById("mystery-unlock-body");
    const remaining=[...state.unlockedSpecialQuestionIds].filter(id=>state.specialQuestions.some(q=>q.id===id&&!state.usedQuestionIds.has(q.id))).length;
    const title=unlockedAll?"ALL MYSTERY QUESTIONS UNLOCKED":"NEW MYSTERY QUESTION READY";
    if(body){
      body.innerHTML=`<div class="mystery-unlock-callout">${title}</div><strong>${remaining} mystery question${remaining===1?"":"s"} ready.</strong><span>Choose <b>MYSTERY QUESTION</b> on the board to open the unlocked question menu. The button will stay highlighted while questions are available.</span>`;
    }
    if(modal){
      modal.classList.remove("hidden");
      modal.style.display="grid";
      modal.style.zIndex="1400";
      modal.setAttribute("role","dialog");
      modal.setAttribute("aria-modal","true");
      modal.setAttribute("aria-hidden","false");
      const close=modal.querySelector("#mystery-unlock-close");
      if(close)close.textContent="Got it — back to the board";
      close?.focus();
    }else{
      toast(`MYSTERY QUESTION UNLOCKED — ${remaining} ready. Select MYSTERY QUESTION on the board.`);
      console.error("Mystery unlock modal is missing from index.html.");
    }
    audioMysteryUnlockCue();
  }
  function checkMysteryUnlock(){
    const candidates=mysteryUnlockCandidates();
    if(!candidates.length)return false;
    if(mysteryNormalRemaining()<=MYSTERY_AUTO_UNLOCK_REMAINING){
      for(const q of candidates)state.unlockedSpecialQuestionIds.add(q.id);
      state.mysteryUnlockChance=MYSTERY_UNLOCK_BASE_CHANCE;
      state.lastMysteryEvent={type:"unlock_all",count:state.unlockedSpecialQuestionIds.size,total:MYSTERY_QUESTION_POOL_SIZE,text:`All remaining mystery questions unlocked (${state.unlockedSpecialQuestionIds.size}/${MYSTERY_QUESTION_POOL_SIZE}).`};
      addHistory("Mystery event","All remaining mystery questions unlocked in the final 6-question window.");
      state.pendingMysteryUnlockPopup={unlockedAll:true};
      updateSpecialQuestionButton();
      renderAll();
      return true;
    }
    const chance=clamp(state.mysteryUnlockChance,MYSTERY_UNLOCK_BASE_CHANCE,MYSTERY_UNLOCK_CAP);
    if(Math.random()<chance){
      const unlocked=randomItem(candidates);
      state.unlockedSpecialQuestionIds.add(unlocked.id);
      state.mysteryUnlockChance=MYSTERY_UNLOCK_BASE_CHANCE;
      const count=state.unlockedSpecialQuestionIds.size;
      state.lastMysteryEvent={type:"unlock",count,total:MYSTERY_QUESTION_POOL_SIZE,text:`Mystery question unlocked • ${count}/${MYSTERY_QUESTION_POOL_SIZE} available.`};
      addHistory("Mystery event",`Mystery question unlocked: ${unlocked.id} • trigger succeeded • ${count}/${MYSTERY_QUESTION_POOL_SIZE} unlocked`);
      state.pendingMysteryUnlockPopup={unlockedAll:false};
      updateSpecialQuestionButton();
      renderAll();
      return true;
    }
    applyMysteryUnlockMiss();
    updateSpecialQuestionButton();
    return false;
  }
  function showPendingMysteryUnlockPopup(){
    const pending=state.pendingMysteryUnlockPopup;
    if(!pending)return false;
    state.pendingMysteryUnlockPopup=null;
    // The question Continue handler has already activated the board/results screen.
    // A short fixed delay is more reliable than animation-frame scheduling on TV browsers.
    window.setTimeout(()=>showMysteryUnlockPopup(Boolean(pending.unlockedAll)),120);
    return true;
  }

  function renderMysteryQuestionMenu(){
    const reservedIds=reservedBoardMysteryQuestionIds();
    const unlocked=shuffle([...state.unlockedSpecialQuestionIds].map(id=>state.specialQuestions.find(q=>String(q.id)===String(id))).filter(Boolean).filter(q=>!reservedIds.has(String(q.id))&&!state.usedQuestionIds.has(String(q.id))));
    const reservedUnlockedCount=[...reservedIds].filter(id=>state.unlockedSpecialQuestionIds.has(id)).length;
    const unlockedCount=Math.max(0,Math.min(state.specialQuestions.length,state.unlockedSpecialQuestionIds.size-reservedUnlockedCount));
    const reservedCount=reservedIds.size;
    const locked=Math.max(0,state.specialQuestions.length-unlockedCount-reservedCount);
    let html=unlocked.map((q,i)=>`<button class="special-question-option" data-special-id="${escapeHtml(q.id)}" type="button"><span>MYSTERY ${i+1}</span><strong>${formatScore(q.score)}</strong><small>CATEGORY HIDDEN</small><em>8 ANSWERS • VERY HARD</em></button>`).join("");
    if(!unlocked.length){
      html=`<div class="special-question-empty"><strong>No unused mystery questions are available.</strong><span>${unlockedCount ? "All currently unlocked mystery questions have already been used." : "Complete another normal Jeopardy question to roll for a mystery unlock. The chance is shown below and increases after each miss."}</span><small>${locked}/${MYSTERY_QUESTION_POOL_SIZE} locked.</small></div>`;
    }
    html+=`<div class="special-question-lock-status"><strong>${unlockedCount}/${MYSTERY_QUESTION_POOL_SIZE} UNLOCKED</strong><span>${reservedCount?`${reservedCount} currently reserved for the hidden board event. `:""}${locked ? `${locked} mystery question${locked===1?"":"s"} remain locked.` : "All other mystery questions are unlocked."}</span><small>Next unlock roll after a completed normal question: ${Math.round(state.mysteryUnlockChance*100)}% • rises by 4 points after each miss • all remaining unlock within the final 6 normal questions.</small></div>`;
    els.jeopardyQuestionMenuBody.innerHTML=html;
    els.jeopardyQuestionMenuBody.querySelectorAll("[data-special-id]").forEach(btn=>btn.addEventListener("click",()=>{
      const q=state.specialQuestions.find(x=>String(x.id)===btn.dataset.specialId);
      if(!q)return;
      els.jeopardyQuestionMenuModal.classList.add("hidden");
      openSpecialQuestion(q);
    }));
  }
  function openJeopardyQuestionMenu(){
    if(!els.jeopardyQuestionMenuModal||!els.jeopardyQuestionMenuBody)return;
    if(gameComplete())return toast("The game has already ended.");
    renderMysteryQuestionMenu();
    els.jeopardyQuestionMenuModal.classList.remove("hidden");
  }
  function startBirthdayFinaleSelection(){
    if(state.mode!=="jeopardy"||!state.birthday.name||state.normalAnswered<state.settings.normalQuestionLimit||state.birthday.completed){
      toast("The Birthday Boy finale is not available yet.");
      return;
    }
    const unused=state.birthdayQuestions.filter(entry=>!state.usedBirthdayQuestionIds.has(entry.id));
    if(!unused.length){
      completeBirthdayFinale();
      return;
    }
    const mode=state.settings.birthdayQuestionMode==="individual"?"individual":"bundle";
    const selectionCount=mode==="bundle"?Math.min(3,unused.length):1;
    const selected=shuffle(unused).slice(0,selectionCount);
    startBirthdayQuestions(selected,mode,true);
  }

  function startBirthdayQuestions(entries,mode="individual",isFinale=true){
    const chosen=Array.isArray(entries)?entries:[entries];
    const questions=chosen.flatMap(entry=>(entry?.questions||[]).slice(0,1));
    if(!isFinale||!chosen.length||chosen.some(entry=>!entry||state.usedBirthdayQuestionIds.has(entry.id))){
      toast("Those Birthday Boy questions are no longer available.");
      return;
    }
    if(mode==="bundle"&&(questions.length<1||questions.length>3))return toast("A Birthday Boy bundle can contain up to three questions.");
    if(mode==="individual"&&questions.length!==1)return toast("Individual mode must contain exactly one question.");
    if(state.normalAnswered<state.settings.normalQuestionLimit||!state.birthday.name)return toast("The Birthday Boy finale starts after regular Jeopardy is complete.");

    chosen.forEach(entry=>state.usedBirthdayQuestionIds.add(entry.id));
    const currentMode=mode==="bundle"?"bundle":"individual";
    const bundle={
      id:chosen.map(entry=>entry.id).join("+"),
      section:currentMode==="bundle"?"Birthday Boy Bundle":"Birthday Boy",
      questions,
      birthdayMode:currentMode,
      isBirthdayFinale:true
    };
    addHistory(currentMode==="bundle"?"Birthday Boy bundle selected":"Birthday Boy question selected",`${team().name}: ${chosen.length} randomized question${chosen.length===1?"":"s"}`);
    state.currentQuestion=bundle;
    state.currentSource="birthday";
    state.questionOwnerTeamIndex=state.currentTeamIndex;
    state.currentAnsweringPlayerId=state.currentPlayerId;
    state.birthdayRound.subIndex=0;
    state.birthdayRound.values=questions.map(()=>BIRTHDAY_QUESTION_VALUE);
    state.birthdayRound.correctCount=0;
    state.birthdayRound.correctIndices=new Set();
    state.currentEvent=null;
    state.wager={active:false,locked:false,amount:0};
    state.resolutionComplete=false;
    state.answerLocked=false;
    state.hintUsedThisQuestion=false;
    state.birthday.active=true;
    state.birthday.completed=false;
    state.birthday.mode=currentMode;
    state.birthday.totalQuestions=state.birthdayQuestions.length;
    renderQuestionShell("BIRTHDAY BOY",`${bundle.section} • 1/${questions.length}`,BIRTHDAY_QUESTION_VALUE);
    renderBirthdayQuestion();
    showScreen(screens.question);
    startTimer(BIRTHDAY_TIMER_SECONDS,"birthday");
  }

  function completeBirthdayFinale(){
    state.birthday.active=false;
    state.birthday.completed=true;
    addHistory("Birthday Boy finale completed",`${state.birthday.name}: ${state.birthday.correctCount}/${state.birthday.totalQuestions} correct • ${state.birthday.mode} mode`);
    showResults();
  }

  function renderQuestionShell(mode,cat,score) {
    const useMathRenderer=shouldTypesetQuestionField(state.currentQuestion?.question);
    els.questionMode.textContent=mode; els.questionCategory.textContent=cat; els.questionScore.textContent=formatScore(score); renderMathText(els.questionText,state.currentQuestion?.question||"",useMathRenderer);
    if(screens.question)screens.question.dataset.valueTier=Number(score)>=1500?"jackpot":Number(score)>=1000?"high":Number(score)>=750?"medium":"low";
    const t=team(),p=player(state.currentAnsweringPlayerId||state.currentPlayerId);
    els.questionPlayer.textContent=`${teamDisplay(t)} • ${p?.name||"Player"}`;
    if(els.questionAnswerer)els.questionAnswerer.textContent=`${mode} • ${p?.name||"Player"}`;
    renderScoreboard(els.questionScoreboard); renderLeaderboard(els.questionLeaderboard); renderHistory(els.questionHistory); renderEffects(els.questionEffects); renderCurseList(els.questionCurses); hideExplanation();
    hideQuestionContinue(); els.questionActions.querySelectorAll(".runtime-box,.wager-status").forEach(x=>x.remove()); els.questionHint.classList.remove("hidden"); renderHintRiskPanels(); renderEventBanner(); renderRepresentativeStatus(els.questionWwtbamStatus); renderLifelineActions();
    
  }

  function openQuestion(question,source){
    if(!question)return;
    if(source==="jeopardy"&&gameComplete())return showResults();
    if(source==="jeopardy"&&question.isBirthdayQuestion)return startBirthdayQuestions(question);
    state.currentQuestion=question;
    state.currentSource=source;
    state.questionOwnerTeamIndex=state.currentTeamIndex;
    state.currentAnsweringPlayerId=state.currentPlayerId;
    state.questionSelectingPlayerId=state.currentPlayerId;
    state.answerLocked=false;
    state.resolutionComplete=false;
    state.stealAvailable=false;
    state.stealTeamIndex=null;
    state.hintUsedThisQuestion=false;
    state.hintUsesThisQuestion=0;
    state.wager={active:false,locked:false,amount:0};
    state.currentEvent=null;
    state.currentEventTriggerChance=BASE_EVENT_CHANCE;
    state.currentEventValue=Number(question.score)||0;
    state.timer.expired=false;
    closeAllTransientOverlays();
    const questionMode=source==="jeopardy"?"JEOPARDY":source==="jeopardy_board_mystery"?"JEOPARDY • MYSTERY MIX-IN":"WHO WANTS TO BE A MILLIONAIRE";
    renderQuestionShell(questionMode,question.category,source==="representative"?REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)]:question.score);
    renderNormalAnswers(question);
    showScreen(screens.question);
    const timerBaseValue=Number(question.boardBaseValue)||Number(question.score)||250;
    const seconds=source==="jeopardy"?(NORMAL_TIMER_SECONDS[timerBaseValue]||NORMAL_TIMER_SECONDS[250]):120;
    startTimer(seconds,source);
    applyQuestionCursePresentation(state.timer.remaining);
    if(source==="jeopardy")triggerEvent(timerBaseValue, question.category);
    renderQuestionTimer();
    addHistory(source==="jeopardy_board_mystery"?"Board Mystery Question opened":"Question opened",`${question.category} • ${formatScore(source==="representative"?REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)]:question.score)}${source==="representative"?" • WWTBAM":source==="jeopardy_board_mystery"?` • half of original ${formatScore(question.originalScore)}`:""}`);
    renderTurnBanner();
  }

  function refreshHintButton(){
    const q=state.currentQuestion;
    const steal=state.stealAvailable;
    if(!els.questionHint)return;
    const isMystery=state.currentSource==="jeopardy_special"||state.currentSource==="jeopardy_board_mystery";
    if(state.currentSource!=="jeopardy"||steal||isMystery){
      els.questionHint.classList.add("hidden");
      els.questionHint.disabled=true;
      return;
    }
    els.questionHint.classList.remove("hidden");
    const minimumChoices=curseBaseQuestionValue(q)>=HIGH_VALUE_MIN?2:1;
    const enabledChoices=[...els.answerGrid.children].filter(button=>!button.disabled&&!button.classList.contains("hint-removed")).length;
    const removable=enabledChoices>minimumChoices&&[...els.answerGrid.children].some(button=>Number(button.dataset.index)!==Number(q?.correctAnswer)&&!button.disabled&&!button.classList.contains("hint-removed"));
    const risk=Math.round(currentPenaltyChance(state.questionOwnerTeamIndex)*100);
    const increaseRange=hintPenaltyIncreaseRange(q);
    els.questionHint.disabled=!removable;
    els.questionHint.textContent=removable?`💡 HINT • ${risk}% • ${enabledChoices} CHOICES`:`💡 HINT LIMIT • ${minimumChoices} LEFT`;
    els.questionHint.title=removable?`Remove one wrong answer. This clue allows hints until ${minimumChoices} answer${minimumChoices===1?"":"s"} remain. Current penalty chance: ${risk}%. A safe hint adds ${increaseRange.min.toFixed(1)}–${increaseRange.max.toFixed(1)} percentage points at ${formatScore(increaseRange.value)}.`:`Hint limit reached. ${minimumChoices} answer${minimumChoices===1?"":"s"} remain.`;
  }

  function renderNormalAnswers(q) {
    try{window.MathJax?.typesetClear?.([els.answerGrid]);}catch{}
    els.answerGrid.innerHTML="";
    q.answers.forEach((answer,displayIndex)=>{
      const selectedIndex=displayIndex;
      const b=document.createElement("button");b.type="button";b.className="answer-button";b.dataset.index=selectedIndex;b.dataset.displayIndex=displayIndex;
      b.innerHTML=`<span class="answer-letter">${String.fromCharCode(65+displayIndex)}</span>`;
      renderAnswerMath(b,answer,shouldTypesetQuestionField(answer,q.category));
      b.onclick=()=>answerNormal(selectedIndex,b);els.answerGrid.appendChild(b);
    });
    applyQuestionCursePresentation();
    refreshHintButton();
    
    if(state.currentEvent?.effect?.type==="wager")renderWagerStatus();
  }
    function renderBirthdayQuestion(){const b=state.currentQuestion,sub=b.questions[state.birthdayRound.subIndex];if(!sub)return;state.answerLocked=false;const total=b.questions.length;els.questionCategory.textContent=b.birthdayMode==="bundle"?`Birthday Boy • Bundle ${state.birthdayRound.subIndex+1}/${total}`:"Birthday Boy • Individual Question";els.questionScore.textContent=formatScore(BIRTHDAY_QUESTION_VALUE);renderMathText(els.questionText,sub.question,String(sub.category||b.category||"").toLowerCase()==="math");els.questionPlayer.textContent=teamDisplay(state.currentTeamIndex);if(els.questionAnswerer)els.questionAnswerer.textContent=`BIRTHDAY BOY • ${player(state.currentAnsweringPlayerId||state.currentPlayerId)?.name||"Player"}`;try{window.MathJax?.typesetClear?.([els.answerGrid]);}catch{}els.answerGrid.innerHTML="";sub.answers.forEach((a,i)=>{const bt=document.createElement("button");bt.type="button";bt.className="answer-button";bt.dataset.index=i;bt.innerHTML=`<span class="answer-letter">${String.fromCharCode(65+i)}</span>`;renderAnswerMath(bt,a,String(sub.category||b.category||"").toLowerCase()==="math");bt.onclick=()=>answerBirthdayQuestion(i,bt);els.answerGrid.appendChild(bt);});els.questionHint.disabled=true;els.questionHint.textContent="BIRTHDAY";hideExplanation();hideQuestionContinue();renderEventBanner();}
  function showQuestionContinue(label="Continue"){
    if(!els.questionContinue)return;
    els.questionContinue.textContent=label;
    els.questionContinue.disabled=false;
    els.questionContinue.classList.remove("hidden");
  }
  function hideQuestionContinue(){
    if(!els.questionContinue)return;
    els.questionContinue.classList.add("hidden");
    els.questionContinue.disabled=true;
  }

  function showAnswerFeedback(correct,score,amount=null){
    const card=document.querySelector("#screen-question .question-card");if(!card)return;
    let feedback=card.querySelector("#answer-feedback");
    if(!feedback){feedback=document.createElement("div");feedback.id="answer-feedback";feedback.className="answer-feedback";feedback.setAttribute("aria-live","assertive");feedback.setAttribute("role","status");card.appendChild(feedback);}
    if(feedback._hideTimer)clearTimeout(feedback._hideTimer);
    const tier=questionTier(score),net=amount===null?(correct?Number(score)||0:-(Number(score)||0)):Number(amount)||0;
    feedback.className=`answer-feedback ${correct?"is-correct":"is-wrong"} tier-${tier}`;
    feedback.textContent=correct?`CORRECT  +${formatScore(Math.abs(net))}`:net<0?`NOT QUITE  −${formatScore(Math.abs(net))}`:net>0?`NOT QUITE  +${formatScore(net)}`:"NOT QUITE  • NO SCORE CHANGE";
    void feedback.offsetWidth;feedback.classList.add("show");
    feedback._hideTimer=window.setTimeout(()=>feedback.classList.remove("show"),1800);
    document.querySelectorAll(".answer-burst,.answer-wrong-flash").forEach(node=>node.remove());
    const overlay=document.createElement("div");overlay.className=correct?`answer-burst answer-burst-global tier-${tier}`:"answer-wrong-flash answer-wrong-flash-global";overlay.setAttribute("aria-hidden","true");document.body.appendChild(overlay);
    if(correct){
      const count=[34,52,76,108][tier]||34;
      for(let i=0;i<count;i++){
        const piece=document.createElement("span");piece.className="answer-particle";
        piece.style.setProperty("--confetti-start-x",`${Math.random()*100}vw`);
        piece.style.setProperty("--confetti-x",`${(Math.random()-.5)*22}vw`);
        piece.style.setProperty("--confetti-start-y",`${-8-Math.random()*18}vh`);
        piece.style.setProperty("--confetti-duration",`${4.5+Math.random()*1.15}s`);
        piece.style.setProperty("--confetti-delay",`${Math.random()*.35}s`);
        piece.style.setProperty("--confetti-rotation",`${Math.round(Math.random()*1080-540)}deg`);
        piece.style.width=`${7+Math.random()*8}px`;piece.style.height=`${11+Math.random()*12}px`;
        overlay.appendChild(piece);
      }
    }
    window.setTimeout(()=>overlay.remove(),correct?6900:950);
  }

  function answerBirthdayQuestion(i,b){
    if(state.answerLocked)return;
    stopTimer();state.answerLocked=true;
    const sub=state.currentQuestion.questions[state.birthdayRound.subIndex],baseValue=Number(state.birthdayRound.values[state.birthdayRound.subIndex])||100;
    [...els.answerGrid.children].forEach(x=>x.disabled=true);
    const ok=i===sub.correctAnswer,teamIndex=state.questionOwnerTeamIndex??state.currentTeamIndex,streakKey=teamKey(teamIndex);
    const pid=state.currentAnsweringPlayerId||state.currentPlayerId;
    if(ok){
      state.birthdayRound.streaks[streakKey]=Math.min(10,(state.birthdayRound.streaks[streakKey]||0)+1);
      const streak=state.birthdayRound.streaks[streakKey],multiplier=Math.min(2,1+streak*0.1),payout=Math.round(baseValue*multiplier);
      b.classList.add("correct");state.birthdayRound.correctCount++;state.birthdayRound.correctIndices.add(state.birthdayRound.subIndex);if(state.currentQuestion?.isBirthdayFinale)state.birthday.correctCount++;
      applyScoreDelta(teamIndex,payout,"Birthday Boy correct");
      if(pid){state.playerStats[pid].attempts++;state.playerStats[pid].correct++;state.playerStats[pid].gained+=payout;}
      showAnswerFeedback(true,baseValue,payout);audioAnswerCue(true,baseValue);
      addHistory("Birthday Boy correct",`${teamDisplay(teamIndex)}: +${formatScore(payout)} • ${streak} streak • ×${multiplier.toFixed(1)}`);
      toast(`Correct! ${streak} in a row • ×${multiplier.toFixed(1)} payout.`);
    }else{
      state.birthdayRound.streaks[streakKey]=0;b.classList.add("incorrect");
      els.answerGrid.children[sub.correctAnswer]?.classList.add("reveal-correct");
      if(pid)state.playerStats[pid].attempts++;
      showAnswerFeedback(false,baseValue,0);audioAnswerCue(false,baseValue);
      addHistory("Birthday Boy incorrect",`${teamDisplay(teamIndex)}: streak reset`);
    }
    showExplanation(sub.note,sub.correctAnswer,sub.answers);
    if(state.birthdayRound.subIndex<state.currentQuestion.questions.length-1)showQuestionContinue("Next Birthday Question");
    else finishBirthdaySelection();
  }

  function finishBirthdaySelection() {
    state.resolutionComplete = true;
    showQuestionContinue(state.currentQuestion?.isBirthdayFinale ? (birthdayQuestionsRemaining()===0 ? "Finish Birthday Finale" : "Return to Birthday Board") : "Continue");
    renderScoreboard(els.questionScoreboard);
    renderQuestionTimer();
  }

  function questionPointPenalty(value){
    const points=Math.max(0,Number(value)||0);
    if(state.currentSource==="jeopardy_board_mystery"){
      const original=Math.max(0,Number(state.currentQuestion?.originalScore)||points*2);
      return Math.round(original/10);
    }
    if(state.currentSource==="jeopardy_special")return Math.round(points/5);
    const baseValue=curseBaseQuestionValue(state.currentQuestion)||points;
    const fraction=baseValue>=1000?1/2:baseValue>=750?1/4:1/5;
    return Math.round(baseValue*fraction);
  }

  async function answerNormal(i,b) {
    if(state.answerLocked||!state.currentQuestion)return;
    if(state.currentSource==="representative")return answerRepresentative(i,b);
    if(state.currentEvent?.effect?.type==="wager"&&!state.wager.locked)return toast("Lock the wager before answering.");
    const q=state.currentQuestion; const steal=state.stealAvailable&&state.stealTeamIndex===state.currentTeamIndex; const answering=steal?state.stealTeamIndex:state.questionOwnerTeamIndex; const pid=state.currentAnsweringPlayerId||state.currentPlayerId; const remainingBefore=state.timer.remaining;
    stopTimer();state.answerLocked=true;[...els.answerGrid.children].forEach(x=>x.disabled=true);
    const ok=i===q.correctAnswer;
    const questionValue=curseBaseQuestionValue(q);
    const roulette=isJeopardyQuestionSource()&&hasCurse(pid,"value-roulette");
    let scoreDelta=ok?(state.wager.locked?calculateCorrectAmount(q.score)+state.wager.amount:calculateCorrectAmount(q.score)):-questionPointPenalty(q.score)-(state.wager.locked?state.wager.amount:0);
    let rouletteOutcome=null;
    if(roulette){
      const outcome=randomInt(0,3);
      let values,labels,shortLabels;
      if(ok){
        values=[Math.round(questionValue/100),questionValue,questionValue*2,0];
        labels=["gain 1/100 of the original value","gain the original value","gain double the original value","gain nothing"];
        shortLabels=["+1/100","ORIGINAL","DOUBLE","ZERO"];
      }else{
        values=[-questionValue,Math.round(questionValue/100),Math.round(questionValue/5),-questionValue*2];
        labels=["lose the original value","gain 1/100 of the value","gain 1/5 of the value","lose double the value"];
        shortLabels=["-ORIGINAL","+1/100","+1/5","-DOUBLE"];
      }
      const separateWagerDelta=state.wager.locked?(ok?Number(state.wager.amount)||0:-(Number(state.wager.amount)||0)):0;
      scoreDelta=values[outcome]+separateWagerDelta;rouletteOutcome=labels[outcome];
      const rouletteDisplay=separateWagerDelta?`${rouletteOutcome}; wager ${formatDelta(separateWagerDelta)} separately`:rouletteOutcome;
      await animateValueRoulette(ok,outcome,shortLabels,rouletteDisplay);
      addHistory("Value Roulette",`${player(pid)?.name||"Player"}: ${ok?"correct":"incorrect"} • ${rouletteOutcome} • ${formatDelta(scoreDelta)}`);
    }
    if(pid)state.playerStats[pid].attempts++;
    showAnswerFeedback(ok,q.score,scoreDelta);audioAnswerCue(ok,q.score);b.classList.add(ok?"correct":"incorrect");
    if(!ok)answerButtonForQuestionIndex(q.correctAnswer)?.classList.add("reveal-correct");
    applyScoreDelta(answering,scoreDelta,ok?(steal?"Steal correct":"Correct"):(steal?"Steal wrong":"Wrong"));
    if(pid){
      if(ok){state.playerStats[pid].correct++;if(scoreDelta>=0)state.playerStats[pid].gained+=scoreDelta;else state.playerStats[pid].lost+=Math.abs(scoreDelta);}
      else if(scoreDelta>=0)state.playerStats[pid].gained+=scoreDelta;
      else state.playerStats[pid].lost+=Math.abs(scoreDelta);
    }
    addHistory(ok?(steal?"Steal correct":"Correct"):(steal?"Steal wrong":"Wrong"),`${teamDisplay(answering)}: ${formatDelta(scoreDelta)}`);
    recordCurseAnswer(pid,ok);
    if(ok){finishNormalResolution();return;}
    if(!steal&&!state.hintUsedThisQuestion&&Number(q.score)<HIGH_VALUE_MIN&&state.teams.length>=2){state.stealAvailable=true;state.stealTeamIndex=(state.questionOwnerTeamIndex+1)%state.teams.length;state.currentTeamIndex=state.stealTeamIndex;state.currentAnsweringPlayerId=choosePlayerForTeam(state.stealTeamIndex);renderStealPrompt();startStealTimer(remainingBefore);return;}
    finishNormalResolution();
  }

  function answerRepresentative(i,b){
    if(state.answerLocked||!state.currentQuestion)return;stopTimer();state.answerLocked=true;[...els.answerGrid.children].forEach(x=>x.disabled=true);const q=state.currentQuestion,pid=state.currentAnsweringPlayerId||state.currentPlayerId,ok=i===q.correctAnswer;if(pid)state.playerStats[pid].attempts++;showAnswerFeedback(ok,REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)],ok?REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)]:0);audioAnswerCue(ok,REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)]);b.classList.add(ok?"correct":"incorrect");if(!ok)els.answerGrid.children[q.correctAnswer]?.classList.add("reveal-correct");
    if(ok){const amount=calculateCorrectAmount(q.score),prev=state.representative.winnings;state.representative.winnings=amount;addHistory("WWTBAM correct",`${teamDisplay(state.currentTeamIndex)}: +${formatScore(Math.max(0,amount-prev))}`);state.representative.safeWinnings=Math.max(state.representative.safeWinnings,REPRESENTATIVE_SAFE[state.representative.questionIndex-1]||0);applyScoreDelta(state.currentTeamIndex,amount-prev,"WWTBAM payout");if(pid){state.playerStats[pid].correct++;state.playerStats[pid].gained+=Math.max(0,amount-prev);}showExplanation(q.note,q.correctAnswer,q.answers);showQuestionContinue(state.representative.questionIndex>=10?"Finish Run":"Continue");renderRepresentativeStatus(els.questionWwtbamStatus);return;}
    const safe=state.representative.safeWinnings,delta=safe-state.representative.winnings;applyScoreDelta(state.currentTeamIndex,delta,"WWTBAM wrong");addHistory("WWTBAM wrong",`${teamDisplay(state.currentTeamIndex)}: ${delta>=0?"+":""}${formatScore(delta)}`);state.representative.winnings=safe;if(pid)state.playerStats[pid].lost+=Math.max(0,-delta);loseRepresentativeLife("Wrong answer");showExplanation(q.note,q.correctAnswer,q.answers);showQuestionContinue("Continue");renderRepresentativeStatus(els.questionWwtbamStatus);renderEffects(els.repEffects);
  }

  function remainingBoardQuestionCount(){
    return categories().reduce((total,category)=>total+NORMAL_VALUES.reduce((subtotal,value)=>subtotal+remainingBoardCount(category,value),0),0);
  }
  function remainingCategoryQuestionCount(category){
    return NORMAL_VALUES.reduce((total,value)=>total+remainingBoardCount(category,value),0);
  }
  function remainingHighTierQuestionCount(){
    return NORMAL_VALUES.filter(value=>value>=HIGH_VALUE_MIN).reduce((total,value)=>total+categories().reduce((subtotal,category)=>subtotal+remainingBoardCount(category,value),0),0);
  }
  function remainingMysteryQuestionList(){
    return state.specialQuestions.filter(question=>!state.usedQuestionIds.has(String(question.id)));
  }
  function categoryIsolationTurnOptions(teamCount){
    const remainingCapacity=Math.min(remainingBoardQuestionCount(),Math.max(0,state.settings.normalQuestionLimit-state.normalAnswered));
    return [1,2].filter(turnsPerTeam=>{
      const required=turnsPerTeam*teamCount;
      return required<=remainingCapacity&&categories().some(category=>remainingCategoryQuestionCount(category)>=required);
    });
  }
  function categoryIsolationCandidates(teamCount,turnsPerTeam){
    const required=turnsPerTeam*teamCount;
    return categories().filter(category=>remainingCategoryQuestionCount(category)>=required);
  }
  function buildScoreboardMysteryTile(questionId=null,wasUnlockedOverride=null){
    const availableQuestions=state.specialQuestions.filter(question=>!state.usedQuestionIds.has(String(question.id))&&(!questionId||String(question.id)===String(questionId)));
    if(!availableQuestions.length)return null;
    // Weight individual remaining clues, with only a modest lower-tier bias.
    const candidates=[];
    for(const category of categories()){
      for(const value of NORMAL_VALUES){
        const count=remainingBoardCount(category,value);
        if(count<1)continue;
        const key=`${category}::${value}`;
        const pool=state.boardPools.get(key)||[];
        const cellCandidates=[];
        for(let index=pool.length-1;index>=0&&cellCandidates.length<count;index--){
          const question=pool[index];
          if(state.usedQuestionIds.has(String(question.id)))continue;
          cellCandidates.push({category,value,key,index,weight:MYSTERY_REPLACEMENT_WEIGHTS[value]||1});
        }
        if(cellCandidates.length>=1)candidates.push(...cellCandidates);
      }
    }
    if(!candidates.length)return null;
    const selected=weightedItem(candidates,candidate=>candidate.weight);
    if(!selected)return null;
    const pool=state.boardPools.get(selected.key)||[];
    const replacedQuestion=pool.splice(selected.index,1)[0];
    if(!replacedQuestion)return null;
    state.boardCounts.set(selected.key,Math.max(0,remainingBoardCount(selected.category,selected.value)-1));
    const mysteryQuestion=questionId?availableQuestions[0]:randomItem(availableQuestions);
    const selectedQuestionId=String(mysteryQuestion.id);
    return {category:selected.category,value:selected.value,questionId:selectedQuestionId,wasUnlocked:wasUnlockedOverride===null?state.unlockedSpecialQuestionIds.has(selectedQuestionId):Boolean(wasUnlockedOverride),replacedQuestion};
  }

  function restoreReservedMysteryTile(tile){
    if(!tile?.replacedQuestion||state.usedQuestionIds.has(String(tile.replacedQuestion.id)))return;
    const key=`${tile.category}::${tile.value}`;
    const pool=state.boardPools.get(key)||[];
    pool.push(tile.replacedQuestion);
    state.boardPools.set(key,pool);
    state.boardCounts.set(key,remainingBoardCount(tile.category,tile.value)+1);
    addHistory("Mystery replacement expired",`${tile.category} • ${formatScore(tile.value)} normal clue restored`);
  }
  function endScoreboardEvent(reason="duration complete"){
    const s=state.scoreboardEvent;
    if(!s.active)return;
    const endedName=s.event?.name||"Board disruption";
    const turns=s.turnsElapsed;
    const turnsPerTeam=s.turnsPerTeam;
    const teamCount=s.teamIds?.length||0;
    const reservedMystery=s.mysteryTile;
    if(reservedMystery){
      restoreReservedMysteryTile(reservedMystery);
      if(reservedMystery.wasUnlocked&&!state.usedQuestionIds.has(String(reservedMystery.questionId))){
        state.unlockedSpecialQuestionIds.add(String(reservedMystery.questionId));
      }
    }
    for(const reservation of s.mysteryQuestionQueue||[]){
      if(reservation?.wasUnlocked&&!state.usedQuestionIds.has(String(reservation.questionId))){
        state.unlockedSpecialQuestionIds.add(String(reservation.questionId));
      }
    }
    s.active=false;s.eventId=null;s.event=null;s.durationTurns=0;s.turnsElapsed=0;s.turnsPerTeam=0;s.teamIds=[];s.teamTurnCounts={};s.categoryOrder=null;s.valueOrderMap=null;s.mysteryTile=null;s.mysteryQuestionQueue=[];s.skipPlayerId=null;s.amount=0;s.multiplier=1;s.isolatedCategory=null;s.pendingAnnouncement=null;
    s.chance=SCOREBOARD_EVENT_BASE_CHANCE;s.misses=0;
    addHistory("Board disruption ended",`${endedName} • ${reason} • ${turns}/${turnsPerTeam*teamCount} team turns completed (${turnsPerTeam} per team) • next roll starts at ${Math.round(SCOREBOARD_EVENT_BASE_CHANCE*100)}%`);
  }
  function resolveScoreboardEventPlayerTurn(playerId,teamIndex){
    const s=state.scoreboardEvent;
    if(!s.active||!playerId)return;
    // The player who triggered the event is excluded; the next eligible team turn is first.
    if(s.skipPlayerId){if(playerId===s.skipPlayerId){s.skipPlayerId=null;return;}s.skipPlayerId=null;}
    const teamId=state.teams[teamIndex]?.id;
    if(!teamId||!s.teamIds.includes(teamId))return;
    const completed=Number(s.teamTurnCounts[teamId]||0);
    if(completed>=s.turnsPerTeam)return;
    s.teamTurnCounts[teamId]=completed+1;
    s.turnsElapsed++;
    const remainingTeams=s.teamIds.filter(id=>Number(s.teamTurnCounts[id]||0)<s.turnsPerTeam);
    if(s.event?.effect?.type==="mystery_mix_in"&&!s.mysteryTile&&remainingTeams.length){
      const nextReservation=s.mysteryQuestionQueue.shift();
      const nextTile=nextReservation?buildScoreboardMysteryTile(String(nextReservation.questionId),Boolean(nextReservation.wasUnlocked)):null;
      if(nextTile){s.mysteryTile=nextTile;if(nextTile.wasUnlocked)state.unlockedSpecialQuestionIds.delete(String(nextTile.questionId));}
      else{
        if(nextReservation)s.mysteryQuestionQueue.unshift(nextReservation);
        endScoreboardEvent("the reserved Mystery Question or replacement clue was unavailable; the board was safely restored");
      }
    }
    if(s.active&&!remainingTeams.length)endScoreboardEvent("every team completed its equal share of affected turns");
  }
  function scoreboardEventWeight(event,triggerValue){
    if(event.effect?.type!=="guaranteed_multiplier")return 1;
    const value=Number(triggerValue)||250;
    return MULTIPLIER_EVENT_WEIGHTS[value]||1;
  }
  function resolveScoreboardEventAfterQuestion(){
    const s=state.scoreboardEvent;
    const isBoardQuestion=state.currentSource==="jeopardy"||state.currentSource==="jeopardy_board_mystery";
    if(!isBoardQuestion)return;
    if(state.normalAnswered>=state.settings.normalQuestionLimit){endScoreboardEvent("regular question phase completed");return;}
    if(gameComplete()){endScoreboardEvent("game completed");return;}
    // The inserted clue is part of the active board event; it cannot start another roll.
    if(state.currentSource!=="jeopardy")return;
    if(s.active)return;

    const activeTeams=state.teams.filter(team=>team.playerIds.length>0).map(team=>team.id);
    if(activeTeams.length<2)return;

    // Do not start a disruption that cannot finish before the normal-question cap
    // or that has fewer playable clues than its required affected team turns.
    const teamCount=activeTeams.length;
    const remainingCapacity=Math.min(remainingBoardQuestionCount(),Math.max(0,state.settings.normalQuestionLimit-state.normalAnswered));
    const standardTurnOptions=[1,2].filter(turnsPerTeam=>turnsPerTeam*teamCount<=remainingCapacity);
    const categoryTurnOptions=categoryIsolationTurnOptions(teamCount);
    const availableMysteryQuestions=remainingMysteryQuestionList();
    const canMixMystery=availableMysteryQuestions.length>=teamCount&&remainingCapacity>=teamCount;
    const canHighStakes=remainingHighTierQuestionCount()>=teamCount&&remainingCapacity>=teamCount;

    const eventPool=SCOREBOARD_EVENTS.filter(event=>{
      const type=event.effect.type;
      if(type==="mystery_mix_in")return canMixMystery;
      if(type==="category_isolation")return categoryTurnOptions.length>0;
      if(type==="high_tiers_only")return canHighStakes;
      return standardTurnOptions.length>0;
    });
    // An unavailable event is not a failed probability roll. Keep the earned chance
    // instead of artificially increasing it when the board cannot safely support it.
    if(!eventPool.length)return;

    const chance=clamp(Number(s.chance)||SCOREBOARD_EVENT_BASE_CHANCE,SCOREBOARD_EVENT_BASE_CHANCE,SCOREBOARD_EVENT_CAP);
    if(Math.random()>=chance){
      s.misses++;
      s.chance=clamp(chance+SCOREBOARD_EVENT_RAMP,SCOREBOARD_EVENT_BASE_CHANCE,SCOREBOARD_EVENT_CAP);
      return;
    }

    const triggerValue=Number(state.currentQuestion?.boardBaseValue)||Number(state.currentQuestion?.score)||250;
    const event=weightedItem(eventPool,item=>scoreboardEventWeight(item,triggerValue));
    if(!event)return;
    const type=event.effect.type;

    let turnsPerTeam;
    if(type==="mystery_mix_in"||type==="guaranteed_multiplier"||type==="high_tiers_only")turnsPerTeam=1;
    else if(type==="category_isolation")turnsPerTeam=randomItem(categoryTurnOptions);
    else turnsPerTeam=randomItem(standardTurnOptions);

    const availableCategories=type==="category_isolation"?categoryIsolationCandidates(teamCount,turnsPerTeam):[];
    if(type==="category_isolation"&&!availableCategories.length)return;

    let mysteryReservations=[];
    let mysteryTile=null;
    if(type==="mystery_mix_in"){
      mysteryReservations=shuffle(availableMysteryQuestions).slice(0,teamCount).map(question=>({
        questionId:String(question.id),
        wasUnlocked:state.unlockedSpecialQuestionIds.has(String(question.id))
      }));
      const firstReservation=mysteryReservations.shift();
      mysteryTile=firstReservation?buildScoreboardMysteryTile(firstReservation.questionId,firstReservation.wasUnlocked):null;
      if(!mysteryTile){
        addHistory("Board disruption skipped","Mystery Mix-In was unavailable; no question was removed from the board.");
        return;
      }
    }

    s.active=true;s.eventId=event.id;s.event={...event,effect:{...event.effect}};
    s.teamIds=activeTeams;s.teamTurnCounts=Object.fromEntries(activeTeams.map(id=>[id,0]));s.turnsElapsed=0;
    s.turnsPerTeam=turnsPerTeam;s.durationTurns=turnsPerTeam*teamCount;
    // Category Mix-Up moves each real category column, including its clues, as one unit.
    // X Marks the Values also scrambles the physical category and tier positions while
    // concealing the tier labels, so memorized board coordinates no longer work.
    s.categoryOrder=["category_shuffle","value_x"].includes(type)?shuffleChanged(categories()):null;
    s.valueOrderMap=type==="value_x"?Object.fromEntries(categories().map(category=>[category,shuffleChanged([...NORMAL_VALUES])])):null;
    s.mysteryTile=mysteryTile;s.mysteryQuestionQueue=mysteryReservations;
    s.amount=type==="fixed_value_boost"?randomItem([100,150,200]):0;
    s.multiplier=type==="guaranteed_multiplier"?randomInt(125,135)/100:1;
    s.isolatedCategory=type==="category_isolation"?randomItem(availableCategories):null;
    s.skipPlayerId=state.currentPlayerId;
    s.chance=SCOREBOARD_EVENT_BASE_CHANCE;s.misses=0;
    if(type==="mystery_mix_in"){
      for(const reservation of [{questionId:mysteryTile.questionId,wasUnlocked:mysteryTile.wasUnlocked},...mysteryReservations]){
        if(reservation.wasUnlocked)state.unlockedSpecialQuestionIds.delete(String(reservation.questionId));
      }
    }
    const historyEntry={id:event.id,name:event.name,description:event.description,turns:s.durationTurns,turnsPerTeam:s.turnsPerTeam,teamCount:activeTeams.length,question:state.normalAnswered,amount:s.amount,multiplier:s.multiplier,category:s.isolatedCategory,originalValue:null};
    s.history.push(historyEntry);if(s.history.length>12)s.history=s.history.slice(-12);
    s.pendingAnnouncement={...historyEntry};
    const durationText=type==="mystery_mix_in"?`one affected turn per team (${s.durationTurns} total across ${activeTeams.length} teams)`:type==="guaranteed_multiplier"||type==="high_tiers_only"?`one affected turn per team (${s.durationTurns} total)`:`${s.turnsPerTeam} affected turn${s.turnsPerTeam===1?"":"s"} per team (${s.durationTurns} total)`;
    addHistory("Board disruption triggered",`${event.name} • equal exposure across ${activeTeams.length} teams • ${durationText}`);
  }
  function showPendingScoreboardEventPopup(){
    const s=state.scoreboardEvent;
    if(!s.pendingAnnouncement||!els.scoreboardEventAnnouncementModal)return false;
    if(els.mysteryUnlockModal&&!els.mysteryUnlockModal.classList.contains("hidden"))return false;
    const entry=s.pendingAnnouncement;s.pendingAnnouncement=null;
    const event=SCOREBOARD_EVENTS.find(item=>item.id===entry.id);
    const type=event?.effect?.type;
    audioEventCue();
    if(els.scoreboardEventAnnouncementTitle)els.scoreboardEventAnnouncementTitle.textContent=event?.name||entry.name;
    if(els.scoreboardEventAnnouncementBody){
      let duration="";let scoring="";
      const teamDuration=`${entry.turnsPerTeam||1} affected turn${Number(entry.turnsPerTeam||1)===1?"":"s"} per team (${entry.turns||0} total across ${entry.teamCount||2} teams)`;
      if(type==="mystery_mix_in"){
        duration=`Duration: ${teamDuration}. One regular clue is secretly replaced for the teams still eligible; its location is not revealed.`;
        scoring="Correct answer: half the Mystery Question's original value. Wrong answer or timeout: one-tenth of its original value.";
      }else if(type==="guaranteed_multiplier"){
        duration=`Duration: ${teamDuration}.`;scoring=`Every regular board clue pays ×${Number(entry.multiplier).toFixed(2)} on a correct answer. Mystery Questions are unaffected.`;
      }else if(type==="high_tiers_only"){
        duration=`Duration: ${teamDuration}.`;scoring="Only $1,000, $1,250, and $1,500 clues remain available. Lower tiers return when the event ends.";
      }else if(type==="category_isolation"){
        duration=`Duration: ${teamDuration}.`;scoring=`Only ${entry.category} remains available. The other categories return when the event ends.`;
      }else if(type==="fixed_value_boost"){
        duration=`Duration: ${teamDuration}.`;scoring=`Every regular board clue value increases by ${formatScore(entry.amount)}.`;
      }else if(type==="tier_rebalance"){
        duration=`Duration: ${teamDuration}.`;scoring="$250–$750 clues decrease by $100; $1,000–$1,500 clues increase by $100.";
      }else{
        duration=`Duration: ${teamDuration}.`;scoring=type==="value_x"?"All board values are hidden as X until the clue is selected.":type==="category_shuffle"?"Category headings move between columns; the question pools do not move.":"Applies equally to every team.";
      }
      els.scoreboardEventAnnouncementBody.innerHTML=`<span class="scoreboard-event-announcement-kicker">BOARD DISRUPTION</span><p>${escapeHtml(event?.description||entry.description||"")}</p><strong>Each team receives the same number of affected turns.</strong><span>${escapeHtml(duration)}</span><small>${escapeHtml(scoring)} No new disruption rolls occur while this event is active.</small>`;
    }
    els.scoreboardEventAnnouncementModal.classList.remove("hidden");els.scoreboardEventAnnouncementModal.style.display="grid";els.scoreboardEventAnnouncementModal.setAttribute("aria-hidden","false");
    return true;
  }
  function closeScoreboardEventAnnouncement(){
    if(!els.scoreboardEventAnnouncementModal)return;
    els.scoreboardEventAnnouncementModal.classList.add("hidden");els.scoreboardEventAnnouncementModal.style.display="";els.scoreboardEventAnnouncementModal.setAttribute("aria-hidden","true");
  }
  function getBoardValueForEvent(baseValue,teamIndex=state.currentTeamIndex){
    const value=Number(baseValue)||0;if(!isScoreboardEventAffectingTeam(teamIndex))return value;const event=state.scoreboardEvent.event;const type=event?.effect?.type;
    if(type==="fixed_value_boost")return value+Number(state.scoreboardEvent.amount||0);
    if(type==="tier_rebalance")return value<=750?Math.max(50,value-100):value+100;
    return value;
  }

  function finishNormalResolution(){
    const shouldRollMystery=state.currentSource==="jeopardy";
    state.stealAvailable=false;state.stealTeamIndex=null;state.resolutionComplete=true;if(state.currentSource!=="jeopardy_special")state.normalAnswered++;
    resolveScoreboardEventAfterQuestion();
    showExplanation(state.currentQuestion.note,state.currentQuestion.correctAnswer,state.currentQuestion.answers);
    renderScoreboard(els.questionScoreboard);renderQuestionTimer();refreshHintButton();renderHintRiskPanels();renderEffects(els.questionEffects);
    showQuestionContinue("Continue");
    // A mystery unlock is now rolled after every completed normal question, so
    // players do not have to repeatedly open the special-question menu to trigger it.
    if(shouldRollMystery)checkMysteryUnlock();
  }

  function renderStealPrompt(){
    els.questionActions.querySelector(".runtime-steal")?.remove();
    const box=document.createElement("div");box.className="runtime-box runtime-steal";box.innerHTML=`<strong>${escapeHtml(teamDisplay(state.currentTeamIndex))} • STEAL</strong><span>10 seconds added. Correct earns the question value. Wrong loses the question value.</span>`;els.questionActions.prepend(box);
    const p=player(state.currentAnsweringPlayerId);els.questionPlayer.textContent=teamDisplay(state.currentTeamIndex);if(els.questionAnswerer)els.questionAnswerer.textContent=`STEAL • ${p?.name||"Player"}`;
    [...els.answerGrid.children].forEach(b=>{b.disabled=false;b.classList.remove("incorrect","correct","reveal-correct");});
    state.answerLocked=false;applyQuestionCursePresentation(state.timer.remaining);renderScoreboard(els.questionScoreboard);renderHintRiskPanels();refreshHintButton();
  }

  function calculateCorrectAmount(value){
    let amount=state.currentSource==="representative"?REPRESENTATIVE_LADDER[Math.max(0,state.representative.questionIndex-1)]:Number(value);
    const e=state.currentEvent?.effect;
    if(e?.type==="flat_bonus")amount+=randomInt(Number(e.min)||0,Number(e.max)||0);
    if(e?.type==="score_multiplier")amount=Math.round(amount*randomFloat(Number(e.min)||1,Number(e.max)||1));
    if(e?.type==="double_or_nothing")amount*=2;
    const boardEvent=state.scoreboardEvent;
    if(state.currentSource==="jeopardy"&&isScoreboardEventAffectingTeam(state.questionOwnerTeamIndex)&&boardEvent.event?.effect?.type==="guaranteed_multiplier")amount*=Number(boardEvent.multiplier)||1;
    return Math.round(amount);
  }
  function getWagerMax(){return Math.min(Number(state.currentQuestion?.score||0),1000,Math.max(0,Number(team()?.score||0)));}
  function renderWagerStatus(){
    els.questionActions.querySelector(".wager-status")?.remove();
    if(state.currentEvent?.effect?.type!=="wager"||!state.wager.locked)return;
    const d=document.createElement("div");d.className="wager-status";d.innerHTML=`<strong>WAGER LOCKED</strong><span>${formatScore(state.wager.amount)} risked on this question.</span>`;els.questionActions.prepend(d);
  }
  function renderEventWagerControls(){
    if(state.currentEvent?.effect?.type!=="wager"){
      els.eventWagerControls?.classList.add("hidden");return;
    }
    const max=getWagerMax();
    els.eventWagerControls?.classList.remove("hidden");
    if(els.eventWagerInput){els.eventWagerInput.max=String(max);els.eventWagerInput.value=state.wager.locked?String(state.wager.amount):"0";els.eventWagerInput.disabled=state.wager.locked;}
    if(els.eventWagerLock){els.eventWagerLock.disabled=state.wager.locked;els.eventWagerLock.textContent=state.wager.locked?`Locked ${formatScore(state.wager.amount)}`:"Lock Wager";}
    if(els.eventWagerLimit)els.eventWagerLimit.textContent=`Maximum ${formatScore(max)} • whole numbers only`;
  }
  function lockEventWager(){
    if(state.currentEvent?.effect?.type!=="wager")return;
    const max=getWagerMax(),n=Number(els.eventWagerInput?.value);
    if(!Number.isInteger(n)||n<0||n>max)return toast(`Enter a whole number from $0 to ${formatScore(max)}.`);
    state.wager={active:true,locked:true,amount:n};
    renderEventWagerControls();renderWagerStatus();renderEventBanner();
    if(els.eventClose){els.eventClose.disabled=false;els.eventClose.textContent="Continue";}
    addHistory("Wager locked",`${teamDisplay(state.questionOwnerTeamIndex)}: ${formatScore(n)}`);toast(`Wager locked at ${formatScore(n)}.`);
    els.eventWagerInput?.blur();
  }

  function triggerEvent(value,category="") {
    if(!state.events.length)return;
    const teamIndex=state.questionOwnerTeamIndex ?? state.currentTeamIndex;
    const teamId=teamKey(teamIndex);
    const triggerChance=clamp(Number(state.eventChance)||BASE_EVENT_CHANCE,BASE_EVENT_CHANCE,EVENT_CAP);

    // A team that has already received an event must first pass a 50/50 fairness gate
    // before the normal event-trigger roll is made again. This gate is per team and
    // remains active for the rest of the game after that team's first event.
    if(state.eventTriggeredTeams.has(teamId) && Math.random() >= 0.5){
      state.eventChance=clamp(triggerChance+EVENT_RAMP,BASE_EVENT_CHANCE,EVENT_CAP);
      addHistory("Event fairness gate",`${teamDisplay(teamIndex)} failed the 50/50 repeat-event gate`);
      return;
    }

    if(Math.random()>=triggerChance){
      state.eventChance=clamp(triggerChance+EVENT_RAMP,BASE_EVENT_CHANCE,EVENT_CAP);
      return;
    }
    const eligible=state.events.map(e=>({e,w:Math.max(0,eventWeight(e,Number(value),category))})).filter(x=>x.w>0);
    if(!eligible.length)return;
    let total=eligible.reduce((sum,x)=>sum+x.w,0),r=Math.random()*total,chosen=eligible[eligible.length-1].e;
    for(const x of eligible){r-=x.w;if(r<=0){chosen=x.e;break;}}
    state.currentEvent=chosen;
    state.currentEventTriggerChance=triggerChance;
    state.currentEventValue=Number(value);
    renderEventBanner();
    state.eventChance=BASE_EVENT_CHANCE;
    state.eventTriggeredTeams.add(teamId);
    addHistory("Event triggered",`${chosen.name} on ${formatScore(value)} • ${Math.round(triggerChance*100)}% trigger chance`);
    showEventOverlay(chosen);
  }

  function eventWeight(e,v,category="") {
    const type=e.effect?.type;
    const mult=["score_multiplier","double_or_nothing"].includes(type);
    let base=e.weightByValue&&Number.isFinite(Number(e.weightByValue[v]))?Number(e.weightByValue[v]):(mult?({250:10,500:8,750:6,1000:4,1250:2,1500:1}[v]||1):({250:5,500:5,750:5,1000:4,1250:3,1500:2}[v]||2));

    // Multiplier-style events fall off sharply as the question becomes more valuable.
    if(mult){
      const multiplierPenalty={250:1.15,500:1.05,750:0.90,1000:0.65,1250:0.45,1500:0.30}[v]||0.30;
      base*=multiplierPenalty;
      if(String(category).trim().toLowerCase()==="philosophy")base*=0.45;
    }

    // Wager remains a deliberate 2nd/3rd-tier outcome on $1,000+ questions rather
    // than collapsing in weight as the question value rises.
    if(type==="wager"){
      const wagerWeight={250:6,500:6,750:5.5,1000:3.2,1250:2.6,1500:2.2}[v]??3;
      return wagerWeight;
    }
    return base;
  }
  function eventEffectText(e){const x=e.effect||{};if(x.type==="birthday_bonus")return e.effectText||`+$${x.min}–$${x.max} added to the birthday payout.`;if(x.type==="birthday_multiplier")return e.effectText||`Birthday payout ×${x.min}–×${x.max}.`;if(x.type==="wager")return"Set a wager before answering.";if(x.type==="score_multiplier")return`Correct payout: ×${x.min}–×${x.max}`;if(x.type==="flat_bonus")return`Correct payout: +$${x.min}–$${x.max}`;if(x.type==="double_or_nothing")return"Correct payout is doubled.";return"Active for this question.";}
  function showEventOverlay(e){
    audioEventCue();
    state.timer.paused=true;syncCountdownSfx();els.eventTitle.textContent=e.name||"Event";els.eventDescription.textContent=e.description||"";els.eventEffect.textContent=eventEffectText(e);
    if(els.eventTriggerChance)els.eventTriggerChance.textContent="Event triggered on this question.";
    state.wager={active:false,locked:false,amount:0};
    renderEventWagerControls();
    if(els.eventClose){els.eventClose.disabled=e.effect?.type==="wager";els.eventClose.textContent=e.effect?.type==="wager"?"Lock a wager to continue":"Continue";}
    els.eventOverlay.classList.remove("hidden");
  }

  function closeEventOverlay(){
    if(state.currentEvent?.effect?.type==="wager"&&!state.wager.locked){toast("Lock a whole-number wager before continuing.");els.eventWagerInput?.focus();return;}
    els.eventOverlay.classList.add("hidden");
    if(state.timer.running&&!state.answerLocked)state.timer.paused=false;
    syncCountdownSfx();
  }
  function renderEventBanner(){
    const banner=els.questionContextBanner;
    if(!banner)return;
    let kind="standard",icon="Q",eyebrow="QUESTION BRIEF",title="Standard Jeopardy question",detail="Choose the best answer before the timer runs out.",tag="STANDARD";
    if(state.currentSource==="jeopardy_special"){
      kind="mystery";icon="?";eyebrow="MYSTERY ROUND";title="A hidden high-value question";detail="Normal question events are disabled. A wrong answer costs one-fifth of this question's value.";tag="SPECIAL ROUND";
    }else if(state.currentSource==="jeopardy_board_mystery"){
      kind="mystery";icon="?";eyebrow="MYSTERY MIX-IN";title="A Mystery Question hidden in the board";detail=`Correct: half the original value • Wrong: one-tenth of the original value (${formatScore(Math.round((Number(state.currentQuestion?.originalScore)||0)/10))} penalty).`;tag="BOARD EVENT";
    }else if(state.currentSource==="birthday"){
      kind="birthday";icon="★";eyebrow="BIRTHDAY BOY QUESTION";title=state.currentQuestion?.birthdayMode==="bundle"?"Three-question bundle":"Individual question";detail=`Team streak: ${state.birthdayRound.streaks[teamKey(state.questionOwnerTeamIndex??state.currentTeamIndex)]||0} • payout multiplier increases by ×0.1 per consecutive correct answer, capped at ×2.0. Wrong answers and timeouts reset it.`;tag=state.currentQuestion?.birthdayMode==="bundle"?"3-QUESTION BUNDLE":"INDIVIDUAL QUESTION";
    }else if(state.currentEvent){
      kind="event";icon="✦";eyebrow="ACTIVE QUESTION EVENT";title=String(state.currentEvent.name||"Special event");detail=eventEffectText(state.currentEvent);
      if(state.currentEvent.effect?.type==="wager"&&state.wager.locked)detail+=` • Wager locked: ${formatScore(state.wager.amount)}`;
      tag="IN PLAY";
    }
    banner.dataset.kind=kind;
    banner.innerHTML=`<span class="question-context-icon" aria-hidden="true">${escapeHtml(icon)}</span><span class="question-context-copy"><span class="question-context-eyebrow">${escapeHtml(eyebrow)}</span><strong>${escapeHtml(title)}</strong><span class="question-context-detail">${escapeHtml(detail)}</span></span><span class="question-context-tag">${escapeHtml(tag)}</span>`;
  }

  function currentPenaltyChance(teamIndex){return clamp(Number(state.hintPenaltyChance[teamKey(teamIndex)]??HINT_BASE_PENALTY_CHANCE),HINT_BASE_PENALTY_CHANCE,HINT_PENALTY_CAP);}
  function hintPenaltyIncreaseRange(question=state.currentQuestion){
    const value=clamp(curseBaseQuestionValue(question)||1500,250,1500);
    const scale=value/1500;
    return {min:10*scale,max:16*scale,scale,value};
  }
  const HINT_SECOND_SAFE_SURCHARGE={250:5,500:5,750:6,1000:7,1250:7,1500:8};
  function advancePenaltyChance(teamIndex,question=state.currentQuestion){
    const k=teamKey(teamIndex),now=currentPenaltyChance(teamIndex),range=hintPenaltyIncreaseRange(question);
    const increase=(randomInt(10,16)/100)*range.scale;
    state.hintSafeCounts[k]=(Number(state.hintSafeCounts[k])||0)+1;
    const safeCount=state.hintSafeCounts[k];
    const surchargeValue=HINT_SECOND_SAFE_SURCHARGE[range.value]??8;
    const surcharge=safeCount>=2&&!state.hintEscalationApplied[k]?surchargeValue/100:0;
    if(surcharge)state.hintEscalationApplied[k]=true;
    state.hintPenaltyChance[k]=clamp(now+increase+surcharge,HINT_BASE_PENALTY_CHANCE,HINT_PENALTY_CAP);
    return {increase,surcharge,safeCount};
  }
  function useHint(){
    const q=state.currentQuestion,pid=currentQuestionPlayerId();
    if(!q||state.answerLocked||state.stealAvailable||state.currentSource!=="jeopardy")return;
    if(!pid)return;
    const minimumChoices=curseBaseQuestionValue(q)>=HIGH_VALUE_MIN?2:1;
    const enabledChoices=[...els.answerGrid.children].filter(button=>!button.disabled&&!button.classList.contains("hint-removed")).length;
    if(enabledChoices<=minimumChoices)return toast(`Hints stop when ${minimumChoices} answer${minimumChoices===1?"":"s"} remain.`);
    const teamIndex=state.questionOwnerTeamIndex,chance=currentPenaltyChance(teamIndex);
    const removable=[...els.answerGrid.children].filter(b=>Number(b.dataset.index)!==Number(q.correctAnswer)&&!b.disabled&&!b.classList.contains("hint-removed"));
    if(!removable.length){refreshHintButton();return toast("There are no more incorrect answers to remove.");}
    const dud=hasCurse(pid,"dud")&&Math.random()<0.35;
    if(!dud){
      const target=randomItem(removable);target.classList.add("hint-removed");target.disabled=true;
    }else{
      addHistory("Dud triggered",`${player(pid)?.name||"Player"}: hint failed to eliminate an answer • 35%`);
      toast("DUD: no answer was eliminated. The normal penalty roll still applies.");
    }
    state.hintUsesThisQuestion=(Number(state.hintUsesThisQuestion)||0)+1;state.hintUsedThisQuestion=true;state.playerStats[pid].hints++;
    const choicesAfter=[...els.answerGrid.children].filter(button=>!button.disabled&&!button.classList.contains("hint-removed")).length;
    addHistory("Hint used",`${player(pid)?.name||"Player"}: ${dud?"no answer removed":"one wrong answer removed"} • ${choicesAfter} choices remain • ${Math.round(chance*100)}% penalty chance`);
    const rollCount=hasCurse(pid,"double-roll")?2:1;
    let penaltyTriggered=false;
    for(let roll=0;roll<rollCount;roll++)if(Math.random()<chance)penaltyTriggered=true;
    if(penaltyTriggered){
      state.playerStats[pid].penaltiesTriggered++;
      toast(`Hint penalty triggered (${rollCount} independent roll${rollCount===1?"":"s"}, ${Math.round(chance*100)}% each). Spin the curse wheel.`);
      triggerPenalty(state.teams[teamIndex],player(pid));
    }else{
      const escalation=advancePenaltyChance(teamIndex,q);
      const clueValue=curseBaseQuestionValue(q);
      const added=escalation.increase+escalation.surcharge;
      const surchargeText=escalation.surcharge?` This was safe hint #${escalation.safeCount}; the one-time ${Math.round(escalation.surcharge*100)}-point tier surcharge has now applied.`:"";
      toast(`Hint roll succeeded. At ${formatScore(clueValue)}, penalty risk increased by ${(added*100).toFixed(1)} percentage points to ${Math.round(currentPenaltyChance(teamIndex)*100)}%.${surchargeText}`);
    }
    refreshHintButton();renderHintRiskPanels();
  }

  function penaltySeverity(percent){
    if(percent>=75)return{key:"critical",label:"CRITICAL"};
    if(percent>=50)return{key:"high",label:"HIGH"};
    if(percent>=25)return{key:"elevated",label:"ELEVATED"};
    return{key:"low",label:"LOW"};
  }
  function renderHintRiskPanels(){
    if(!els.hintRiskContainer)return;
    els.hintRiskContainer.innerHTML=""; const idx=state.questionOwnerTeamIndex??state.currentTeamIndex; const t=state.teams[idx]; if(!t)return;
    const normal=Math.round(currentPenaltyChance(idx)*100); const p=player(state.currentAnsweringPlayerId||state.currentPlayerId);
    const severity=penaltySeverity(normal);
    const isJeopardyHint=state.currentSource==="jeopardy"&&state.currentQuestion;
    const mode=isJeopardyHint?"HINT PENALTY RISK":"PENALTY RISK";
    const range=isJeopardyHint?hintPenaltyIncreaseRange(state.currentQuestion):null;
    const teamKeyValue=teamKey(idx),safeCount=Number(state.hintSafeCounts[teamKeyValue])||0;
    const surcharge=range?(HINT_SECOND_SAFE_SURCHARGE[range.value]??8):0;
    const accumulationNote=range?`A safe hint at ${formatScore(range.value)} adds ${range.min.toFixed(1)}–${range.max.toFixed(1)} points. After 2 safe hints across the game, a one-time +${surcharge}-point tier surcharge applies. Safe hints: ${safeCount}/2${state.hintEscalationApplied[teamKeyValue]?" • surcharge applied":""}.`:"Checked when the relevant mechanic is used.";
    const d=document.createElement("div");d.className=`mechanic-card penalty-risk-card risk-${severity.key}`;
    d.innerHTML=`<span>${escapeHtml(teamDisplay(idx))}${p?` • ${escapeHtml(p.name)}`:""}</span><div class="penalty-risk-heading"><strong>${normal}%</strong><em>${severity.label}</em></div><small>${mode} • ${accumulationNote}</small><div class="penalty-risk-track"><i style="width:${normal}%"></i></div>`;
    els.hintRiskContainer.appendChild(d);
  }

  async function triggerPenalty(targetTeam,triggeringPlayer){
    if(!targetTeam?.playerIds?.length)return toast("No eligible player for the curse wheel.");
    if(state.penaltyActive)return;
    state.penaltyActive=true;state.timer.paused=true;syncCountdownSfx();
    const players=targetTeam.playerIds.map(player).filter(Boolean);
    const trigger=triggeringPlayer||player(state.currentAnsweringPlayerId)||players[0];
    const others=players.filter(p=>p.id!==trigger.id);
    const entries=players.map(p=>({value:p,name:p.name,weight:p.id===trigger.id?(players.length===1?100:70):(players.length===1?0:30/others.length)}));
    const affected=weightedChoice(entries);
    state.penaltySequence={trigger,affected,team:targetTeam,entries};
    await runPenaltySequence();
  }

  function weightedChoice(items){const total=items.reduce((s,x)=>s+x.weight,0);let r=Math.random()*total;for(const x of items){r-=x.weight;if(r<0)return x.value;}return items.at(-1).value;}
  async function runPenaltySequence(){
    const s=state.penaltySequence;
    showPenaltyCutscene("Curse triggered","CURSE","☣",`${s.trigger.name} triggered a curse.`,"");
    await spinWheel(s.entries,s.affected,"AFFECTED PLAYER","70% to the triggering player • 30% shared by teammates");
    showPenaltyCutscene("Player selected","CURSE TARGET","🎯",s.affected.name,"Selecting a gameplay curse...");
    await new Promise(r=>setTimeout(r,400));
    const result=revealCurse(s.affected,s.team)||{name:"No curse available",description:"The curse pool is empty."};
    showPenaltyCutscene("Gameplay curse assigned","CURSE","☣",result.name,result.description||result.effect||"");
    els.penaltyClose.classList.remove("hidden");
  }
  function showPenaltyCutscene(stage,type,icon,title,effect){els.penaltyStage.textContent=stage;els.penaltyType.textContent=type;els.penaltyIcon.textContent=icon;els.penaltyTitle.textContent=title;els.penaltyDescription.textContent=effect||"";els.penaltyEffect.textContent="";els.penaltyOverlay.classList.remove("hidden");els.penaltyClose.classList.add("hidden");}
  function closePenalty(){els.penaltyOverlay.classList.add("hidden");state.penaltyActive=false;state.penaltySequence=null;if(state.timer.running&&!state.answerLocked)state.timer.paused=false;syncCountdownSfx();renderAll();}
  function buildWheel(entries,target,title){
    const wrap=document.createElement("div");wrap.className="wheel-stage";const canvas=document.createElement("canvas");canvas.width=620;canvas.height=620;canvas.className="penalty-wheel-canvas";const ctx=canvas.getContext("2d"),cx=310,cy=310,r=276,slice=Math.PI*2/entries.length;let angle=-Math.PI/2;const total=entries.reduce((a,e)=>a+e.weight,0)||1;
    entries.forEach((e,i)=>{ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,angle,angle+slice);ctx.closePath();ctx.fillStyle=i%2?"#24395f":"#5a3158";ctx.fill();ctx.strokeStyle="#ffffff88";ctx.lineWidth=2;ctx.stroke();ctx.save();ctx.translate(cx,cy);ctx.rotate(angle+slice/2);ctx.textAlign="right";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.font="900 20px system-ui";ctx.fillText(String(e.name||e.value).slice(0,18),r-28,-8);ctx.font="800 14px system-ui";ctx.fillStyle="#ffffffb8";ctx.fillText(`${Math.round(e.weight/total*100)}%`,r-28,16);ctx.restore();angle+=slice;});ctx.beginPath();ctx.arc(cx,cy,r+2,0,Math.PI*2);ctx.strokeStyle="#ffffff55";ctx.lineWidth=7;ctx.stroke();ctx.beginPath();ctx.arc(cx,cy,67,0,Math.PI*2);ctx.fillStyle="#0b1221";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=3;ctx.stroke();ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="900 17px system-ui";ctx.fillText(title,cx,cy);
    const pointer=document.createElement("div");pointer.className="wheel-pointer";pointer.textContent="▼";wrap.append(canvas,pointer);return {wrap,canvas};
  }
  async function spinWheel(entries,target,title,subtitle){const box=document.createElement("div");box.className="wheel-overlay-inner";box.innerHTML=`<div class="wheel-heading">${escapeHtml(title)}</div><div class="wheel-subtitle">${escapeHtml(subtitle)}</div>`;const v=buildWheel(entries,target,title);box.appendChild(v.wrap);els.penaltyEffectHost.innerHTML="";els.penaltyEffectHost.appendChild(box);els.penaltyOverlay.classList.remove("hidden");const idx=Math.max(0,entries.findIndex(e=>(e.value?.id||e.value)===(target?.id||target))),deg=360/entries.length,pad=Math.min(8,deg*.12),targetAngle=idx*deg+pad+Math.random()*Math.max(1,deg-pad*2),rotation=6*360+(360-targetAngle);v.canvas.style.transform="rotate(0deg)";v.canvas.offsetHeight;v.canvas.style.transition="transform 3.3s cubic-bezier(.08,.72,.15,1)";startWheelSpinAudio(3300);v.canvas.style.transform=`rotate(${rotation}deg)`;await new Promise(r=>setTimeout(r,3450));stopWheelSpinAudio(true);}
  function revealCurse(p,t){
    const eligible=state.curses.filter(c=>canReceiveCurse(p.id,c.id));
    if(!eligible.length)return{name:"No eligible curse",description:"This player already has every non-stackable curse. Existing curses were left unchanged."};
    const selected=randomItem(eligible);
    if(selected.id==="infection"){
      const targets=state.players.filter(target=>target.id!==p.id);
      const spreadPool=state.curses.filter(c=>c.id!=="infection"&&targets.some(target=>canReceiveCurse(target.id,c.id)));
      if(!spreadPool.length||!targets.length)return{name:"Infection fizzled",description:"No other player was eligible to receive a non-duplicate infection."};
      const spread=randomItem(spreadPool);
      const recipients=targets.filter(target=>canReceiveCurse(target.id,spread.id));
      const batchId=`infection-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
      recipients.forEach(target=>applyCurseToPlayer(spread,target,null,batchId));
      const skipped=targets.length-recipients.length;
      const description=`${spread.name} infected ${recipients.length} other player(s). ${p.name} is immune.${skipped?` ${skipped} player(s) were skipped because they had reached that curse's stack limit.`:""} Bomb stacks without a cap; Half Time stacks up to two; other curses remain non-stackable.`;
      addHistory("Infection spread",`${p.name} was immune; ${spread.name} applied to ${recipients.length} eligible player(s); ${skipped} duplicate(s) skipped`);
      renderCurseLists();
      return{name:`INFECTION • ${spread.name}`,description,effect:description};
    }
    const active=applyCurseToPlayer(selected,p,t);
    renderCurseLists();
    return{name:selected.name,description:selected.description,effect:active.displayText};
  }

  function showExplanation(note,correct,answers){
    const text=String(note||"").trim()||`Correct answer: ${answers?.[correct]||"Unknown"}`;
    renderMathText(els.explanationText,text,shouldTypesetQuestionField(text));
    els.explanation.classList.remove("hidden");
  }
  function hideExplanation(){try{window.MathJax?.typesetClear?.([els.explanationText]);}catch{}els.explanation.classList.add("hidden");els.explanationText.textContent="";}
  function renderEffects(container){
    if(!container)return;
    const cards=[];
    // Audience-facing risk cards use the same severity colors as the question screen.
    state.teams.forEach((t,i)=>{
      const chance=Math.round(currentPenaltyChance(i)*100),severity=penaltySeverity(chance);
      cards.push(`<div class="effect-card penalty-risk-card risk-${severity.key}"><div class="penalty-risk-team">${escapeHtml(teamDisplay(i))}</div><div class="penalty-risk-heading"><strong>${chance}%</strong><em>${severity.label} RISK</em></div><div class="penalty-risk-track"><i style="width:${chance}%"></i></div><small>Checked when a hint is used</small></div>`);
    });
    // Board disruptions remain visible while their board-wide effect is active.
    const boardEvent=state.scoreboardEvent;
    if(state.mode==="jeopardy"&&boardEvent?.active&&boardEvent.event){
      const remaining=Math.max(0,(Number(boardEvent.durationTurns)||0)-(Number(boardEvent.turnsElapsed)||0));
      const eventIcon={category_shuffle:"↔",value_x:"✕",mystery_mix_in:"?",fixed_value_boost:"＋",tier_rebalance:"⇅",guaranteed_multiplier:"×",high_tiers_only:"▲",category_isolation:"▣"}[boardEvent.event.effect?.type]||"✦";
      const completedTeams=Object.values(boardEvent.teamTurnCounts||{}).filter(value=>Number(value)>=Number(boardEvent.turnsPerTeam||0)).length;
      const totalTeams=(boardEvent.teamIds||[]).length;
      cards.push(`<div class="effect-card effect-card-board-event"><div class="effect-card-kicker">ACTIVE BOARD DISRUPTION</div><strong><span class="effect-icon" aria-hidden="true">${eventIcon}</span>${escapeHtml(boardEvent.event.name)}</strong><span>${escapeHtml(boardEvent.event.description||eventEffectText(boardEvent.event))}</span><div class="effect-progress-track"><i style="width:${Math.min(100,Math.max(0,100*(Number(boardEvent.turnsElapsed)||0)/Math.max(1,Number(boardEvent.durationTurns)||1)))}%"></i></div><small>${remaining} eligible team turns remaining • ${completedTeams}/${totalTeams} teams completed their share</small></div>`);
    }
    // Normal Events are question-scoped and therefore disappear as soon as the question is left.
    if(state.currentEvent && state.currentSource==="jeopardy")cards.push(`<div class="effect-card"><strong>EVENT • ${escapeHtml(state.currentEvent.name)}</strong><span>${escapeHtml(eventEffectText(state.currentEvent))}</span><small>Question-scoped • triggered at ${Math.round(state.currentEventTriggerChance*100)}%</small></div>`);
    if(state.mode==="representative")cards.push(`<div class="effect-card"><strong>WWTBAM</strong><span>${state.representative.lives} lives</span><small>Base revive: ${state.representative.baseReviveAvailable?"READY":"USED"}</small></div>`);
    container.innerHTML=cards.join("")||'<div class="empty-state">No active effects.</div>';
  }
  function curseDetailsHtml(c){
    const p=player(c.targetPlayer); const t=state.teams.find(x=>x.id===c.teamId);
    const definition=state.curses.find(x=>x.id===c.curseId);
    return `<div class="curse-detail-card"><span class="eyebrow">ACTIVE GAMEPLAY CURSE</span><h2>${escapeHtml(definition?.name||c.curseId||"Curse")}</h2><p>${escapeHtml(definition?.description||"Gameplay effect")}</p><div class="curse-detail-meta"><strong>${escapeHtml(p?.name||"Unknown player")}</strong><span>${escapeHtml(t?teamDisplay(t):"Unassigned")}</span></div><div class="curse-detail-effect">${escapeHtml(c.displayText)}</div><small>Breaks after 8 correct answers, 4 correct in a row, or 15 of this player's turns. Progress: ${Number(c.correctCount)||0}/8 correct • ${Number(c.consecutiveCorrect)||0}/4 streak • ${Number(c.turnsElapsed)||0}/15 turns.</small></div>`;
  }
  function openCurseDetails(c=null){
    const target=c||state.activeCurses.find(x=>x.targetPlayer===state.selectedCursePlayerId)||state.activeCurses[0];
    const modal=document.querySelector("#curse-details-modal"),body=document.querySelector("#curse-details-body");
    if(!modal||!body)return;
    if(target) body.innerHTML=curseDetailsHtml(target);
    else body.innerHTML='<div class="empty-state">No active curses.</div>';
    modal.classList.remove("hidden");
  }
  function renderCurseList(){
    const iconByCurse={
      "fading-question":"◉","fading-answers":"▤","value-roulette":"🎡",
      "virus":"☣","bomb":"✹","half-time":"◷","possessed-cursor":"⌖","dud":"∅",
      "coin-flip":"◐","double-roll":"⚄","infection":"☢"
    };
    const containers=[els.jeopardyCurses,els.repCurses,els.questionCurses].filter(Boolean);
    containers.forEach(container=>{
      container.innerHTML="";
      const heading=container.closest(".sidebar-section")?.querySelector(".sidebar-heading-row span");
      if(heading)heading.textContent=state.activeCurses.length?`ACTIVE • ${state.activeCurses.length}`:"ACTIVE";
      if(!state.activeCurses.length){container.innerHTML='<div class="empty-state curse-empty-state"><span aria-hidden="true">✧</span><strong>Clear board</strong><small>No active gameplay curses.</small></div>';return;}
      state.activeCurses.forEach(c=>{
        const definition=state.curses.find(item=>item.id===c.curseId);
        const target=player(c.targetPlayer);
        const currentTarget=c.targetPlayer===currentQuestionPlayerId()||c.targetPlayer===state.currentPlayerId;
        const total=Number(c.correctCount)||0,streak=Number(c.consecutiveCorrect)||0,turns=Number(c.turnsElapsed)||0;
        const stackCount=curseStackCount(c.targetPlayer,c.curseId);
        const stackLabel=c.curseId==="half-time"&&stackCount>1?` ×${stackCount}`:"";
        const d=document.createElement("button");
        d.type="button";
        d.className=`curse-row curse-row-enhanced${currentTarget?" is-current-target":""}`;
        d.setAttribute("aria-label",`${definition?.name||c.curseId} affecting ${target?.name||"Player"}. ${total} of 8 total correct answers, ${streak} of 4 consecutive, ${turns} of 15 turns.`);
        d.innerHTML=`<span class="curse-row-icon" aria-hidden="true">${iconByCurse[c.curseId]||"✦"}</span><span class="curse-row-body"><span class="curse-row-title"><strong>${escapeHtml(definition?.name||c.curseId||"Gameplay Curse")}${stackLabel}</strong>${currentTarget?'<em>YOUR TURN</em>':''}</span><span class="curse-row-target">${escapeHtml(target?.name||"Player")} · ${escapeHtml(teamDisplayById(c.teamId))}</span><span class="curse-row-progress-label"><small>${total}/8 correct</small><small>${streak}/4 streak</small><small>${turns}/15 turns</small></span><span class="curse-progress-track"><i style="width:${Math.min(100,total/8*100)}%"></i><b style="width:${Math.min(100,streak/4*100)}%"></b><em style="width:${Math.min(100,turns/15*100)}%"></em></span></span><span class="curse-row-chevron" aria-hidden="true">›</span>`;
        d.title=definition?.description||"View curse details";
        d.onclick=()=>openCurseDetails(c);
        container.appendChild(d);
      });
      const view=document.createElement("button");view.type="button";view.className="curse-view-button";view.textContent=`VIEW ALL CURSE DETAILS · ${state.activeCurses.length}`;view.onclick=()=>openCurseDetails();container.appendChild(view);
    });
  }
  function renderCurseLists(){ renderCurseList(); }

  function startTimer(seconds,mode="normal"){
    stopTimer();
    let adjustedSeconds=Math.max(0,Math.ceil(Number(seconds)||0));
    if(isJeopardyQuestionSource())adjustedSeconds=applyHalfTimeDuration(adjustedSeconds,currentQuestionPlayerId());
    state.timer.remaining=adjustedSeconds; state.timer.mode=mode; state.timer.running=true; state.timer.paused=false; state.timer.expired=false; renderQuestionTimer();
    state.timer.id=setInterval(()=>{
      if(!state.timer.running||state.timer.paused)return;
      state.timer.remaining=Math.max(0,state.timer.remaining-1);
      if(state.timer.remaining<=0){state.timer.running=false;state.timer.expired=true;state.timer.paused=false;renderQuestionTimer();if(state.timer.id)clearInterval(state.timer.id);state.timer.id=null;handleTimeout();return;}
      checkPossessedCursorSecond();
      renderQuestionTimer();
    },1000);
  }

  function startStealTimer(remainingBeforeAnswer){ const base=Math.max(0,Number(remainingBeforeAnswer ?? state.timer.remaining)); startTimer(base+10,"steal"); }

  function stopTimer(){if(state.timer.id)clearInterval(state.timer.id);state.timer.id=null;state.timer.running=false;state.timer.paused=false;stopCountdownSfx();clearCurseLetterInterval();}

  function renderQuestionTimer(){
    let t=$("#runtime-timer");if(!t){t=document.createElement("div");t.id="runtime-timer";t.className="runtime-timer";els.questionActions?.prepend(t);}if(!t)return;
    const total=Math.max(0,Number(state.timer.remaining)||0),mm=String(Math.floor(total/60)).padStart(2,"0"),ss=String(total%60).padStart(2,"0");t.textContent=`TIME ${mm}:${ss}`;t.classList.toggle("warning",state.timer.running&&total<=10);t.classList.toggle("expired",state.timer.expired);
    syncCountdownSfx();
  }

  function renderQuestionTimerText(){ renderQuestionTimer(); }

  function handleTimeout(){
    if(!state.currentQuestion||state.answerLocked)return; state.answerLocked=true; [...els.answerGrid.children].forEach(b=>b.disabled=true); const q=state.currentQuestion;
    audioTimeoutCue();
    if(state.currentSource==="birthday"){
      const streakKey=teamKey(state.questionOwnerTeamIndex??state.currentTeamIndex);
      state.birthdayRound.streaks[streakKey]=0;
      const timeoutPlayer=state.currentAnsweringPlayerId||state.currentPlayerId;
      if(timeoutPlayer&&state.playerStats[timeoutPlayer])state.playerStats[timeoutPlayer].attempts++;
      addHistory("Birthday Boy timeout",`${teamDisplay(state.questionOwnerTeamIndex)}: streak reset`);
      const sub=q.questions[state.birthdayRound.subIndex];
      showExplanation(sub?.note,sub?.correctAnswer,sub?.answers);
      if(state.birthdayRound.subIndex<q.questions.length-1)showQuestionContinue("Next Birthday Question");
      else finishBirthdaySelection();
      renderQuestionTimer();
      return;
    }
    if(state.currentSource==="representative"){ showExplanation(q.note,q.correctAnswer,q.answers); loseRepresentativeLife("Time expired"); showQuestionContinue(state.representative.runEnded?"Finish Run":"Continue");renderRepresentativeStatus(els.questionWwtbamStatus);return; }
    if(state.stealAvailable){const stealLoss=questionPointPenalty(q.score);applyScoreDelta(state.currentTeamIndex,-stealLoss,"Steal timeout");const stealPid=state.currentAnsweringPlayerId||state.currentPlayerId;if(stealPid){state.playerStats[stealPid].lost+=stealLoss;recordCurseAnswer(stealPid,false);}state.stealAvailable=false;state.stealTeamIndex=null;addHistory("Steal timeout",`${teamDisplay(state.currentTeamIndex)}: -${formatScore(stealLoss)}`);toast(`Steal time expired: -${formatScore(stealLoss)}.`);finishNormalResolution();return;}
    const timeoutLoss=questionPointPenalty(q.score);applyScoreDelta(state.questionOwnerTeamIndex,-timeoutLoss,"Timeout");addHistory("Timeout",`${teamDisplay(state.questionOwnerTeamIndex)}: -${formatScore(timeoutLoss)}`);const pid=state.currentAnsweringPlayerId||state.currentPlayerId;if(pid){state.playerStats[pid].attempts++;state.playerStats[pid].lost+=timeoutLoss;}recordCurseAnswer(pid,false);finishNormalResolution();
  }

  function forceEndQuestion(){
    if(!state.currentQuestion||state.answerLocked)return;
    const q=state.currentQuestion,source=state.currentSource;
    if((source==="jeopardy"||source==="jeopardy_board_mystery")&&state.scoreboardEvent.active){
      resolveScoreboardEventPlayerTurn(state.currentPlayerId,state.questionOwnerTeamIndex??state.currentTeamIndex);
    }
    if(source==="birthday"){
      const selectedIds=String(q.id||"").split("+");
      selectedIds.slice(state.birthdayRound.subIndex+1).forEach(id=>state.usedBirthdayQuestionIds.delete(id));
    }else{
      state.usedQuestionIds.add(String(q.id));
    }
    stopTimer();closeAllTransientOverlays();
    state.currentQuestion=null;state.currentSource=null;state.currentEvent=null;state.currentEventTriggerChance=BASE_EVENT_CHANCE;state.currentEventValue=0;
    state.answerLocked=true;state.resolutionComplete=false;state.stealAvailable=false;state.stealTeamIndex=null;state.wager={active:false,locked:false,amount:0};
    addHistory("Question force-ended",`${q.category} • ${formatScore(q.score)} • permanently used; no score or question progress`);
    toast("Question force-ended. It was used without changing the score.");
    if(source==="representative"){
      state.representative.questionIndex=Math.max(0,state.representative.questionIndex-1);
      renderRepresentativeMode();showScreen(screens.categories);
    }else if(source==="birthday"){
      state.birthday.active=false;
      if(birthdayQuestionsRemaining()===0){completeBirthdayFinale();return;}
      advanceTurn("birthday");
      renderJeopardy();showScreen(screens.jeopardy);
    }else{
      renderJeopardy();showScreen(screens.jeopardy);
    }
  }

  function continueQuestion(){
    if(!state.currentQuestion||!state.answerLocked)return;
    closeEventOverlay();
    if(!state.currentQuestion)return;
    if(state.currentSource==="birthday"){
      const activeRound=state.currentQuestion;
      const questionCount=Array.isArray(activeRound?.questions)?activeRound.questions.length:0;
      if(state.birthdayRound.subIndex<questionCount-1){
        state.birthdayRound.subIndex++;
        renderBirthdayQuestion();
        startTimer(BIRTHDAY_TIMER_SECONDS,"birthday");
        return;
      }
      state.currentQuestion=null;
      state.currentSource=null;
      stopTimer();
      if(activeRound?.isBirthdayFinale){
        state.birthday.active=false;
        if(birthdayQuestionsRemaining()===0){
          completeBirthdayFinale();
          return;
        }
        addHistory("Birthday Boy selection completed",`${state.birthday.name}: ${state.birthday.correctCount}/${state.birthday.totalQuestions} correct so far • ${birthdayQuestionsRemaining()} questions left`);
        advanceTurn("birthday");
        renderJeopardy();
        showScreen(screens.jeopardy);
        return;
      }
      finishIfComplete("birthday");
      return;
    }
    const completedSource=state.currentSource;
    const wasRep=completedSource==="representative"; const repFinished=state.representative.runEnded||state.representative.questionIndex>=10; state.currentQuestion=null;state.currentSource=null;stopTimer();
    if(wasRep){if(repFinished)return finishRepresentativeRun("run ended");return openRepresentativeQuestion();}
    // The optional Birthday Finale is the configured post-question-cap ending.
    // It takes precedence over ordinary score/question win conditions once the
    // selected normal-question limit is reached.
    if(state.birthday.name && state.normalAnswered>=state.settings.normalQuestionLimit){
      advanceTurn(completedSource);
      renderJeopardy();showScreen(screens.jeopardy);
      const hadMystery=showPendingMysteryUnlockPopup();if(!hadMystery)showPendingScoreboardEventPopup();
      return;
    }
    if(gameComplete()){if(state.scoreboardEvent.active)endScoreboardEvent("game completed");showResults();const hadMystery=showPendingMysteryUnlockPopup();if(!hadMystery)showPendingScoreboardEventPopup();return;}
    advanceTurn(completedSource);renderJeopardy();showScreen(screens.jeopardy);const hadMystery=showPendingMysteryUnlockPopup();if(!hadMystery)showPendingScoreboardEventPopup();
  }

  function finishIfComplete(completedSource=null){if(gameComplete()){if(state.scoreboardEvent.active)endScoreboardEvent("game completed");showResults();}else{advanceTurn(completedSource);renderJeopardy();showScreen(screens.jeopardy);}}

  function renderScoreboard(container){if(!container)return;container.innerHTML="";state.teams.forEach((t,i)=>{const d=document.createElement("div");d.dataset.teamIndex=String(i);d.className=`score-card ${i===state.currentTeamIndex?"active":""}`;d.innerHTML=`<div class="score-card-head"><span>${escapeHtml(teamDisplay(i))}</span><strong>${formatScore(t.score)}</strong></div>`;d.addEventListener("click",()=>{state.currentTeamIndex=i;renderScoreboard(container);renderCurseLists();renderHintRiskPanels();});container.appendChild(d);});}

  function statRows(){return state.players.map(p=>{const s=state.playerStats[p.id]||{attempts:0,correct:0,gained:0,lost:0,hints:0,fiftyFifty:0,penaltiesTriggered:0};return{p,s,accuracy:s.attempts?100*s.correct/s.attempts:0,team:playerTeamLabel(p)};});}

  function renderLeaderboard(container){if(!container)return;const rows=[...state.teams].sort((a,b)=>b.score-a.score);container.innerHTML=`<div class="leaderboard-compact">${rows.map((t,i)=>`<div class="leader-row"><span>${i+1}</span><span>${escapeHtml(teamDisplay(t))}</span><strong>${formatScore(t.score)}</strong></div>`).join("")}</div><button class="leaderboard-open" type="button">Open Detailed Leaderboard</button>`;container.querySelector(".leaderboard-open")?.addEventListener("click",openLeaderboardModal);}

  function detailedLeaderboardHtml(){
    const rows=statRows();
    const make=(title,sort,fmt,filter=()=>true)=>{const x=rows.filter(filter).sort(sort);return `<section class="detail-board"><h3>${title}</h3>${x.length?x.map((r,i)=>`<div class="detail-row"><span>${i+1}</span><div><strong>${escapeHtml(r.p.name)}</strong><small>${escapeHtml(r.team)}</small></div><span>${fmt(r)}</span></div>`).join(""):"<div class='empty-state'>No data yet.</div>"}</section>`;};
    const teamBoards=state.teams.map((t,i)=>{const members=t.playerIds.map(player).filter(Boolean);return `<section class="detail-board team-detail"><h3>${escapeHtml(teamDisplay(i))}</h3><div class="team-stat-line"><span>Score</span><strong>${formatScore(t.score)}</strong></div><details><summary>Players ${members.length}</summary><div class="team-member-list">${members.length?members.map(p=>`<button type="button" class="team-member" data-player-detail="${p.id}"><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.ageGroup)}</small></button>`).join(""):"<div class='empty-state'>No players.</div>"}</div></details></section>`;}).join("");
    return `<div class="detail-grid">${teamBoards}${make("CONTRIBUTION",(a,b)=>b.s.gained-a.s.gained,r=>formatScore(r.s.gained),r=>r.s.gained>0)}${make("ACCURACY",(a,b)=>b.accuracy-a.accuracy,r=>`${r.accuracy.toFixed(1)}%`,r=>r.s.attempts>0)}${make("MOST LOST",(a,b)=>b.s.lost-a.s.lost,r=>`-${formatScore(r.s.lost).slice(1)}`,r=>r.s.lost>0)}${make("MOST HINTS USED",(a,b)=>b.s.hints-a.s.hints,r=>String(r.s.hints),r=>r.s.hints>0)}</div>`;
  }

  function openLeaderboardModal(){if(!els.leaderboardModal)return;els.leaderboardModalBody.innerHTML=detailedLeaderboardHtml();els.leaderboardModal.classList.remove("hidden");els.leaderboardModalBody.querySelectorAll("[data-player-detail]").forEach(b=>b.addEventListener("click",()=>{const p=player(b.dataset.playerDetail);state.selectedCursePlayerId=p?.id||null;toast(p?`${p.name} selected.`:"Player selected.");renderCurseLists();}));}

  function closeLeaderboardModal(){els.leaderboardModal?.classList.add("hidden");}
  function openRosterModal(){if(!els.rosterModal)return;els.rosterBody.innerHTML=state.teams.map((t,i)=>{const members=t.playerIds.map(player).filter(Boolean);return `<section class="roster-team"><h2>${escapeHtml(teamDisplay(i))}</h2>${members.length?members.map(p=>`<div class="roster-player"><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(p.ageGroup)}</span></div>`).join(""):"<div class='empty-state'>No players assigned.</div>"}</section>`;}).join("")+(()=>{const u=state.players.filter(p=>!p.teamId);return u.length?`<section class="roster-team"><h2>Unassigned</h2>${u.map(p=>`<div class="roster-player"><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(p.ageGroup)}</span></div>`).join("")}</section>`:"";})();els.rosterModal.classList.remove("hidden");}
  function closeRosterModal(){els.rosterModal?.classList.add("hidden");}
  function openEventWeightsModal(){if(!els.eventWeightsModal||!els.eventWeightsBody)return;els.eventWeightsBody.innerHTML=NORMAL_VALUES.map(v=>`<section class="weight-tier"><h3>${formatScore(v)}</h3>${state.events.map(e=>`<div class="weight-row"><span>${escapeHtml(e.name||e.id)}</span><strong>${eventWeight(e,v)}</strong></div>`).join("")||'<div class="empty-state">No events loaded.</div>'}</section>`).join("");els.eventWeightsModal.classList.remove("hidden");}
  function closeEventWeightsModal(){els.eventWeightsModal?.classList.add("hidden");}
  function renderHistory(container){if(!container)return;container.innerHTML=state.history.slice(0,18).map(h=>`<div class="history-row"><strong>${escapeHtml(h.type)}</strong><span>${escapeHtml(h.text)}</span><small>${escapeHtml(h.time)}</small></div>`).join("")||'<div class="empty-state">No history yet.</div>';}
  function renderHistoryAll(){renderHistory(els.jeopardyHistory);renderHistory(els.repHistory);renderHistory(els.questionHistory);}
  function renderAll(){renderJeopardyTopScores();renderScoreboard(els.jeopardyScoreboard);renderScoreboard(els.repScoreboard);renderScoreboard(els.questionScoreboard);renderEffects(els.jeopardyEffects);renderEffects(els.repEffects);renderEffects(els.questionEffects);renderCurseLists();renderLeaderboard(els.jeopardyLeaderboard);renderLeaderboard(els.repLeaderboard);renderLeaderboard(els.questionLeaderboard);renderHistoryAll();renderHintRiskPanels();renderRepresentativeStatus(els.repStatus);renderRepresentativeStatus(els.questionWwtbamStatus);renderLifelineActions();}

  function renderRepresentativeMode(){
    renderScoreboard(els.repScoreboard);renderLeaderboard(els.repLeaderboard);renderHistory(els.repHistory);renderEffects(els.repEffects);renderCurseList();renderRepresentativeStatus(els.repStatus);
    renderTurnBanner();els.repGrid.innerHTML="";
    for(const c of categories()){const b=document.createElement("button");b.type="button";b.className="category-button";b.disabled=state.representative.usedCategories.has(c);b.innerHTML=`<span>${escapeHtml(c)}</span><small>${b.disabled?"Completed":"Start 10-question run"}</small>`;if(!b.disabled)b.onclick=()=>startRepresentativeRun(c);els.repGrid.appendChild(b);}
  }
  function lifelineStateLabel(status){
    return ({available:"AVAILABLE",used:"USED",broken:"BROKEN",broken_after_use:"BROKEN • USED"})[status] || String(status||"").toUpperCase();
  }
  function renderRepresentativeStatus(container){
    if(!container)return;
    const isRep = state.mode === "representative" && (container === els.repStatus || state.currentSource === "representative");
    if(!isRep){container.innerHTML="";container.classList.add("hidden");return;}
    container.classList.remove("hidden");
    const r=state.representative;
    container.innerHTML=`<div class="wwt-status-grid"><div class="lifeline-card ${r.lifelines.fiftyFifty} ${r.selectedLifeline==="fiftyFifty"?"selected":""}" data-lifeline="fiftyFifty" tabindex="0" role="button"><strong>50/50</strong><span>${lifelineStateLabel(r.lifelines.fiftyFifty)}</span></div><div class="lifeline-card ${r.lifelines.callAudience} ${r.selectedLifeline==="callAudience"?"selected":""}" data-lifeline="callAudience" tabindex="0" role="button"><strong>Call Audience</strong><span>${lifelineStateLabel(r.lifelines.callAudience)}</span></div><div class="life-card"><strong>${r.lives}/${r.maxLives}</strong><span>LIVES</span></div><div class="life-card"><strong>${r.baseReviveAvailable?"READY":"USED"}</strong><span>BASE REVIVE</span></div></div><div class="status-help">Click one lifeline to select it. Press <b>Enter</b> to use the selected lifeline or <b>B</b> to break it as host.</div>`;
    container.querySelectorAll("[data-lifeline]").forEach(b=>b.addEventListener("click",()=>{r.selectedLifeline=b.dataset.lifeline;renderRepresentativeStatus(container);renderLifelineActions();}));
  }
  function useRepresentative5050(){
    if(state.currentSource!=="representative"||state.answerLocked)return; const r=state.representative;if(r.lifelines.fiftyFifty!=="available")return toast("50/50 is no longer available.");const q=state.currentQuestion;const wrong=shuffle([0,1,2,3].filter(i=>i!==q.correctAnswer)).slice(0,2);wrong.forEach(i=>{els.answerGrid.children[i]?.classList.add("hint-removed");if(els.answerGrid.children[i])els.answerGrid.children[i].disabled=true;});r.lifelines.fiftyFifty="used";r.selectedLifeline=null;addHistory("WWTBAM 50/50 used",`${player(state.currentAnsweringPlayerId||state.currentPlayerId)?.name||"Player"}`);renderRepresentativeStatus(els.questionWwtbamStatus);renderLifelineActions();
  }
  function useCallAudience(){
    if(state.currentSource!=="representative"||state.answerLocked)return; const r=state.representative;if(r.lifelines.callAudience!=="available")return toast("Call Audience is no longer available.");const q=state.currentQuestion;const correct=q.correctAnswer;const weights=[randomInt(5,15),randomInt(5,15),randomInt(5,15),randomInt(5,15)];weights[correct]+=35;const total=weights.reduce((a,b)=>a+b,0);const votes=weights.map(x=>Math.round(100*x/total));const diff=100-votes.reduce((a,b)=>a+b,0);votes[correct]+=diff;r.lifelines.callAudience="used";r.audienceUsed=true;addHistory("WWTBAM Call Audience used",`${player(state.currentAnsweringPlayerId||state.currentPlayerId)?.name||"Player"}`);if(els.audienceBody)els.audienceBody.innerHTML=`<div class="audience-question">Audience poll</div>${votes.map((v,i)=>`<div class="audience-row"><strong>${String.fromCharCode(65+i)}</strong><div><span style="width:${v}%"></span></div><b>${v}%</b></div>`).join("")}`;els.audienceOverlay?.classList.remove("hidden");renderRepresentativeStatus(els.questionWwtbamStatus);renderLifelineActions();
  }
  function breakRepresentativeLifeline(){
    const r=state.representative,type=r.selectedLifeline;if(!type)return toast("Select a WWTBAM lifeline first.");
    const status=r.lifelines[type],label=type==="fiftyFifty"?"50/50":"Call Audience";
    if(status==="available"){
      r.lifelines[type]="broken";
      addHistory("WWTBAM lifeline broken",`${label} • available lifeline lost`);
      toast(`${label} is broken.`);
    }else if(status==="used"){
      r.lifelines[type]="broken_after_use";
      loseRepresentativeLife(`${label} was already used when broken`);
      toast(`${label} was already used. One life was consumed.`);
    }else{
      toast(`${label} has already been removed from play.`);
    }
    r.selectedLifeline=null;renderRepresentativeStatus(els.repStatus);renderRepresentativeStatus(els.questionWwtbamStatus);renderLifelineActions();
  }
  function loseRepresentativeLife(reason){
    const r=state.representative; if(r.lives>1){r.lives--;addHistory("WWTBAM life lost",`${reason} • ${r.lives} lives remain`);return;}
    if(r.baseReviveAvailable){r.baseReviveAvailable=false;r.baseReviveUsed=true;r.lives=1;addHistory("WWTBAM base revive",`${reason} • revived to 1 life`);return;}
    r.lives=1;addHistory("WWTBAM life floor",`${reason} • lives remain at 1`);
  }
  function renderLifelineActions(){
    if(!els.lifelineActions)return;
    if(state.currentSource!=="representative"){els.lifelineActions.innerHTML="";return;}
    els.lifelineActions.innerHTML='<div class="status-help lifeline-help">Select a lifeline above • <b>Enter</b> use • <b>B</b> break</div>';
  }
  function startRepresentativeRun(c){if(state.representative.usedCategories.has(c))return;state.representative.usedCategories.add(c);state.representative.category=c;state.representative.questionIndex=0;state.representative.winnings=0;state.representative.safeWinnings=0;state.representative.runEnded=false;state.representative.lives=3;state.representative.maxLives=3;state.representative.baseReviveAvailable=true;state.representative.baseReviveUsed=false;state.representative.lifelines={fiftyFifty:"available",callAudience:"available"};state.representative.selectedLifeline=null;state.representative.audienceUsed=false;openRepresentativeQuestion();}

  function openRepresentativeQuestion(){
    if(state.representative.questionIndex>=10)return finishRepresentativeRun("completed");const avail=state.normalQuestions.filter(q=>q.category===state.representative.category&&!state.usedQuestionIds.has(q.id));if(!avail.length)return finishRepresentativeRun("no questions remain");
    const sorted=[...avail].sort((a,b)=>a.score-b.score);const q=sorted[Math.min(sorted.length-1,Math.floor((state.representative.questionIndex/9)*(sorted.length-1)))];state.representative.questionIndex++;state.usedQuestionIds.add(q.id);openQuestion(q,"representative");renderRepresentativeLadder();
  }

  function renderRepresentativeLadder(){const host=$("#representative-question-ladder");if(!host)return;host.innerHTML=`<div class="millionaire-ladder-panel"><strong>Question ${state.representative.questionIndex}/10</strong><div class="ladder-grid">${REPRESENTATIVE_LADDER.map((v,i)=>`<span class="${i===state.representative.questionIndex-1?"current":""}">${formatScore(v)}</span>`).join("")}</div></div>`;}
  function finishRepresentativeRun(reason){state.representative.runEnded=true;state.currentQuestion=null;state.currentSource=null;stopTimer();closeAllTransientOverlays();addHistory("WWTBAM run ended",`${reason}; ${formatScore(state.representative.winnings)} • ${state.representative.lives} lives`);if(state.representative.usedCategories.size>=categories().length)return showResults();advanceTurn();renderRepresentativeMode();showScreen(screens.categories);}

  function renderResults(){const rs=$("#results-summary");if(rs)rs.textContent=`${winConditionLabel()} • ${state.normalAnswered}/${state.settings.normalQuestionLimit} normal questions completed${state.birthday.completed?` • ${state.birthday.name}: ${state.birthday.correctCount}/${state.birthday.totalQuestions} Birthday Boy questions correct (${state.birthday.mode} mode)` : ""}`;els.resultsList.innerHTML="";[...state.teams].sort((a,b)=>b.score-a.score).forEach((t,i)=>{const d=document.createElement("div");d.className="result-row";d.innerHTML=`<span>${i+1}</span><strong>${escapeHtml(teamDisplay(t))}</strong><b>${formatScore(t.score)}</b>`;els.resultsList.appendChild(d);});}

  function showResults(){stopTimer();closeEventOverlay();state.gameStarted=false;renderResults();showScreen(screens.results);}



  function tokenizeMath(expr){
    const source=String(expr);if(source.length>240)throw new Error("Expression is too long (240 character limit).");const normalized=source.replace(/([a-zA-Z0-9)])([⁰¹²³⁴⁵⁶⁷⁸⁹])/g,"$1^$2").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g,c=>String("⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c))).replace(/[×·]/g,"*").replace(/÷/g,"/").replace(/π/g,"pi");
    const tokens=normalized.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z_]+|[()+\-*/^,]/g)||[];
    const compact=normalized.replace(/\s+/g,"");if(tokens.length>160)throw new Error("Expression is too complex.");if(tokens.join("")!==compact)throw new Error("Unsupported character or expression syntax.");
    const out=[];for(let i=0;i<tokens.length;i++){const t=tokens[i],prev=out[out.length-1],prevIsValue=prev&&(/^(?:\d|\.)/.test(prev)||["x","pi","e",")"].includes(prev)),nextStartsValue=/^(?:\d|\.|[a-zA-Z(])/.test(t),isFunctionCall=/^[a-zA-Z_]+$/.test(prev||"")&&t==="(";if(prevIsValue&&nextStartsValue&&!isFunctionCall)out.push("*");out.push(t);}return out;
  }
  function evaluateMath(expr,xValue=0){
    const ts=tokenizeMath(expr);let i=0;const peek=()=>ts[i],take=()=>ts[i++];
    const constants={pi:Math.PI,e:Math.E};const funcs={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,sqrt:Math.sqrt,abs:Math.abs,log:Math.log10,ln:Math.log,exp:Math.exp,floor:Math.floor,ceil:Math.ceil,round:Math.round};
    function primary(){const t=peek();if(t==="("){take();const v=add();if(take()!==")")throw new Error("Missing closing parenthesis.");return v;}if(t&&/^\d/.test(t)){take();return Number(t);}if(t&&/^[a-zA-Z_]+$/.test(t)){take();if(t==="x")return xValue;if(t in constants)return constants[t];if(funcs[t]){if(take()!=="(")throw new Error(`${t} requires parentheses.`);const v=add();if(take()!==")")throw new Error("Missing function parenthesis.");return funcs[t](v);}throw new Error(`Unknown symbol: ${t}`);}throw new Error("Expected a number, x, constant, or function.");}
    function power(){let a=primary();if(peek()==="^"){take();a=Math.pow(a,unary());}return a;}
    function unary(){if(peek()==="+"){take();return unary();}if(peek()==="-"){take();return -unary();}return power();}
    function mul(){let a=unary();while(peek()==="*"||peek()==="/"){const op=take(),b=unary();a=op==="*"?a*b:a/b;}return a;}
    function add(){let a=mul();while(peek()==="+"||peek()==="-"){const op=take(),b=mul();a=op==="+"?a+b:a-b;}return a;}
    if(!ts.length)throw new Error("Enter an expression.");const result=add();if(i!==ts.length)throw new Error(`Unexpected token: ${peek()}`);if(!Number.isFinite(result))throw new Error("Result is not a finite real number.");return result;
  }
  function calculateDisplay(){try{const result=evaluateMath(els.calcInput?.value||"");if(els.calcOutput)els.calcOutput.textContent=Number(result.toPrecision(12)).toString();}catch(e){if(els.calcOutput)els.calcOutput.textContent=e.message;}}
  function openMathTools(){if(state.timer.running)state.timer.paused=true;syncCountdownSfx();els.mathToolsModal?.classList.remove("hidden");if(els.graphCanvas)plotGraph();}
  function closeMathTools(){els.mathToolsModal?.classList.add("hidden");if(state.timer.running&&!state.answerLocked&&els.eventOverlay?.classList.contains("hidden"))state.timer.paused=false;syncCountdownSfx();}
  function plotGraph(){
    const canvas=els.graphCanvas;if(!canvas)return;const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;const xmin=Number(els.graphXMin?.value??-10),xmax=Number(els.graphXMax?.value??10),ymin=Number(els.graphYMin?.value??-10),ymax=Number(els.graphYMax?.value??10);
    if(!(xmax>xmin&&ymax>ymin)||xmax-xmin>200||ymax-ymin>200){toast("Use increasing graph bounds with a maximum span of 200 on each axis.");return;}
    ctx.clearRect(0,0,w,h);ctx.fillStyle="#0b1220";ctx.fillRect(0,0,w,h);const X=x=>(x-xmin)/(xmax-xmin)*w,Y=y=>h-(y-ymin)/(ymax-ymin)*h;
    const tickStep=span=>{const raw=span/10,pow=Math.pow(10,Math.floor(Math.log10(raw))),scaled=raw/pow;return (scaled<2?1:scaled<5?2:5)*pow;};const sx=tickStep(xmax-xmin),sy=tickStep(ymax-ymin);
    ctx.strokeStyle="#202d45";ctx.lineWidth=1;for(let x=Math.ceil(xmin/sx)*sx;x<=xmax;x+=sx){ctx.beginPath();ctx.moveTo(X(x),0);ctx.lineTo(X(x),h);ctx.stroke();}for(let y=Math.ceil(ymin/sy)*sy;y<=ymax;y+=sy){ctx.beginPath();ctx.moveTo(0,Y(y));ctx.lineTo(w,Y(y));ctx.stroke();}
    ctx.strokeStyle="#9aa9c2";ctx.lineWidth=1.5;if(xmin<=0&&xmax>=0){ctx.beginPath();ctx.moveTo(X(0),0);ctx.lineTo(X(0),h);ctx.stroke();}if(ymin<=0&&ymax>=0){ctx.beginPath();ctx.moveTo(0,Y(0));ctx.lineTo(w,Y(0));ctx.stroke();}
    ctx.fillStyle="#8493ad";ctx.font="12px ui-monospace,monospace";ctx.textAlign="center";for(let x=Math.ceil(xmin/sx)*sx;x<=xmax;x+=sx){const py=ymin<=0&&ymax>=0?Math.min(h-5,Math.max(14,Y(0)+18)):h-5;ctx.fillText(Number(x.toPrecision(4)).toString(),X(x),py);}ctx.textAlign="left";for(let y=Math.ceil(ymin/sy)*sy;y<=ymax;y+=sy){if(Math.abs(y)<1e-10)continue;const px=xmin<=0&&xmax>=0?Math.min(w-34,Math.max(4,X(0)+7)):6;ctx.fillText(Number(y.toPrecision(4)).toString(),px,Math.max(13,Math.min(h-5,Y(y)-4)));}
    const expressions=String(els.graphExpression?.value||"x^2").split(/[;\n]+/).map(x=>x.trim()).filter(Boolean);const colors=["#8b7cff","#55c8ff","#38d39f","#ffc857"];
    expressions.slice(0,4).forEach((expr,idx)=>{const expressionBody=expr.replace(/^(?:y|f\(x\))\s*=\s*/i,"");ctx.strokeStyle=colors[idx];ctx.lineWidth=2.5;ctx.beginPath();let started=false,lastY=null;for(let px=0;px<=w;px+=2){const xv=xmin+px/w*(xmax-xmin);let yv;try{yv=evaluateMath(expressionBody,xv);}catch{started=false;lastY=null;continue;}if(!Number.isFinite(yv)||yv<ymin-100*(ymax-ymin)||yv>ymax+100*(ymax-ymin)){started=false;lastY=null;continue;}const py=Y(yv);if(!started||Math.abs(yv-lastY)>(ymax-ymin)*0.8){ctx.moveTo(px,py);started=true;}else ctx.lineTo(px,py);lastY=yv;}ctx.stroke();});
    if(els.graphLegend)els.graphLegend.innerHTML=expressions.slice(0,4).map((expr,i)=>`<span><i style="background:${colors[i]}"></i>${escapeHtml(prettyMath(expr))}</span>`).join("");
  }

  function bind(){
    document.addEventListener("pointerdown",()=>{if(audioState.enabled&&audioState.volume>0)ensureAudio();},{passive:true});
    els.buttonJeopardy?.addEventListener("click",()=>{ensureAudio();audioTone(440,0.12,0.035,"sine");resetForNewGame();openSetup("jeopardy");});
    els.buttonRepresentative?.addEventListener("click",()=>{ensureAudio();audioTone(440,0.12,0.035,"sine");resetForNewGame();openSetup("representative");});
    $("#audio-toggle")?.addEventListener("click",()=>setAudioEnabled(!audioState.enabled));
    $("#audio-volume")?.addEventListener("input",event=>{
      audioState.volume=clamp(Number(event.target.value)/100,0,1);
      if(audioState.context&&audioState.master)audioState.master.gain.setTargetAtTime(audioState.enabled?audioState.volume:0,audioState.context.currentTime,0.04);
      else if(audioState.enabled)ensureAudio();
      if(audioState.volume===0){stopCountdownSfx();stopWheelSpinAudio(false);}
      syncAudioControls();
    });
    syncAudioControls();
    els.addPlayer?.addEventListener("click",addPlayer);els.playerName?.addEventListener("keydown",e=>{if(e.key==="Enter")addPlayer();});els.playerTeam?.addEventListener("change",()=>{if(state.selectedSetupPlayerId)assignPlayer(state.selectedSetupPlayerId,els.playerTeam.value||null);});els.teamCount?.addEventListener("change",()=>setTeamCount(els.teamCount.value));els.questionLimit?.addEventListener("change",syncSettings);els.winCondition?.addEventListener("change",()=>{syncSettings();renderSetupSettings();});els.targetScore?.addEventListener("change",syncSettings);els.valueRangeBody?.addEventListener("change",syncValueRanges);
    els.setupBack?.addEventListener("click",()=>showScreen(screens.menu));els.startGame?.addEventListener("click",startGame);els.setupViewRoster?.addEventListener("click",openRosterModal);els.jeopardyViewRoster?.addEventListener("click",openRosterModal);els.repViewRoster?.addEventListener("click",openRosterModal);
    els.jeopardyQuestionMenu?.addEventListener("click",()=>openJeopardyQuestionMenu(false));els.jeopardyQuestionMenuClose?.addEventListener("click",()=>els.jeopardyQuestionMenuModal?.classList.add("hidden"));
    document.querySelectorAll("[data-open-math-tools]").forEach(b=>b.addEventListener("click",openMathTools));els.mathToolsClose?.addEventListener("click",closeMathTools);
    els.scoreboardEventAnnouncementClose?.addEventListener("click",closeScoreboardEventAnnouncement);els.scoreboardEventAnnouncementModal?.addEventListener("click",event=>{if(event.target===els.scoreboardEventAnnouncementModal)closeScoreboardEventAnnouncement();});
    els.graphPlot?.addEventListener("click",plotGraph);els.graphReset?.addEventListener("click",()=>{if(els.graphXMin)els.graphXMin.value="-10";if(els.graphXMax)els.graphXMax.value="10";if(els.graphYMin)els.graphYMin.value="-10";if(els.graphYMax)els.graphYMax.value="10";plotGraph();});
    els.calcButtons?.querySelectorAll("[data-calc]").forEach(b=>b.addEventListener("click",()=>{if(els.calcInput)els.calcInput.value+=b.dataset.calc;calculateDisplay();}));
    $("#calc-equals")?.addEventListener("click",calculateDisplay);$("#calc-clear")?.addEventListener("click",()=>{if(els.calcInput)els.calcInput.value="";if(els.calcOutput)els.calcOutput.textContent="Ready";});
    els.calcInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();calculateDisplay();}});
    els.hostHelpButton?.addEventListener("click",()=>els.hostHelpModal?.classList.remove("hidden"));els.hostHelpClose?.addEventListener("click",()=>els.hostHelpModal?.classList.add("hidden"));
    els.mysteryUnlockClose?.addEventListener("click",()=>{els.mysteryUnlockModal?.classList.add("hidden");if(els.mysteryUnlockModal){els.mysteryUnlockModal.style.display="";els.mysteryUnlockModal.setAttribute("aria-hidden","true");}showPendingScoreboardEventPopup();});
    els.eventWagerLock?.addEventListener("click",lockEventWager);els.eventWagerInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();lockEventWager();}});
    els.jeopardyMenu?.addEventListener("click",()=>{stopTimer();showScreen(screens.menu);});els.repMenu?.addEventListener("click",()=>{stopTimer();showScreen(screens.menu);});els.questionContinue?.addEventListener("click",continueQuestion);els.questionHint?.addEventListener("click",useHint);
    els.resultsAgain?.addEventListener("click",()=>{resetForNewGame();openSetup(state.mode||"jeopardy");});els.resultsMenu?.addEventListener("click",()=>{resetForNewGame();showScreen(screens.menu);});els.eventClose?.addEventListener("click",closeEventOverlay);els.penaltyClose?.addEventListener("click",closePenalty);els.leaderboardModalClose?.addEventListener("click",closeLeaderboardModal);els.rosterClose?.addEventListener("click",closeRosterModal);els.eventWeightsClose?.addEventListener("click",closeEventWeightsModal);els.audienceClose?.addEventListener("click",()=>els.audienceOverlay?.classList.add("hidden"));els.curseDetailsClose?.addEventListener("click",()=>els.curseDetailsModal?.classList.add("hidden"));
    const hoverSelector=".board-cell:not(:disabled),.answer-button:not(:disabled)";
    document.addEventListener("pointerover",event=>{
      if(event.pointerType==="touch")return;
      const target=event.target?.closest?.(hoverSelector);if(!target)return;
      const previous=event.relatedTarget?.closest?.(hoverSelector);if(previous===target)return;
      audioHoverCue(target.classList.contains("answer-button")?"answer":"board");
    },{passive:true});
    document.addEventListener("focusin",event=>{
      const target=event.target?.closest?.(hoverSelector);if(!target)return;
      audioHoverCue(target.classList.contains("answer-button")?"answer":"board");
    });
    document.addEventListener("keydown",handleKeyboard);
  }

  function handleKeyboard(e){
    if(e.key==="Escape"){if(!els.mathToolsModal?.classList.contains("hidden")){closeMathTools();return;}if(!els.leaderboardModal?.classList.contains("hidden")){closeLeaderboardModal();return;}if(!els.rosterModal?.classList.contains("hidden")){closeRosterModal();return;}if(!els.scoreboardEventAnnouncementModal?.classList.contains("hidden")){closeScoreboardEventAnnouncement();showPendingScoreboardEventPopup();return;}if(!els.eventWeightsModal?.classList.contains("hidden")){closeEventWeightsModal();return;}if(!els.jeopardyQuestionMenuModal?.classList.contains("hidden")){els.jeopardyQuestionMenuModal.classList.add("hidden");return;}if(!els.mysteryUnlockModal?.classList.contains("hidden")){els.mysteryUnlockModal.classList.add("hidden");els.mysteryUnlockModal.style.display="";els.mysteryUnlockModal.setAttribute("aria-hidden","true");showPendingScoreboardEventPopup();return;}if(!els.hostHelpModal?.classList.contains("hidden")){els.hostHelpModal.classList.add("hidden");return;}if(!els.audienceOverlay?.classList.contains("hidden")){els.audienceOverlay.classList.add("hidden");return;}if(!els.curseDetailsModal?.classList.contains("hidden")){els.curseDetailsModal.classList.add("hidden");return;}if(!els.penaltyOverlay?.classList.contains("hidden")&&state.penaltyActive)return;if(!els.eventOverlay?.classList.contains("hidden")){closeEventOverlay();return;}}
    if(!els.mathToolsModal?.classList.contains("hidden"))return;
    const activeSetup=screens.setup?.classList.contains("active"),activeQ=screens.question?.classList.contains("active"),activeJ=screens.jeopardy?.classList.contains("active"),activeR=screens.categories?.classList.contains("active"); if(!activeSetup&&!activeQ&&!activeJ&&!activeR)return;
    const tag=e.target?.tagName;
    if(!e.repeat&&(e.key.toLowerCase()==="g")&&!( ["INPUT","TEXTAREA","SELECT"].includes(tag) )){openMathTools();return;}
    if(!e.repeat&&(e.key.toLowerCase()==="l")&&!( ["INPUT","TEXTAREA","SELECT"].includes(tag) )){openLeaderboardModal();return;}
    if(!e.repeat&&(e.key.toLowerCase()==="t")&&!( ["INPUT","TEXTAREA","SELECT"].includes(tag) )){openRosterModal();return;}
    if(!e.repeat&&(e.key.toLowerCase()==="o")&&!( ["INPUT","TEXTAREA","SELECT"].includes(tag) )){openEventWeightsModal();return;}

    if(activeSetup){const tag=e.target?.tagName;if(["INPUT","TEXTAREA","SELECT"].includes(tag))return;if(e.key>="1"&&e.key<="6"&&state.selectedSetupPlayerId){const n=Number(e.key);if(n<=state.teams.length){assignPlayer(state.selectedSetupPlayerId,teamKey(n-1));toast(`${player(state.selectedSetupPlayerId)?.name||"Player"} → ${teamDisplay(n-1)}`);}}return;}
    if(activeQ&&!e.repeat&&!e.shiftKey&&e.key.toLowerCase()==="f"&&!(["INPUT","TEXTAREA","SELECT"].includes(tag))){forceEndQuestion();return;}
    if((activeR||activeQ)&&state.currentSource==="representative"&&!e.repeat&&e.key==="Enter"&&state.representative.selectedLifeline){if(state.representative.selectedLifeline==="fiftyFifty")useRepresentative5050();else if(state.representative.selectedLifeline==="callAudience")useCallAudience();return;}
    if((activeR||activeQ)&&state.currentSource==="representative"&&e.key.toLowerCase()==="b"&&!e.repeat&&!( ["INPUT","TEXTAREA","SELECT"].includes(tag) )){breakRepresentativeLifeline();return;}
    if(activeQ&&!e.repeat&&!e.shiftKey&&e.key==="Enter"&&state.currentQuestion&&state.answerLocked&&!state.penaltyActive&&(!els.eventOverlay||els.eventOverlay.classList.contains("hidden"))){e.preventDefault();continueQuestion();return;}
    if(["INPUT","TEXTAREA","SELECT"].includes(tag))return;
    if(state.answerLocked)return;
    const map={"1":0,q:0,"2":1,w:1,"3":2,a:2,"4":3,s:3};
    if(state.currentSource==="jeopardy_special"||state.currentSource==="jeopardy_board_mystery"){map["5"]=4;map["6"]=5;map["7"]=6;map["8"]=7;}
    const k=e.key.toLowerCase();if(activeQ&&k in map){const b=els.answerGrid.children[map[k]];if(b&&!b.disabled)b.click();}
  }

  function initialRender(){setTeamCount(2);renderSetupSettings();renderTeamLists();showScreen(screens.menu);}

  Promise.all([loadData()]).then(()=>{bind();initialRender();}).catch(e=>{console.error(e);document.body.innerHTML='<main style="padding:40px;font-family:system-ui;color:white;background:#080b16;min-height:100vh"><h1>Game data failed to load</h1><p>Required question data could not be loaded. No fallback question pool was used.</p></main>';});
})();
