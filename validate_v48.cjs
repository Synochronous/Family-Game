'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(new URL('./main.js', `file://${__dirname}/`), 'utf8');
function between(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(a, -1, `Missing source block: ${start}`);
  assert.notEqual(b, -1, `Missing source boundary: ${end}`);
  return source.slice(a, b);
}

const state = {
  activeCurses: [],
  teams: [{ id: 'team-a', score: 5000, playerIds: ['p1'] }, { id: 'team-b', score: 7000, playerIds: ['p2'] }],
  players: [{ id: 'p1', name: 'Player One' }, { id: 'p2', name: 'Player Two' }],
  playerStats: { p1: { lost: 0 }, p2: { lost: 0 } },
  currentTeamIndex: 1,
  currentPlayerId: 'p2',
  currentAnsweringPlayerId: 'p1',
  currentSource: 'jeopardy',
  answerLocked: false,
  timer: { running: true, remaining: 80 },
};
const records = { history: [], toasts: [], renderCount: 0, deltas: [] };
const context = {
  state,
  player: id => state.players.find(p => p.id === id) || null,
  team: () => state.teams[state.currentTeamIndex] || null,
  playerCurses: playerId => state.activeCurses.filter(c => c.targetPlayer === playerId),
  createBombCells: () => [],
  applyScoreDelta(teamIndex, delta, reason) {
    assert.ok(state.teams[teamIndex], 'score delta references a real team');
    state.teams[teamIndex].score += delta;
    records.deltas.push({ teamIndex, delta, reason });
  },
  formatScore: n => `$${Math.round(Number(n) || 0).toLocaleString()}`,
  addHistory: (title, detail) => records.history.push({ title, detail }),
  toast: message => records.toasts.push(message),
  renderAll: () => { records.renderCount += 1; },
  isJeopardyQuestionSource: () => state.currentSource === 'jeopardy',
  currentQuestionPlayerId: () => state.currentAnsweringPlayerId || state.currentPlayerId,
  renderQuestionTimer: () => {},
  applyQuestionCursePresentation: () => {},
  Infinity,
  Math,
};

const curseHelpers = between('  function curseStackLimit(curseId){', '  function findCurse(playerId,curseId){')
  + between('  function findCurse(playerId,curseId){', '  function currentQuestionPlayerId(){')
  + between('  function applyHalfTimeDuration(seconds,playerId=currentQuestionPlayerId()){', '  function answerButtonForQuestionIndex(questionIndex){');
const applyCurse = between('  function applyCurseToPlayer(curseDefinition,targetPlayer,teamOverride=null,batchId=null){', '  function animateCurseCursor(targetElement,');
const bombPenalty = between('  function applyBombPenaltyIfSelected(category,value,questionValue=null,playerId=state.currentPlayerId,teamIndex=state.currentTeamIndex){', '  function renderJeopardy() {');
vm.runInNewContext(`${curseHelpers}\n${applyCurse}\n${bombPenalty}`, context, { timeout: 1000 });

// Half Time: first stack halves, second quarter-times, third is rejected.
const halfTime = { id: 'half-time', name: 'Half Time', description: 'Half time.' };
assert.equal(context.canReceiveCurse('p1', 'half-time'), true);
context.applyCurseToPlayer(halfTime, state.players[0]);
assert.equal(state.activeCurses.filter(c => c.targetPlayer === 'p1' && c.curseId === 'half-time').length, 1);
assert.equal(state.timer.remaining, 40, 'first stack halves an active timer');
assert.equal(context.applyHalfTimeDuration(120, 'p1'), 60, 'one stack halves a fresh timer');
assert.equal(context.canReceiveCurse('p1', 'half-time'), true, 'one stack still allows a second');
context.applyCurseToPlayer(halfTime, state.players[0]);
assert.equal(state.activeCurses.filter(c => c.targetPlayer === 'p1' && c.curseId === 'half-time').length, 2);
assert.equal(state.timer.remaining, 20, 'second stack halves the remaining timer again');
assert.equal(context.applyHalfTimeDuration(120, 'p1'), 30, 'two stacks reduce a fresh timer to one-quarter');
assert.equal(context.canReceiveCurse('p1', 'half-time'), false, 'two stacks reach the cap');
context.applyCurseToPlayer(halfTime, state.players[0]);
assert.equal(state.activeCurses.filter(c => c.targetPlayer === 'p1' && c.curseId === 'half-time').length, 2, 'third stack is blocked');
assert.equal(state.timer.remaining, 20, 'blocked third stack does not alter timer');

