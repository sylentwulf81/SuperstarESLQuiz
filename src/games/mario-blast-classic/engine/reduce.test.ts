import { describe, expect, it } from 'vitest';
import { BlockState, GameQuestion, Team } from '@/shared/types';
import { applyClassicReward } from './cards';
import { reduceClassic } from './reduce';
import { ClassicState, createClassicState } from './types';

const team = (id: string): Team => ({
  id,
  characterId: 'mario',
  name: `Team ${id}`,
  coins: 0,
  stars: 0,
  streak: 0,
  blocksOpened: 0,
  coinsStolen: 0,
  hasDoubleTurn: false,
});

const block = (id: number, question: Partial<GameQuestion> = {}): BlockState => ({
  id,
  isOpened: false,
  question: {
    id,
    blockNumber: id,
    type: 'open_trivia',
    title: `Question ${id}`,
    answer: 'A',
    category: 'grammar',
    rewardCoins: 1,
    ...question,
  } as GameQuestion,
});

function startedGame(blocks: BlockState[] = [block(1), block(2)]): ClassicState {
  const { state } = reduceClassic(createClassicState(blocks), {
    type: 'START',
    teams: [team('a'), team('b'), team('c')],
    blocks,
  });
  return state;
}

describe('Round cards', () => {
  it('deals 10 cards whatever the team count', () => {
    const { state } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    expect(state.slots).toHaveLength(10);
    expect(state.slots.every(slot => slot.card)).toBe(true);
  });

  it('stops dealing King Boo after teams have opened him twice', () => {
    // Team b trails, so the catch-up swap does not apply
    const openKingBoo = (from: ClassicState, blockId: number): ClassicState => {
      let state = reduceClassic({ ...from, pausedBlockId: null }, { type: 'SELECT_BLOCK', blockId }).state;
      const slots = state.slots.map((slot, i) =>
        i === 0 ? { card: { ...slot.card!, type: 'king_boo' as const } } : slot
      );
      state = { ...state, slots, teams: state.teams.map(t => (t.id === 'a' ? { ...t, coins: 9 } : t)) };
      state = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'b' }).state;
      return reduceClassic(state, { type: 'PICK_SLOT', slotIndex: 0 }).state;
    };
    const dealsKingBoo = (state: ClassicState) =>
      Array.from({ length: 300 }, () =>
        reduceClassic({ ...state, pausedBlockId: null }, { type: 'SELECT_BLOCK', blockId: 2 }).state
      ).some(next => next.slots.some(slot => slot.card?.type === 'king_boo'));

    const once = openKingBoo(startedGame(), 1);
    expect(once.kingBooCount).toBe(1);
    expect(dealsKingBoo(once)).toBe(true);

    const twice = openKingBoo(once, 2);
    expect(twice.kingBooCount).toBe(2);
    expect(dealsKingBoo(twice)).toBe(false);
  });
});

describe('Treasure Chance and retired cards', () => {
  it('pays the amount shown on the treasure card, without doubling', () => {
    let state = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 }).state;
    state = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'b' }).state;
    state = reduceClassic(state, { type: 'RESOLVE_MUSHROOM', coins: 10 }).state;
    expect(state.teams.find(t => t.id === 'b')?.coins).toBe(10);
  });

  it('never deals Blooper', () => {
    const state = startedGame();
    for (let i = 0; i < 300; i++) {
      const next = reduceClassic(state, { type: 'SELECT_BLOCK', blockId: 1 }).state;
      expect(next.slots.some(slot => slot.card?.type === 'blooper')).toBe(false);
    }
  });
});

describe('Mystery Card blocks', () => {
  it('preselect the picking team to draw', () => {
    const state = startedGame([block(1, { type: 'mystery_card', title: '', description: '' } as Partial<GameQuestion>)]);
    const { state: opened } = reduceClassic(state, { type: 'SELECT_BLOCK', blockId: 1 });
    expect(opened.selectedAnsweringTeamId).toBe('a');
  });

  it('leave regular questions waiting for the host to choose a team', () => {
    const { state: opened } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    expect(opened.selectedAnsweringTeamId).toBeNull();
  });
});

