import { CharacterId, CharacterThemeId, MarioMode } from '@/shared/types';
import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';

export interface CharacterThemeConfig {
  id: CharacterThemeId;
  label: string;
  shortLabel: string;
  emoji: string;
  description: string;
  accentGradient: string;
  badgeClass: string;
  previewImageUrl: string;
  characterImages: Partial<Record<CharacterId, string>>;
  /** For themes that swap the whole cast: who stands in for each team slot. */
  crew?: Partial<Record<CharacterId, { name: string; catchphrase: string; victoryImageUrl?: string }>>;
  /** Winner-screen picture for a tie. Its middle is left clear for the tied teams. */
  tieImageUrl?: string;
}

export const ALL_CHARACTER_IDS: readonly CharacterId[] = [
  'yoshi',
  'mario',
  'peach',
  'daisy',
  'donkey_kong',
  'luigi',
  'rosalina',
  'toad',
] as const;

export const CHARACTER_THEMES: Record<CharacterThemeId, CharacterThemeConfig> = {
  default: {
    id: 'default',
    label: 'Default',
    shortLabel: 'Default',
    emoji: '⭐',
    description: 'Classic crew portraits',
    accentGradient: 'from-amber-400 via-yellow-400 to-orange-400',
    badgeClass: 'bg-amber-400/20 text-amber-200 border-amber-300/50',
    previewImageUrl: '/assets/characters/normal/teamart_mario.jpg',
    characterImages: {
      yoshi: '/assets/characters/normal/teamart_yoshi.jpg',
      mario: '/assets/characters/normal/teamart_mario.jpg',
      peach: '/assets/characters/normal/teamart_peach.jpg',
      daisy: '/assets/characters/normal/teamart_daisy.jpg',
      donkey_kong: '/assets/characters/normal/teamart_dk.jpg',
      luigi: '/assets/characters/normal/teamart_luigi.jpg',
      rosalina: '/assets/characters/normal/teamart_rosalina.jpg',
      toad: '/assets/characters/normal/teamart_toad.jpg',
    },
  },
  summer: {
    id: 'summer',
    label: 'Summer',
    shortLabel: 'Summer',
    emoji: '☀️',
    description: 'Sunny beach outfits for the crew',
    accentGradient: 'from-amber-400 via-orange-400 to-yellow-300',
    badgeClass: 'bg-orange-400/20 text-orange-200 border-orange-300/50',
    previewImageUrl: '/assets/characters/summer/avatar_summer_mario.jpeg',
    characterImages: {
      daisy: '/assets/characters/summer/avatar_summer_daisy.jpeg',
      mario: '/assets/characters/summer/avatar_summer_mario.jpeg',
      peach: '/assets/characters/summer/avatar_summer_peach.jpeg',
      rosalina: '/assets/characters/summer/avatar_summer_rosalina.jpeg',
      toad: '/assets/characters/summer/avatar_summer_toad.jpeg',
      yoshi: '/assets/characters/summer/avatar_summer_yoshi.jpeg',
    },
  },
  winter: {
    id: 'winter',
    label: 'Winter',
    shortLabel: 'Winter',
    emoji: '❄️',
    description: 'Cozy holiday & snowy costumes',
    accentGradient: 'from-cyan-400 via-sky-400 to-blue-500',
    badgeClass: 'bg-cyan-400/20 text-cyan-200 border-cyan-300/50',
    previewImageUrl: '/assets/characters/winter/avatar_winter_mario.jpeg',
    characterImages: {
      daisy: '/assets/characters/winter/avatar_winter_daisy.jpeg',
      donkey_kong: '/assets/characters/winter/avatar_winter_dk.jpeg',
      mario: '/assets/characters/winter/avatar_winter_mario.jpeg',
      peach: '/assets/characters/winter/avatar_winter_peach.jpeg',
      rosalina: '/assets/characters/winter/avatar_winter_rosalina.jpeg',
      toad: '/assets/characters/winter/avatar_winter_toad.jpeg',
      yoshi: '/assets/characters/winter/avatar_winter_yoshi.jpeg',
    },
  },
  halloween: {
    id: 'halloween',
    label: 'Halloween',
    shortLabel: 'Halloween',
    emoji: '🎃',
    description: 'Spooky costumes & pumpkin vibes',
    accentGradient: 'from-orange-500 via-purple-500 to-amber-400',
    badgeClass: 'bg-purple-500/25 text-orange-200 border-orange-400/50',
    previewImageUrl: '/assets/characters/halloween/avatar_halloween_mario.jpeg',
    characterImages: {
      daisy: '/assets/characters/halloween/avatar_halloween_daisy.jpeg',
      donkey_kong: '/assets/characters/halloween/avatar_halloween_dk.jpeg',
      luigi: '/assets/characters/halloween/avatar_halloween_luigi.jpeg',
      mario: '/assets/characters/halloween/avatar_halloween_mario.jpeg',
      rosalina: '/assets/characters/halloween/avatar_halloween_rosalina.jpeg',
      toad: '/assets/characters/halloween/avatar_halloween_toad.jpeg',
      yoshi: '/assets/characters/halloween/avatar_halloween_yoshi.jpeg',
    },
  },
  pokemon: {
    id: 'pokemon',
    label: 'Pokemon',
    shortLabel: 'Pokemon',
    emoji: '⚡',
    description: 'Pokemon teams & Mystery Blocks',
    accentGradient: 'from-yellow-300 via-amber-400 to-red-500',
    badgeClass: 'bg-yellow-400/20 text-yellow-100 border-yellow-300/50',
    previewImageUrl: '/assets/themes/pokemon/team_pikachu.jpg',
    // Slots keep their Mario ids (and team colours); only the picture and name change
    characterImages: {
      yoshi: '/assets/themes/pokemon/team_bulbasaur.jpg',
      mario: '/assets/themes/pokemon/team_charmander.jpg',
      peach: '/assets/themes/pokemon/team_jigglypuff.jpg',
      daisy: '/assets/themes/pokemon/team_pikachu.jpg',
      donkey_kong: '/assets/themes/pokemon/team_eevee.jpg',
      luigi: '/assets/themes/pokemon/team_treecko.jpg',
      rosalina: '/assets/themes/pokemon/team_squirtle.jpg',
      toad: '/assets/themes/pokemon/team_togepi.jpg',
    },
    tieImageUrl: '/assets/themes/pokemon/tie.jpg',
    // Winner pictures keep the Pokemon on the left, so the text goes on the right
    crew: {
      yoshi: { name: 'Bulbasaur', catchphrase: 'Bulba, bulbasaur!', victoryImageUrl: '/assets/themes/pokemon/victory_bulbasaur.jpg' },
      mario: { name: 'Charmander', catchphrase: 'Char, char!', victoryImageUrl: '/assets/themes/pokemon/victory_charmander.jpg' },
      peach: { name: 'Jigglypuff', catchphrase: 'Jiggly, puff!', victoryImageUrl: '/assets/themes/pokemon/victory_jigglypuff.jpg' },
      daisy: { name: 'Pikachu', catchphrase: 'Pika pika!', victoryImageUrl: '/assets/themes/pokemon/victory_pikachu.jpg' },
      donkey_kong: { name: 'Eevee', catchphrase: 'Vee, vee!', victoryImageUrl: '/assets/themes/pokemon/victory_eevee.jpg' },
      luigi: { name: 'Treecko', catchphrase: 'Treecko!', victoryImageUrl: '/assets/themes/pokemon/victory_treecko.jpg' },
      rosalina: { name: 'Squirtle', catchphrase: 'Squirtle, squirtle!', victoryImageUrl: '/assets/themes/pokemon/victory_squirtle.jpg' },
      toad: { name: 'Togepi', catchphrase: 'Toge-priii!', victoryImageUrl: '/assets/themes/pokemon/victory_togepi.jpg' },
    },
  },
};

