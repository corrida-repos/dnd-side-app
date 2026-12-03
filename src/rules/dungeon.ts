export const DUNGEON_TRAPS = {
  hiddenPit: {
    name: 'Hidden Pit', skill: 'Intelligence (Investigation)', dc: 15,
    trigger: 'Stepping on the lid drops the creature into the pit for 1d6 Bludgeoning damage. The lid stays open.',
    disarm: 'Wedge the lid shut or use Arcane Lock after locating it.',
  },
  poisonedDarts: {
    name: 'Poisoned Darts', skill: 'Wisdom (Perception)', dc: 15,
    trigger: 'A pressure plate fires darts. Roll for each creature in their path. A failed DC 13 Dexterity save means 1d3 hits for 1d6 Poison damage each.',
    disarm: 'Plug the dart holes or jam the plate after locating either one.',
  },
  poisonedNeedle: {
    name: 'Poisoned Needle', skill: 'Wisdom (Perception)', dc: 15,
    trigger: 'Using the wrong key or failing to disarm it triggers the needle. Knock bypasses the mechanism.',
    disarm: 'Once found, disarm it with a DC 15 Dexterity (Sleight of Hand) check.',
  },
} as const;

export type DungeonTrap = keyof typeof DUNGEON_TRAPS;
