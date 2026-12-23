import { CHARACTERS } from '@/games/mario-party-quiz/data/characters';
import { getAllCharacterThemeArtUrls } from '@/shared/characterThemes';
import { CharacterThemeId, RewardCardType } from '@/shared/types';

const ART = {
  coin1: '/assets/effects/reveal_mariocoin_1.jpg',
  coins3: '/assets/effects/reveal_mariocoins_3.jpg',
  mushroom: '/assets/effects/reveal_mariosupermushroom.jpeg',
  treasure: '/assets/effects/reveal_supercoins.jpg',
  powBlock: '/assets/effects/reveal_mariopblock.jpg',
  goldStar: '/assets/effects/reveal_mariogoldenstar.jpeg',
  blooper: '/assets/effects/reveal_blooperink.jpg',
  piranha: '/assets/effects/reveal_piranhaplant.jpg',
  nabbit: '/assets/effects/reveal_nabbit.jpg',
  bowserRevolution: '/assets/effects/reveal_bowserrevolution.jpg',
  bowserFury: '/assets/effects/reveal_bowsersfury.jpg',
  boo: '/assets/effects/reveal_boo.jpg',
  kingBoo: '/assets/effects/reveal_kingboo.jpeg',
} as const;

const REVEAL_ART_BY_TYPE: Partial<Record<RewardCardType, string>> = {
  coins_1: ART.coin1,
  great_coins_3: ART.coins3,
  coins_3: ART.coins3,
  wonderful_coins_5: ART.coins3,
  coins_5: ART.coins3,
  super_coins_10: ART.coins3,
  coins_10: ART.coins3,
  gold_star: ART.goldStar,
  mystery_blocks: ART.coins3,
  blooper: ART.blooper,
  super_star_x2: ART.mushroom,
  mushroom_x2: ART.mushroom,
  pow_block: ART.powBlock,
  hidden_block: ART.powBlock,
  bowser_revolution: ART.bowserRevolution,
  bowser_fury: ART.bowserFury,
  king_boo: ART.kingBoo,
  boo_steal_10: ART.kingBoo,
  ghost_steal_5: ART.boo,
  boo_steal_5: ART.boo,
};

/** Mirrors the outcome kinds of the Classic Mystery Blocks. */
type MysteryOutcomeKind =
  | 'treasure'
  | 'super_star'
  | 'gift_all'
  | 'gift_one'
  | 'bust'
  | 'piranha'
  | 'draw_again';

export interface MysteryTheme {
  /** Picture per outcome. An outcome without one keeps its plain coloured card. */
  art: Partial<Record<MysteryOutcomeKind, string>>;
  /** Who takes the coins away: 0 coins, and 0 coins + round over. */
  bust: { title: string; name: string; emoji: string };
  piranha: { title: string; name: string; nameJa: string };
  /** Show pictures uncropped (2:3 cards) instead of filling the full column. */
  wholeArt?: boolean;
}

const MARIO_MYSTERY: MysteryTheme = {
  art: { bust: ART.nabbit, piranha: ART.piranha },
  bust: { title: 'NABBIT!', name: 'Nabbit', emoji: '🐰' },
  piranha: { title: 'PIRANHA!', name: 'Piranha Plant', nameJa: 'パックンフラワー' },
};

const POKEMON_MYSTERY: MysteryTheme = {
  art: {
    bust: '/assets/themes/pokemon/mystery_nothing.jpg',
    piranha: '/assets/themes/pokemon/mystery_nothing_round_over.jpg',
    treasure: '/assets/themes/pokemon/mystery_treasure.jpg',
    super_star: '/assets/themes/pokemon/mystery_treasure_round_over.jpg',
    gift_one: '/assets/themes/pokemon/mystery_gift_one.jpg',
    gift_all: '/assets/themes/pokemon/mystery_gift_everyone.jpg',
    draw_again: '/assets/themes/pokemon/mystery_draw_again.jpg',
  },
  bust: { title: 'THIEVUL!', name: 'Thievul', emoji: '🦊' },
  piranha: { title: 'CHARIZARD!', name: 'Charizard', nameJa: 'リザードン' },
  wholeArt: true,
};

