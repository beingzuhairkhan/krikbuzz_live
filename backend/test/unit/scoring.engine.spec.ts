import {
  applyDelivery,
  emptyScoreState,
  oversFromBalls,
  runRate,
  isInningsComplete,
} from '../../src/scoring/scoring.engine';

describe('scoring engine', () => {
  const striker = 'p1';
  const nonStriker = 'p2';
  const bowler = 'b1';

  const base = () => emptyScoreState(striker, nonStriker, 1);

  it('computes overs display correctly: 31 legal balls = 5.1', () => {
    expect(oversFromBalls(31)).toBe(5.1);
    expect(oversFromBalls(36)).toBe(6);
    expect(oversFromBalls(0)).toBe(0);
  });

  it('computes run rate: 42 runs / 31 balls = 8.13', () => {
    expect(runRate(42, 31)).toBe(8.13);
  });

  it('handles zero legal balls safely', () => {
    expect(runRate(10, 0)).toBe(0);
  });

  it('dot ball advances legal count and striker faces a ball', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: null, extraRuns: 0, legal: true, wicket: null }, striker, bowler);
    expect(r.nextState.legalBalls).toBe(1);
    expect(r.nextState.runs).toBe(0);
    expect(r.delivery.legal).toBe(true);
  });

  it('boundary counts 4 runs', () => {
    const r = applyDelivery(base(), { runsOffBat: 4, extra: null, extraRuns: 0, legal: true, wicket: null }, striker, bowler);
    expect(r.nextState.runs).toBe(4);
    expect(r.nextState.batterScores[striker].fours).toBe(1);
  });

  it('wide adds a run and does not advance legal ball count', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: 'wide', extraRuns: 1, legal: false, wicket: null }, striker, bowler);
    expect(r.nextState.runs).toBe(1);
    expect(r.nextState.legalBalls).toBe(0);
    expect(r.nextState.extras.wide).toBe(1);
    expect(r.delivery.legal).toBe(false);
  });

  it('no-ball adds 1 plus runs off bat, not legal', () => {
    const r = applyDelivery(base(), { runsOffBat: 2, extra: 'noball', extraRuns: 1, legal: false, wicket: null }, striker, bowler);
    expect(r.nextState.runs).toBe(3);
    expect(r.nextState.legalBalls).toBe(0);
    expect(r.nextState.extras.noball).toBe(1);
    expect(r.nextState.batterScores[striker].runs).toBe(2);
    expect(r.nextState.batterScores[striker].balls).toBe(1);
    expect(r.nextState.bowlerScores[bowler].runs).toBe(3);
  });

  it('byes are legal and count towards legal ball count', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: 'bye', extraRuns: 2, legal: true, wicket: null }, striker, bowler);
    expect(r.nextState.legalBalls).toBe(1);
    expect(r.nextState.runs).toBe(2);
    expect(r.nextState.extras.bye).toBe(2);
    expect(r.nextState.bowlerScores[bowler].runs).toBe(0);
  });

  it('leg-byes rotate strike on odd runs', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: 'legbye', extraRuns: 1, legal: true, wicket: null }, striker, bowler);
    expect(r.nextState.striker).toBe(nonStriker);
  });

  it('wicket increments wickets and triggers replacement placeholder', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: null, extraRuns: 0, legal: true, wicket: { playerOut: striker, kind: 'bowled' } }, striker, bowler);
    expect(r.nextState.wickets).toBe(1);
    expect(r.nextState.bowlerScores[bowler].wickets).toBe(1);
  });

  it('runout can happen on any delivery (even non-legal)', () => {
    const r = applyDelivery(base(), { runsOffBat: 0, extra: 'wide', extraRuns: 1, legal: false, wicket: { playerOut: striker, kind: 'runout' } }, striker, bowler);
    expect(r.nextState.wickets).toBe(1);
  });

  it('caught behind only on legal delivery (throws on non-legal)', () => {
    expect(() =>
      applyDelivery(base(), { runsOffBat: 0, extra: 'wide', extraRuns: 1, legal: false, wicket: { playerOut: striker, kind: 'caught' } }, striker, bowler),
    ).toThrow();
  });

  it('six legal deliveries complete the over and rotate strike', () => {
    let state = base();
    for (let i = 0; i < 6; i++) {
      const r = applyDelivery(state, { runsOffBat: 1, extra: null, extraRuns: 0, legal: true, wicket: null }, state.striker, bowler);
      state = r.nextState;
    }
    expect(state.legalBalls).toBe(6);
    expect(state.currentOver).toBe(2); // advanced
    // Strike rotated 6 times = back to original striker
    expect(state.striker).toBe(nonStriker);
    expect(state.nonStriker).toBe(striker);
  });

  it('extras in over do not complete over early', () => {
    let state = base();
    // 5 legal + 1 wide = over NOT complete yet
    for (let i = 0; i < 5; i++) {
      state = applyDelivery(state, { runsOffBat: 0, extra: null, extraRuns: 0, legal: true, wicket: null }, state.striker, bowler).nextState;
    }
    state = applyDelivery(state, { runsOffBat: 0, extra: 'wide', extraRuns: 1, legal: false, wicket: null }, state.striker, bowler).nextState;
    expect(state.currentOver).toBe(1); // not completed
    expect(state.legalBalls).toBe(5);
  });

  it('innings complete at 10 wickets', () => {
    let state = base();
    for (let i = 0; i < 10; i++) {
      state = applyDelivery(state, { runsOffBat: 0, extra: null, extraRuns: 0, legal: true, wicket: { playerOut: state.striker, kind: 'bowled' } }, state.striker, bowler).nextState;
    }
    expect(isInningsComplete(state, 20)).toBe(true);
  });

  it('innings complete at over limit', () => {
    const state = { ...base(), currentOver: 21, legalBalls: 120 };
    expect(isInningsComplete(state, 20)).toBe(true);
  });

  it('rejects impossible runs (5 off bat)', () => {
    expect(() =>
      applyDelivery(base(), { runsOffBat: 5, extra: null, extraRuns: 0, legal: true, wicket: null }, striker, bowler),
    ).toThrow();
  });

  it('rejects wide marked legal', () => {
    expect(() =>
      applyDelivery(base(), { runsOffBat: 0, extra: 'wide', extraRuns: 1, legal: true, wicket: null }, striker, bowler),
    ).toThrow();
  });

  it('rejects extras without a valid matching delivery', () => {
    expect(() =>
      applyDelivery(base(), { runsOffBat: 1, extra: 'bye', extraRuns: 1, legal: true, wicket: null }, striker, bowler),
    ).toThrow();
    expect(() =>
      applyDelivery(base(), { runsOffBat: 0, extra: null, extraRuns: -1, legal: true, wicket: null }, striker, bowler),
    ).toThrow();
    expect(() =>
      applyDelivery(base(), { runsOffBat: 1, extra: 'wide', extraRuns: 1, legal: false, wicket: null }, striker, bowler),
    ).toThrow();
  });

  it('rejects a dismissal for a batter not currently at the crease', () => {
    expect(() =>
      applyDelivery(
        base(),
        { runsOffBat: 0, extra: null, extraRuns: 0, legal: true, wicket: { playerOut: 'p3', kind: 'bowled' } },
        striker,
        bowler,
      ),
    ).toThrow();
  });
});
