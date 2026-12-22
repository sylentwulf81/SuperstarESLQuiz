import { BlockState, GameQuestion, GameView, RewardCard, RewardCardActionOptions, Team } from '@/shared/types';
import type { MysteryBlockOutcome, SuperMushroomOffer } from '../data/classicRewards';
import { EngineEffect } from '@/shared/engineFx';

export type { MysteryBlockOutcome, SuperMushroomOffer };

export type RoundOverReason = 'cards' | 'gold_star' | 'bowser_revolution' | 'bowser_fury' | 'piranha' | 'host';

export interface ClassicCardSlot {
  claimedByTeamId?: string;
  card?: RewardCard;
}

export interface ClassicState {
  view: GameView;
  teams: Team[];
  currentTeamIndex: number;
  blocks: BlockState[];
  selectedBlockId: number | null;
  /** Block whose round modal was closed with Back; reselecting it resumes the round. */
  pausedBlockId?: number | null;
  slots: ClassicCardSlot[];
  drawnTeamIds: string[];
  /** Teams the host marked as getting no card this round (e.g. missed a one-chance True/False). */
  passedTeamIds: string[];
  selectedAnsweringTeamId: string | null;
  pendingCard: RewardCard | null;
  pendingSlotIndex: number | null;
  mysteryOutcomes: MysteryBlockOutcome[] | null;
  mysteryDrawAgainChain?: number;
  mushroomOffers: SuperMushroomOffer[] | null;
  roundOverReason: RoundOverReason | null;
  testMode: boolean;
  /** Times a team has opened King Boo; capped at KING_BOO_LIMIT per game. */
  kingBooCount: number;
}

export type ClassicEvent =
  | { type: 'START'; teams: Team[]; blocks: BlockState[] }
  | { type: 'SET_BLOCKS'; blocks: BlockState[]; toast?: string; playShuffle?: boolean }
  | { type: 'SELECT_BLOCK'; blockId: number }
  | { type: 'SELECT_ANSWERING_TEAM'; teamId: string }
  | { type: 'TOGGLE_PASS_TEAM'; teamId: string }
  | { type: 'PICK_SLOT'; slotIndex: number }
  | { type: 'RESOLVE_CARD'; card: RewardCard; options?: RewardCardActionOptions }
  | { type: 'SKIP_CARD_ACTION' }
  | { type: 'RESOLVE_MYSTERY'; outcome: MysteryBlockOutcome; recipientTeamId?: string; bustLabel?: string }
  | { type: 'RESOLVE_MUSHROOM'; coins: SuperMushroomOffer }
  | { type: 'END_ROUND'; reason?: RoundOverReason }
  | { type: 'CANCEL_EMPTY_ROUND' }
  | { type: 'PAUSE_ROUND' }
  | { type: 'CONTINUE_ROUND_OVER' }
  | { type: 'PASS_TURN' }
  | { type: 'SELECT_TEAM_TURN'; teamIndex: number }
  | { type: 'ADJUST_COINS'; teamId: string; delta: number }
  | { type: 'DECLARE_SUPERSTAR' }
  | { type: 'CLOSE_SUPERSTAR' }
  | { type: 'RESTART_SETUP' }
  | { type: 'SET_TEST_MODE'; on: boolean }
  | { type: 'UPDATE_QUESTION'; blockId: number; question: GameQuestion };

export interface ClassicResult {
  state: ClassicState;
  effects: EngineEffect[];
}

/** Face-down cards per round, whatever the team count (the round ends once every team has drawn). */
export const CLASSIC_CARD_COUNT = 10;

export const emptyClassicSlots = (count = CLASSIC_CARD_COUNT): ClassicCardSlot[] =>
  Array.from({ length: count }, () => ({}));

export function createClassicState(blocks: BlockState[], testMode = false): ClassicState {
  return {
    view: 'setup',
    teams: [],
    currentTeamIndex: 0,
    blocks,
    selectedBlockId: null,
    slots: emptyClassicSlots(),
    drawnTeamIds: [],
    passedTeamIds: [],
    selectedAnsweringTeamId: null,
    pendingCard: null,
    pendingSlotIndex: null,
    mysteryOutcomes: null,
    mysteryDrawAgainChain: 0,
    mushroomOffers: null,
    roundOverReason: null,
    testMode,
    kingBooCount: 0,
  };
}

export function resetClassicRound(state: ClassicState): ClassicState {
  return {
    ...state,
    pausedBlockId: null,
    slots: emptyClassicSlots(),
    drawnTeamIds: [],
    passedTeamIds: [],
    selectedAnsweringTeamId: null,
    pendingCard: null,
    pendingSlotIndex: null,
    mysteryOutcomes: null,
    mysteryDrawAgainChain: 0,
    mushroomOffers: null,
    roundOverReason: null,
  };
}

export function classicActiveTeam(state: ClassicState): Team | undefined {
  return state.teams[state.currentTeamIndex] || state.teams[0];
}

export function classicOpenedCount(state: ClassicState): number {
  return state.blocks.filter(b => b.isOpened).length;
}

export function classicBoardCleared(state: ClassicState): boolean {
  return state.blocks.length > 0 && state.blocks.every(b => b.isOpened);
}