export function getMysteryTheme(theme: CharacterThemeId): MysteryTheme {
  return theme === 'pokemon' ? POKEMON_MYSTERY : MARIO_MYSTERY;
}

export const TREASURE_BLOCK_BACKS = [
  '/assets/effects/treasureblock_red.jpeg',
  '/assets/effects/treasureblock_yellow.jpeg',
  '/assets/effects/treasureblock_green.jpeg',
  '/assets/effects/treasureblock_blue.jpeg',
  '/assets/effects/treasureblock_orange.jpeg',
  '/assets/effects/treasureblock_purple.jpeg',
] as const;

/** The picture on the back of a Lucky Card. */
export interface BlockBack {
  src: string;
  /** English color name shown on the card, for students to say when they pick. */
  name?: string;
  /** A looping clip played over `src`, which is its first frame. */
  video?: string;
}

/** The Pokemon theme hides each Lucky Card behind a colored treasure chest instead. */
export const POKEMON_CHEST_BACKS: readonly BlockBack[] = [
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Purple',
  'Pink',
  'Brown',
  'Black',
  'White',
].map(name => {
  const file = `/assets/themes/pokemon/chest_${name.toLowerCase()}`;
  return { name, src: `${file}.jpg`, video: `${file}.mp4` };
});

export function pickMysteryBlockBacks(count: number, theme: CharacterThemeId = 'default'): BlockBack[] {
  const deck: BlockBack[] =
    theme === 'pokemon' ? [...POKEMON_CHEST_BACKS] : TREASURE_BLOCK_BACKS.map(src => ({ src }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: count }, (_, i) => deck[i % deck.length]);
}

/** A place to search in Treasure Chance. `focus` keeps its landmark in view on a tall card. */
export interface TreasureSpot {
  src: string;
  focus: string;
  /** English place name shown on the card, for students to say when they pick. */
  name?: string;
}

const spot = (file: string, name: string, focusX: number): TreasureSpot => ({
  name,
  src: `/assets/themes/pokemon/treasure_spot_${file}.jpg`,
  focus: `${focusX}% 50%`,
});

const POKEMON_TREASURE_CARD = '/assets/themes/pokemon/treasure_chance.jpg';

export const POKEMON_TREASURE_SPOTS: readonly TreasureSpot[] = [
  spot('crystal_cave', 'Crystal Cave', 75),
  spot('beach', 'Beach', 20),
  spot('desert', 'Desert', 72),
  spot('hot_spring', 'Hot Springs', 75),
  spot('volcano', 'Volcano', 73),
  spot('town', 'Town', 60),
  spot('meadow', 'Green Hills', 96),
  spot('ice_cave', 'Ice Cave', 92),
];

/** The pictures on the Treasure Chance pick cards: different places if the theme has them. */
export function pickTreasureSpots(theme: CharacterThemeId, count: number): TreasureSpot[] {
  if (theme !== 'pokemon') {
    return Array.from({ length: count }, () => ({ src: ART.treasure, focus: '50% 50%' }));
  }
  const deck = [...POKEMON_TREASURE_SPOTS];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.slice(0, count);
}

const pokemonCard = (file: string) => `/assets/themes/pokemon/card_${file}.jpg`;

/** Reward cards with a Pokemon picture. A card not listed keeps the original one. */
const POKEMON_CARD_ART: Partial<Record<RewardCardType, string>> = {
  great_coins_3: pokemonCard('coins_3'),
  coins_3: pokemonCard('coins_3'),
  wonderful_coins_5: pokemonCard('coins_5'),
  coins_5: pokemonCard('coins_5'),
  super_coins_10: pokemonCard('coins_10'),
  coins_10: pokemonCard('coins_10'),
  gold_star: pokemonCard('gold_star'),
  mystery_blocks: pokemonCard('lucky_cards'),
  ghost_steal_5: pokemonCard('boo'),
  boo_steal_5: pokemonCard('boo'),
  king_boo: pokemonCard('king_boo'),
  boo_steal_10: pokemonCard('king_boo'),
  // Animated: an animated WebP plays in a plain <img>
  bowser_fury: '/assets/themes/pokemon/card_gengar.webp',
  bowser_revolution: pokemonCard('hoopa'),
};