describe('skipping a team', () => {
  it('marks and unmarks a team, and stops it being selected to draw', () => {
    let { state } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    ({ state } = reduceClassic(state, { type: 'TOGGLE_PASS_TEAM', teamId: 'b' }));
    expect(state.passedTeamIds).toEqual(['b']);

    ({ state } = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'b' }));
    expect(state.selectedAnsweringTeamId).toBeNull();

    ({ state } = reduceClassic(state, { type: 'TOGGLE_PASS_TEAM', teamId: 'b' }));
    expect(state.passedTeamIds).toEqual([]);
  });

  it('clears the selection when the selected team is skipped', () => {
    let { state } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    ({ state } = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'c' }));
    ({ state } = reduceClassic(state, { type: 'TOGGLE_PASS_TEAM', teamId: 'c' }));
    expect(state.selectedAnsweringTeamId).toBeNull();
  });

  it('resets skips when the next block opens', () => {
    let { state } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    ({ state } = reduceClassic(state, { type: 'TOGGLE_PASS_TEAM', teamId: 'b' }));
    ({ state } = reduceClassic(state, { type: 'END_ROUND' }));
    ({ state } = reduceClassic(state, { type: 'CONTINUE_ROUND_OVER' }));
    ({ state } = reduceClassic(state, { type: 'SELECT_BLOCK', blockId: 2 }));
    expect(state.passedTeamIds).toEqual([]);
  });
});

describe('automatic round ending', () => {
  it('ends the round once all teams have drawn or passed even when unflipped cards remain', () => {
    const coinCard = {
      id: 'c1',
      type: 'coins_1' as const,
      title: '+1 Coin',
      subtitle: '',
      coins: 1,
      description: '',
      iconName: 'coins',
      badgeColor: '',
    };

    // 3 teams, 10 card slots
    let { state } = reduceClassic(startedGame(), { type: 'SELECT_BLOCK', blockId: 1 });
    expect(state.slots).toHaveLength(10);

    // Team A draws slot 0 -> 2 teams left -> round stays open
    ({ state } = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'a' }));
    ({ state } = reduceClassic(state, { type: 'PICK_SLOT', slotIndex: 0 }));
    ({ state } = reduceClassic(state, { type: 'RESOLVE_CARD', card: coinCard }));
    expect(state.roundOverReason).toBeNull();

    // Team B passes -> Team C still hasn't answered -> round stays open
    ({ state } = reduceClassic(state, { type: 'TOGGLE_PASS_TEAM', teamId: 'b' }));
    expect(state.roundOverReason).toBeNull();

    // Team C draws slot 1 -> all 3 teams done (even with 4 cards still unflipped) -> round ends!
    ({ state } = reduceClassic(state, { type: 'SELECT_ANSWERING_TEAM', teamId: 'c' }));
    ({ state } = reduceClassic(state, { type: 'PICK_SLOT', slotIndex: 1 }));
    ({ state } = reduceClassic(state, { type: 'RESOLVE_CARD', card: coinCard }));
    expect(state.roundOverReason).toBe('cards');
    expect(state.slots.filter(s => !s.claimedByTeamId)).toHaveLength(8);
  });
});

describe('King Boo shuffle', () => {
  it('shuffles the rivals and gives the picker 1 coin per rival', () => {
    const roster = ['a', 'b', 'c', 'd'].map((id, i) => ({ ...team(id), coins: i * 5 }));
    const { teams } = applyClassicReward(
      { id: 'k', type: 'king_boo', title: 'King Boo', subtitle: '', description: '', coins: 0, iconName: '', badgeColor: '' },
      roster[0],
      roster
    );
    expect(teams[0].coins).toBe(3);
    expect(teams.slice(1).map(t => t.coins).sort((x, y) => x - y)).toEqual([5, 10, 15]);
  });
});