export const CHARACTER_THEME_LIST: CharacterThemeConfig[] = [
  CHARACTER_THEMES.default,
  CHARACTER_THEMES.summer,
  CHARACTER_THEMES.winter,
  CHARACTER_THEMES.halloween,
  CHARACTER_THEMES.pokemon,
];

const CHARACTER_THEME_STORAGE_KEY = 'superstar_mario_character_theme_v1';
const MARIO_MODE_STORAGE_KEY = 'superstar_mario_mode_v1';

export function getCharacterTheme(id: CharacterThemeId): CharacterThemeConfig {
  return CHARACTER_THEMES[id] ?? CHARACTER_THEMES.default;
}

export function getCharacterArtUrl(characterId: CharacterId, themeId: CharacterThemeId): string {
  return (
    CHARACTER_THEMES[themeId]?.characterImages[characterId] ??
    CHARACTER_THEMES.default.characterImages[characterId] ??
    CHARACTERS[characterId]?.imageUrl ??
    ''
  );
}

/** Name, catchphrase and winner picture for a team slot under the chosen theme. */
export function getCharacterIdentity(
  characterId: CharacterId,
  themeId: CharacterThemeId
): { name: string; catchphrase: string; victoryImageUrl?: string } {
  const base = CHARACTERS[characterId];
  const standIn = getCharacterTheme(themeId).crew?.[characterId];
  // A stand-in only ever shows its own winner picture, never the original character's
  if (standIn) return standIn;
  return { name: base.name, catchphrase: base.catchphrase, victoryImageUrl: base.victoryImageUrl };
}