/** Card wording for themes that swap a card's character. */
export function themeCardText(text: string, theme: CharacterThemeId): string {
  if (theme !== 'pokemon') return text;
  // King Boo first, so the plain "Boo" rule cannot split the name
  return text
    // Mystery Blocks are "Lucky Cards" here: the card shows cards, not blocks
    .replace(/hit the mystery blocks/gi, 'PICK A LUCKY CARD')
    .replace(/\bmystery blocks\b/gi, match => (match === 'MYSTERY BLOCKS' ? 'LUCKY CARDS' : 'Lucky Cards'))
    .replace(/\? Blocks\b/g, 'cards')
    .replace(/^Block (?=\d+$)/, 'Card ')
    .replace(/\bTreasure Block\b/g, 'Treasure Card')
    .replace(/👑 (?=King Boo)/gi, '🌀 ')
    .replace(/\bking boo\b/gi, match => (match === 'KING BOO' ? 'ALAKAZAM' : 'Alakazam'))
    .replace(/👻 (?=Boo)/g, '🪙 ')
    .replace(/\bboo\b/gi, match => (match === 'BOO' ? 'GIMMIGHOUL' : 'Gimmighoul'))
    .replace(/\bbowser['’]s fury\b/gi, match => (match === match.toUpperCase() ? "GENGAR'S GULP" : "Gengar's Gulp"))
    .replace(/\bbowser['’]s revolution\b/gi, match => (match === match.toUpperCase() ? 'HOOPA SWAP' : 'Hoopa Swap'))
    .replace(/, or Bowser cards\b/g, ', Gengar, or Hoopa cards');
}

export function getRevealArt(type: RewardCardType): string | undefined {
  return REVEAL_ART_BY_TYPE[type];
}

/** Classic turns the Super Mushroom slot into "Treasure Chance!", with its own art. */
export function getCardArt(
  type: RewardCardType,
  classic: boolean,
  theme: CharacterThemeId = 'default'
): string | undefined {
  if (classic && (type === 'super_star_x2' || type === 'mushroom_x2')) {
    return theme === 'pokemon' ? POKEMON_TREASURE_CARD : ART.treasure;
  }
  return (theme === 'pokemon' ? POKEMON_CARD_ART[type] : undefined) ?? REVEAL_ART_BY_TYPE[type];
}

const ALL_REVEAL_URLS: readonly string[] = [
  ...Object.values(ART),
  ...TREASURE_BLOCK_BACKS,
  ...Object.values(CHARACTERS).map(c => c.imageUrl).filter(Boolean),
  ...Object.values(CHARACTERS).map(c => c.victoryImageUrl).filter(Boolean),
  ...Object.values(CHARACTERS).map(c => c.teamArtUrl).filter(Boolean),
];

const preloadedArt = new Map<string, HTMLImageElement>();

/** Decode card art and team avatars once so flips do not wait on the network. */
export function preloadRevealArt(characterTheme: CharacterThemeId = 'default') {
  if (typeof window === 'undefined') return;
  const urls = [
    ...ALL_REVEAL_URLS,
    ...getAllCharacterThemeArtUrls(characterTheme),
    ...Object.values(getMysteryTheme(characterTheme).art),
    ...(characterTheme === 'pokemon'
      ? [
          ...Object.values(POKEMON_CARD_ART),
          ...POKEMON_CHEST_BACKS.map(back => back.src),
          POKEMON_TREASURE_CARD,
          ...POKEMON_TREASURE_SPOTS.map(s => s.src),
        ]
      : []),
  ];
  for (const src of urls) {
    if (preloadedArt.has(src)) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    img.decode?.().catch(() => {});
    preloadedArt.set(src, img);
  }
}
