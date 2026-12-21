import { describe, expect, it } from 'vitest';
import type { BlockState } from '@/shared/types';
import {
  INVASION_DEFAULT_GAME_QUESTIONS,
  INVASION_QUESTIONS,
  buildInvasionQuestionPool,
  buildStateQuestionAssignments,
} from './invasionQuestions';
import { BOARD_VIEWBOX, STATE_HIT_CHIPS } from './stateHitChips';
import { ENDING_SCENES, INTRO_SCENES } from './cinematicScenes';

describe('Invade the USA questions & visual layout', () => {
  it('converts all 50 built-in questions into valid universal GameQuestion entries', () => {
    expect(INVASION_DEFAULT_GAME_QUESTIONS).toHaveLength(INVASION_QUESTIONS.length);
    expect(INVASION_DEFAULT_GAME_QUESTIONS).toHaveLength(50);

    for (const q of INVASION_DEFAULT_GAME_QUESTIONS) {
      expect(q.title.trim().length).toBeGreaterThan(0);
      if (q.type === 'multiple_choice') {
        expect(q.options.length).toBeGreaterThanOrEqual(2);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
      } else if (q.type === 'unscramble') {
        expect(q.targetWord.trim().length).toBeGreaterThan(0);
        expect(q.scrambledLetters.length).toBe(q.targetWord.length);
      } else if (q.type === 'open_trivia') {
        expect(q.answer.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('filters out mystery_card blocks and falls back to built-in questions when empty', () => {
    const blocks: BlockState[] = [
      {
        id: 1,
        isOpened: false,
        question: {
          id: 1,
          blockNumber: 1,
          type: 'mystery_card',
          title: 'Mystery',
          description: 'Surprise',
          category: 'mystery',
          rewardCoins: 0,
        },
      },
      {
        id: 2,
        isOpened: false,
        question: {
          id: 2,
          blockNumber: 2,
          type: 'open_trivia',
          title: 'What is this?',
          answer: 'A rocket',
          category: 'grammar',
          rewardCoins: 1,
        },
      },
    ];

    const pool = buildInvasionQuestionPool(blocks);
    expect(pool).toHaveLength(1);
    expect(pool[0].title).toBe('What is this?');

    const fallbackPool = buildInvasionQuestionPool([blocks[0]]);
    expect(fallbackPool).toBe(INVASION_DEFAULT_GAME_QUESTIONS);
  });

  it('keeps East Coast hit chips cleanly spaced inside BOARD_VIEWBOX with no overlaps', () => {
    const [vx, vy, vw, vh] = BOARD_VIEWBOX.split(/\s+/).map(Number);
    const chipRadius = 15;

    for (const chip of STATE_HIT_CHIPS) {
      expect(chip.x - chipRadius).toBeGreaterThanOrEqual(vx);
      expect(chip.x + chipRadius).toBeLessThanOrEqual(vx + vw);
      expect(chip.y - chipRadius).toBeGreaterThanOrEqual(vy);
      expect(chip.y + chipRadius).toBeLessThanOrEqual(vy + vh);
    }

    const eastCoast = STATE_HIT_CHIPS.filter(c => c.x === 1258).sort((a, b) => a.y - b.y);
    expect(eastCoast).toHaveLength(8);
    for (let i = 1; i < eastCoast.length; i++) {
      expect(eastCoast[i].y - eastCoast[i - 1].y).toBeGreaterThanOrEqual(34);
    }
  });

  it('renders all cinematic layers with normal alpha blending to prevent washed-out sprites', () => {
    const allScenes = [...INTRO_SCENES, ...Object.values(ENDING_SCENES).flat()];
    for (const scene of allScenes) {
      for (const layer of scene.layers) {
        expect(layer.blend, `Layer ${layer.src} in scene ${scene.id} should use normal blending`).toBe('normal');
      }
    }
  });

  it('keeps state assignments pinned when an intermediate state slot is blank', () => {
    const blocks: BlockState[] = [
      {
        id: 1,
        isOpened: false,
        question: {
          id: 1,
          blockNumber: 1,
          stateId: 'AK',
          type: 'open_trivia',
          title: 'Alaska prompt',
          answer: 'Coat',
          category: 'grammar',
          rewardCoins: 1,
        },
      },
      {
        id: 2,
        isOpened: false,
        question: {
          id: 2,
          blockNumber: 2,
          stateId: 'AL',
          type: 'open_trivia',
          title: '',
          answer: '',
          category: 'grammar',
          rewardCoins: 1,
        },
      },
      {
        id: 3,
        isOpened: false,
        question: {
          id: 3,
          blockNumber: 3,
          stateId: 'AR',
          type: 'open_trivia',
          title: 'Arkansas prompt',
          answer: 'Rocket',
          category: 'grammar',
          rewardCoins: 1,
        },
      },
    ];

    const { stateMap, fallbackPool } = buildStateQuestionAssignments(blocks);
    expect(stateMap['AK'].title).toBe('Alaska prompt');
    expect(stateMap['AR'].title).toBe('Arkansas prompt');
    // Blank AL falls back to a populated question without shifting AR
    expect(stateMap['AL'].title.trim().length).toBeGreaterThan(0);
    expect(fallbackPool.map(q => q.title)).toEqual(['Alaska prompt', 'Arkansas prompt']);
  });
});