export function isCharacterThemedIn(characterId: CharacterId, themeId: CharacterThemeId): boolean {
  return Boolean(CHARACTER_THEMES[themeId]?.characterImages[characterId]);
}

export function getCharacterThemeCoverage(themeId: CharacterThemeId): {
  ready: number;
  total: number;
  missing: CharacterId[];
} {
  const missing = ALL_CHARACTER_IDS.filter(id => !isCharacterThemedIn(id, themeId));
  return {
    ready: ALL_CHARACTER_IDS.length - missing.length,
    total: ALL_CHARACTER_IDS.length,
    missing,
  };
}

export function getAllCharacterThemeArtUrls(themeId: CharacterThemeId): string[] {
  const urls = new Set<string>();
  const config = getCharacterTheme(themeId);
  if (config.previewImageUrl) urls.add(config.previewImageUrl);
  for (const id of ALL_CHARACTER_IDS) {
    const url = getCharacterArtUrl(id, themeId);
    if (url) urls.add(url);
  }
  return Array.from(urls);
}

export function loadSavedCharacterTheme(): CharacterThemeId {
  try {
    const raw = localStorage.getItem(CHARACTER_THEME_STORAGE_KEY);
    if (raw && raw in CHARACTER_THEMES) {
      return raw as CharacterThemeId;
    }
  } catch {
    // Storage unavailable
  }
  return 'default';
}

export function persistCharacterTheme(id: CharacterThemeId): void {
  try {
    localStorage.setItem(CHARACTER_THEME_STORAGE_KEY, id);
  } catch {
    // Storage unavailable
  }
}

export function loadSavedMarioMode(): MarioMode {
  try {
    const raw = localStorage.getItem(MARIO_MODE_STORAGE_KEY);
    if (raw === 'blast' || raw === 'classic') {
      return raw;
    }
  } catch {
    // Storage unavailable
  }
  return 'blast';
}

export function persistMarioMode(mode: MarioMode): void {
  try {
    localStorage.setItem(MARIO_MODE_STORAGE_KEY, mode);
  } catch {
    // Storage unavailable
  }
}
