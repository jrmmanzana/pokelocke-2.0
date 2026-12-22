<!--
SPDX-FileCopyrightText: 2026 Pokelocke contributors

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Pokelocke Item System Migration

PokeRogue models most rewards as modifiers. That works for a roguelite, but it lets one Pokemon stack many held item
modifiers at once, which does not match Pokelocke's mainline-Pokemon rules. Pokelocke should keep the battle engine's
modifier effects, but put a normal bag and one-held-item equipment layer in front of them.

## Target Model

- The run has a bag with item ids and quantities.
- Each living Pokemon can equip at most one held item.
- Consumables and Poke Balls live in the bag and are spent by town or capture flows.
- Held items are equipped from the bag before battle, then represented in battle by exactly one bridged
  `PokemonHeldItemModifier`.
- Unequipping returns the item to the bag.
- Thief, Knock Off, berries, and similar effects operate on the equipped item bridge, then sync back to the Pokelocke bag
  or equipment state.

## Why A Bridge

The engine already has a lot of correct battle behavior behind `Pokemon.getHeldItems()`:

- Leftovers, Shell Bell, berries, Focus Band, type boosters, and stat boosters apply through held item modifiers.
- moves such as Thief, Pluck, Bug Bite, Knock Off, and Fling query or remove `PokemonHeldItemModifier` instances.
- abilities such as Pickpocket, Magician, Harvest, and Unburden use the same path.

Replacing that in one pass would be risky. The migration should instead guarantee that Pokelocke only creates one
equipped held-item modifier per Pokemon, then gradually make item ownership sync with the bag.

## Implementation Phases

1. Add Pokelocke bag and equipment save state.
2. Add a small item catalog that maps Pokelocke item ids to engine modifier type keys where needed.
3. Move route rewards and mart purchases to bag grants instead of direct modifier grants.
4. Add town bag UI for viewing, equipping, unequipping, and using non-battle consumables.
5. Add a battle-start bridge that removes stale Pokelocke held modifiers and creates one modifier for each equipped item.
6. Clamp Pokelocke held item transfers so a target cannot hold more than one item.
7. Sync item loss after battle: consumed or stolen held items leave the equipment slot; non-consumed unequipped items return
   to the bag.

## MVP Restrictions

Until the sync layer is complete:

- route rewards should prefer Poke Ball grants and simple bag items
- held item rewards should be town-only and explicit
- in-battle item use stays disabled
- Classic and Endless should continue using the original modifier system unchanged