// Other curses remain non-stackable; Bomb remains unlimited.
const other = { id: 'virus', name: 'Virus', description: 'Virus.' };
context.applyCurseToPlayer(other, state.players[0]);
context.applyCurseToPlayer(other, state.players[0]);
assert.equal(state.activeCurses.filter(c => c.targetPlayer === 'p1' && c.curseId === 'virus').length, 1);
const bomb = { id: 'bomb', name: 'Bomb Board', description: 'Bomb.' };
context.applyCurseToPlayer(bomb, state.players[0]);
context.applyCurseToPlayer(bomb, state.players[0]);
context.applyCurseToPlayer(bomb, state.players[0]);
assert.equal(state.activeCurses.filter(c => c.targetPlayer === 'p1' && c.curseId === 'bomb').length, 3);

// Bomb: selected marked cell deducts 1/4 from captured team/player, even when global current state differs.
const p1Bomb = state.activeCurses.find(c => c.targetPlayer === 'p1' && c.curseId === 'bomb');
p1Bomb.bombCells = ['Science::1000'];
const beforeA = state.teams[0].score;
const beforeB = state.teams[1].score;
const result = context.applyBombPenaltyIfSelected('Science', 1000, null, 'p1', 0);
assert.equal(result, true, 'bomb selection is detected');
assert.equal(state.teams[0].score, beforeA - 250, 'captured owner team takes the 1/4 penalty');
assert.equal(state.teams[1].score, beforeB, 'other currently selected team is untouched');
assert.equal(state.playerStats.p1.lost, 250, 'player loss statistics update');
assert.equal(records.deltas.at(-1).teamIndex, 0);
assert.equal(records.history.at(-1).title, 'Bomb clue selected');
assert.ok(records.toasts.at(-1).includes('$250 deducted'));
assert.equal(context.applyBombPenaltyIfSelected('Science', 750, null, 'p1', 0), false, 'unmarked cell is not penalized');
assert.equal(state.teams[0].score, beforeA - 250, 'unmarked cell leaves score unchanged');

// A mystery/modified value can still supply its original clue value explicitly.
p1Bomb.bombCells = ['History::500'];
const priorScore = state.teams[0].score;
context.applyBombPenaltyIfSelected('History', 500, 800, 'p1', 0);
assert.equal(state.teams[0].score, priorScore - 200, 'explicit original value determines one-quarter penalty');

// Verify the application path calls the penalty exactly once from the clicked tile context.
const openStart = source.indexOf('  async function openNormalQuestion(c,v){');
const openEnd = source.indexOf('  function openSpecialQuestion(q){', openStart);
const openBody = source.slice(openStart, openEnd);
assert.equal((openBody.match(/applyBombPenaltyIfSelected\(/g) || []).length, 1, 'one Bomb penalty call exists in the selection path');
assert.ok(openBody.indexOf('const selectingPlayerId=state.currentPlayerId;') < openBody.indexOf('applyBombPenaltyIfSelected('));
assert.ok(openBody.indexOf('applyBombPenaltyIfSelected(') < openBody.indexOf('const scoreboardEvent=state.scoreboardEvent;'));

console.log('PASS: Half Time stack cap, timer scaling, and duplicate handling.');
console.log('PASS: Bomb marked-cell deduction, captured team/player ownership, original-value calculation, and no duplicate penalty call.');
