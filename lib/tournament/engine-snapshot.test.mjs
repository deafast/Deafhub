import assert from 'node:assert/strict';
import test from 'node:test';
import { ownMatchHistory } from '../hub-history.ts';
import { createTournament, transition } from './engine.ts';
import { fcHistoryOutcome } from './fc-history-outcome.ts';

const schedule = '2027-01-01T18:30:00.000Z';
const entries = ['qa-a', 'qa-b'];
const config = {
  format: 'single',
  grandFinal: 'single',
  bestOf: 3,
  groups: [],
  qualify: 2,
  points: { win: 3, draw: 1, loss: 0 },
};

for (const game of ['dota2', 'cs2', 'fc']) {
  test(`${game}: saved revision, schedule, result and personal history survive JSON round-trip`, () => {
    const football = game === 'fc';
    const initial = createTournament(game, entries, football ? { ...config, bestOf: 1 } : config);
    const matchId = initial.matches[0].id;
    const result = football
      ? { kind: 'played', a: 1, b: 1, penalties: { a: 3, b: 4 } }
      : { kind: 'played', a: 2, b: 1 };
    const commands = [
      { type: 'schedule', match: matchId, scheduledAt: schedule, reason: 'QA schedule' },
      { type: 'result', match: matchId, result, invalidate: false, reason: 'QA confirmation' },
    ];
    const replay = () => ({ revision: 1 + commands.length, state: commands.reduce(transition, initial) });
    const serialized = JSON.stringify(replay());
    let saved;

    // Fixture-only acceptance uses the known journal as its oracle.
    function reopenFixture(json) {
      const candidate = JSON.parse(json);
      assert.deepEqual(candidate, replay(), 'snapshot differs from replayed fixture');
      saved = candidate;
    }

    reopenFixture(serialized);
    assert.equal(saved.revision, 3);
    assert.equal(saved.state.champion, football ? entries[1] : entries[0]);
    assert.deepEqual(saved.state.entries, entries);
    const { winner, scheduledAt, status, result: savedResult, a, b } = saved.state.matches[0];
    assert.equal(winner, saved.state.champion);
    assert.equal(scheduledAt, schedule);
    assert.deepEqual(savedResult, result);
    assert.equal(status, 'finished');

    const tournamentId = 'qa-cup';
    const id = `${tournamentId}/${matchId}`;
    const historyFrom = state => ownMatchHistory(state.matches.map(match => ({
      id: `${tournamentId}/${match.id}`,
      entry_a: match.a,
      entry_b: match.b,
      starts_at: match.scheduledAt,
      status: match.status,
    })), [entries[0]]).map(row => row.id);
    assert.deepEqual([a, b], entries);
    assert.deepEqual(historyFrom(saved.state), [id]);
    if (football) {
      assert.equal(fcHistoryOutcome(saved.state, id, tournamentId, new Set([a])), 'loss');
      assert.equal(fcHistoryOutcome(saved.state, id, tournamentId, new Set([b])), 'win');
    }

    reopenFixture(serialized);
    assert.deepEqual(historyFrom(saved.state), [id]);

    const before = saved;
    const wrongVersion = JSON.parse(serialized);
    wrongVersion.state.schema = 2;
    const wrongResult = JSON.parse(serialized);
    wrongResult.state.matches[0].winner = 'qa-foreign';
    assert.throws(() => reopenFixture(serialized.slice(0, -1)), SyntaxError);
    assert.throws(() => reopenFixture(JSON.stringify(wrongVersion)), /snapshot differs/);
    assert.throws(() => reopenFixture(JSON.stringify(wrongResult)), /snapshot differs/);
    assert.strictEqual(saved, before);
  });
}
