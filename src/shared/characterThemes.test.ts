import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_CHARACTER_IDS,
  CHARACTER_THEMES,
  CHARACTER_THEME_LIST,
  getAllCharacterThemeArtUrls,
  getCharacterArtUrl,
  getCharacterIdentity,
  getCharacterThemeCoverage,
  loadSavedCharacterTheme,
  loadSavedMarioMode,
  persistCharacterTheme,
  persistMarioMode,
} from './characterThemes';
import {
  getCardArt,
  getMysteryTheme,
  pickMysteryBlockBacks,
  pickTreasureSpots,
  POKEMON_TREASURE_SPOTS,
  themeCardText,
} from '@/games/mario-party-quiz/data/revealArt';

const PUBLIC_DIR = path.resolve(__dirname, '../../public');

beforeEach(() => {
  localStorage.clear();
});

describe('characterThemes', () => {
  it('resolves a non-empty art URL for all 8 characters across every theme', () => {
    for (const theme of CHARACTER_THEME_LIST) {
      for (const charId of ALL_CHARACTER_IDS) {
        const url = getCharacterArtUrl(charId, theme.id);
        expect(url, `Missing resolved URL for ${theme.id}/${charId}`).toBeTruthy();
      }
      expect(getAllCharacterThemeArtUrls(theme.id).length).toBeGreaterThanOrEqual(8);
    }
  });

  it('falls back to Default art when a character image is missing in a holiday theme', () => {
    expect(getCharacterArtUrl('luigi', 'winter')).toBe(CHARACTER_THEMES.default.characterImages.luigi);
    expect(getCharacterArtUrl('donkey_kong', 'summer')).toBe(CHARACTER_THEMES.default.characterImages.donkey_kong);
    expect(getCharacterArtUrl('luigi', 'summer')).toBe(CHARACTER_THEMES.default.characterImages.luigi);
    expect(getCharacterArtUrl('peach', 'halloween')).toBe(CHARACTER_THEMES.default.characterImages.peach);
  });

  it('reports exact theme coverage counts and missing character IDs', () => {
    expect(getCharacterThemeCoverage('default')).toEqual({ ready: 8, total: 8, missing: [] });
    expect(getCharacterThemeCoverage('summer')).toEqual({
      ready: 6,
      total: 8,
      missing: ['donkey_kong', 'luigi'],
    });
    expect(getCharacterThemeCoverage('winter')).toEqual({
      ready: 7,
      total: 8,
      missing: ['luigi'],
    });
    expect(getCharacterThemeCoverage('halloween')).toEqual({
      ready: 7,
      total: 8,
      missing: ['peach'],
    });
    expect(getCharacterThemeCoverage('pokemon')).toEqual({ ready: 8, total: 8, missing: [] });
  });

  it('references only image files that actually exist under public/', () => {
    for (const theme of CHARACTER_THEME_LIST) {
      const urls = new Set([theme.previewImageUrl, ...Object.values(theme.characterImages).filter(Boolean) as string[]]);
      for (const url of urls) {
        const rel = url.replace(/^\/+/, '');
        const fullPath = path.join(PUBLIC_DIR, rel);
        expect(fs.existsSync(fullPath), `Asset does not exist on disk: ${fullPath}`).toBe(true);
      }
    }
  });

  it('renames the crew only in themes that swap the whole cast', () => {
    expect(getCharacterIdentity('mario', 'pokemon').name).toBe('Charmander');
    expect(getCharacterIdentity('mario', 'pokemon').victoryImageUrl).toContain('pokemon/victory_charmander');
    // Every Pokemon has its own, so the original cast's winner art never shows
    for (const charId of ALL_CHARACTER_IDS) {
      expect(getCharacterIdentity(charId, 'pokemon').victoryImageUrl, charId).toContain('/themes/pokemon/victory_');
    }
    expect(getCharacterIdentity('mario', 'winter').name).toBe('Mario');
    expect(getCharacterIdentity('mario', 'winter').victoryImageUrl).toBeTruthy();
    for (const charId of ALL_CHARACTER_IDS) {
      expect(getCharacterIdentity(charId, 'pokemon').name).not.toBe(getCharacterIdentity(charId, 'default').name);
    }
  });

  it('references only winner and tie pictures that exist under public/', () => {
    const { crew = {}, tieImageUrl } = CHARACTER_THEMES.pokemon;
    const urls = [tieImageUrl, ...Object.values(crew).map(member => member.victoryImageUrl)].filter(Boolean) as string[];
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(fs.existsSync(path.join(PUBLIC_DIR, url)), url).toBe(true);
    }
  });

  it('shows three different places per Pokemon Treasure Chance, all on disk', () => {
    const picked = pickTreasureSpots('pokemon', 3);
    expect(new Set(picked.map(s => s.src)).size).toBe(3);
    const names = POKEMON_TREASURE_SPOTS.map(s => s.name);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    expect(pickTreasureSpots('default', 3).some(s => s.name)).toBe(false);
    const card = getCardArt('super_star_x2', true, 'pokemon')!;
    for (const url of [card, ...POKEMON_TREASURE_SPOTS.map(s => s.src)]) {
      expect(fs.existsSync(path.join(PUBLIC_DIR, url)), url).toBe(true);
    }
    expect(card).not.toBe(getCardArt('super_star_x2', true, 'default'));
  });

  it('swaps Boo for Gimmighoul and King Boo for Alakazam in the Pokemon theme', () => {
    const card = getCardArt('boo_steal_5', true, 'pokemon')!;
    expect(fs.existsSync(path.join(PUBLIC_DIR, card))).toBe(true);
    expect(themeCardText('Boo', 'pokemon')).toBe('Gimmighoul');
    expect(themeCardText('👻 Boo stole 3 coins from Eevee!', 'pokemon')).toBe('🪙 Gimmighoul stole 3 coins from Eevee!');
    const king = getCardArt('king_boo', true, 'pokemon')!;
    expect(fs.existsSync(path.join(PUBLIC_DIR, king))).toBe(true);
    expect(themeCardText('King Boo', 'pokemon')).toBe('Alakazam');
    expect(themeCardText('👑 KING BOO — SHUFFLE!', 'pokemon')).toBe('🌀 ALAKAZAM — SHUFFLE!');
    expect(themeCardText("Roll King Boo's Die!", 'pokemon')).toBe("Roll Alakazam's Die!");
    expect(themeCardText('King Boo', 'default')).toBe('King Boo');
    expect(themeCardText('Boo', 'default')).toBe('Boo');
  });

  it('gives each Pokemon coin card its own picture, all on disk', () => {
    const types = ['coins_3', 'coins_5', 'coins_10', 'gold_star'] as const;
    const urls = types.map(type => getCardArt(type, true, 'pokemon')!);
    expect(new Set(urls).size).toBe(types.length);
    for (const url of urls) {
      expect(url).toContain('/themes/pokemon/');
      expect(fs.existsSync(path.join(PUBLIC_DIR, url)), url).toBe(true);
    }
    expect(getCardArt('coins_3', true, 'winter')).not.toContain('pokemon');
  });

  it('turns Bowser\'s Fury into Gengar\'s Gulp in the Pokemon theme', () => {
    const art = getCardArt('bowser_fury', true, 'pokemon')!;
    expect(art).toContain('/themes/pokemon/');
    expect(fs.existsSync(path.join(PUBLIC_DIR, art))).toBe(true);
    expect(themeCardText("Bowser's Fury", 'pokemon')).toBe("Gengar's Gulp");
    expect(themeCardText("🔥 BOWSER'S FURY! -5 coins to every rival!", 'pokemon')).toBe("🔥 GENGAR'S GULP! -5 coins to every rival!");
    expect(themeCardText("Bowser's Fury", 'default')).toBe("Bowser's Fury");
  });

  it('turns Bowser\'s Revolution into Hoopa Swap in the Pokemon theme', () => {
    const art = getCardArt('bowser_revolution', true, 'pokemon')!;
    expect(art).toContain('/themes/pokemon/');
    expect(fs.existsSync(path.join(PUBLIC_DIR, art))).toBe(true);
    expect(themeCardText("Bowser's Revolution", 'pokemon')).toBe('Hoopa Swap');
    expect(themeCardText("💥 BOWSER'S REVOLUTION! Eevee swapped with Pikachu!", 'pokemon')).toBe('💥 HOOPA SWAP! Eevee swapped with Pikachu!');
    expect(themeCardText('1st place catch-up: no King Boo, Blue Shell, or Bowser cards', 'pokemon')).toBe(
      '1st place catch-up: no Alakazam, Blue Shell, Gengar, or Hoopa cards'
    );
    expect(themeCardText("Bowser's Revolution", 'default')).toBe("Bowser's Revolution");
  });

  it('hides Lucky Cards behind a different named color chest each in the Pokemon theme', () => {
    const backs = pickMysteryBlockBacks(10, 'pokemon');
    expect(new Set(backs.map(b => b.name)).size).toBe(10);
    expect(backs.every(b => b.src === `/assets/themes/pokemon/chest_${b.name!.toLowerCase()}.jpg`)).toBe(true);
    expect(backs.every(b => b.video === b.src.replace('.jpg', '.mp4'))).toBe(true);
    for (const back of backs) {
      for (const url of [back.src, back.video!]) {
        expect(fs.existsSync(path.join(PUBLIC_DIR, url)), `Asset does not exist on disk: ${url}`).toBe(true);
      }
    }
    const plain = pickMysteryBlockBacks(6);
    expect(plain.every(b => b.src.includes('treasureblock_') && !b.name)).toBe(true);
  });

  it('calls Mystery Blocks "Lucky Cards" in the Pokemon theme', () => {
    const art = getCardArt('mystery_blocks', true, 'pokemon')!;
    expect(fs.existsSync(path.join(PUBLIC_DIR, art))).toBe(true);
    expect(themeCardText('Mystery Blocks', 'pokemon')).toBe('Lucky Cards');
    expect(themeCardText('MYSTERY BLOCKS', 'pokemon')).toBe('LUCKY CARDS');
    expect(themeCardText('Pick 1 of 6 ? Blocks', 'pokemon')).toBe('Pick 1 of 6 cards');
    expect(themeCardText('Block 3', 'pokemon')).toBe('Card 3');
    expect(themeCardText('HIT THE MYSTERY BLOCKS', 'pokemon')).toBe('PICK A LUCKY CARD');
    expect(themeCardText('Mystery Blocks', 'default')).toBe('Mystery Blocks');
  });

  it('references only Mystery Block art that exists under public/', () => {
    for (const theme of CHARACTER_THEME_LIST) {
      for (const url of Object.values(getMysteryTheme(theme.id).art)) {
        expect(fs.existsSync(path.join(PUBLIC_DIR, url)), `Asset does not exist on disk: ${url}`).toBe(true);
      }
    }
  });

  it('persists and safely validates saved character theme and Mario mode', () => {
    expect(loadSavedCharacterTheme()).toBe('default');
    expect(loadSavedMarioMode()).toBe('blast');

    persistCharacterTheme('winter');
    expect(loadSavedCharacterTheme()).toBe('winter');

    persistMarioMode('classic');
    expect(loadSavedMarioMode()).toBe('classic');

    localStorage.setItem('superstar_mario_character_theme_v1', 'invalid-theme');
    expect(loadSavedCharacterTheme()).toBe('default');

    localStorage.setItem('superstar_mario_mode_v1', 'invalid-mode');
    expect(loadSavedMarioMode()).toBe('blast');
  });
});
