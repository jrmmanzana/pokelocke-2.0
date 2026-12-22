/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getPokemonNameWithAffix } from "#app/messages";
import { Command } from "#enums/command";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import type { Pokemon } from "#field/pokemon";
import { AttackMove, type Move } from "#moves/move";
import { PokemonMove } from "#moves/pokemon-move";
import { markPowerUsed } from "#pokelocke/rules/battle-powers";
import { toCamelCase } from "#utils/strings";
import i18next from "i18next";

/** The Z-Move of every type. */
const Z_MOVES: Readonly<Partial<Record<PokemonType, MoveId>>> = {
  [PokemonType.NORMAL]: MoveId.BREAKNECK_BLITZ__PHYSICAL,
  [PokemonType.FIGHTING]: MoveId.ALL_OUT_PUMMELING__PHYSICAL,
  [PokemonType.FLYING]: MoveId.SUPERSONIC_SKYSTRIKE__PHYSICAL,
  [PokemonType.POISON]: MoveId.ACID_DOWNPOUR__PHYSICAL,
  [PokemonType.GROUND]: MoveId.TECTONIC_RAGE__PHYSICAL,
  [PokemonType.ROCK]: MoveId.CONTINENTAL_CRUSH__PHYSICAL,
  [PokemonType.BUG]: MoveId.SAVAGE_SPIN_OUT__PHYSICAL,
  [PokemonType.GHOST]: MoveId.NEVER_ENDING_NIGHTMARE__PHYSICAL,
  [PokemonType.STEEL]: MoveId.CORKSCREW_CRASH__PHYSICAL,
  [PokemonType.FIRE]: MoveId.INFERNO_OVERDRIVE__PHYSICAL,
  [PokemonType.WATER]: MoveId.HYDRO_VORTEX__PHYSICAL,
  [PokemonType.GRASS]: MoveId.BLOOM_DOOM__PHYSICAL,
  [PokemonType.ELECTRIC]: MoveId.GIGAVOLT_HAVOC__PHYSICAL,
  [PokemonType.PSYCHIC]: MoveId.SHATTERED_PSYCHE__PHYSICAL,
  [PokemonType.ICE]: MoveId.SUBZERO_SLAMMER__PHYSICAL,
  [PokemonType.DRAGON]: MoveId.DEVASTATING_DRAKE__PHYSICAL,
  [PokemonType.DARK]: MoveId.BLACK_HOLE_ECLIPSE__PHYSICAL,
  [PokemonType.FAIRY]: MoveId.TWINKLE_TACKLE__PHYSICAL,
};

/** Power of the Z-Move by the highest power of the move it is based on, as in the main series. */
const Z_POWERS: readonly [upTo: number, zPower: number][] = [
  [55, 100],
  [65, 120],
  [75, 140],
  [85, 160],
  [95, 175],
  [100, 180],
  [110, 185],
  [125, 190],
  [130, 195],
];
const MAX_Z_POWER = 200;
const MULTI_HIT_Z_POWER = 140;
const ONE_HIT_KO_Z_POWER = 180;
/** For moves whose power depends on the situation, such as Low Kick. */
const VARIABLE_Z_POWER = 160;
const FIXED_DAMAGE_Z_POWER = 100;

export function getZPower(move: Move): number {
  if (move.hasAttr("OneHitKOAttr")) {
    return ONE_HIT_KO_Z_POWER;
  }
  if (move.hasAttr("FixedDamageAttr")) {
    return FIXED_DAMAGE_Z_POWER;
  }
  if (move.hasAttr("MultiHitAttr")) {
    return MULTI_HIT_Z_POWER;
  }
  if (move.power <= 1) {
    return VARIABLE_Z_POWER;
  }
  return Z_POWERS.find(([upTo]) => move.power <= upTo)?.[1] ?? MAX_Z_POWER;
}

/**
 * An attack powered up for a single use. It keeps the id of the original,
 * so that its animation, PP and anything that remembers used moves carry on as usual.
 */
export class ZPoweredMove extends PokemonMove {
  private readonly zMove: Move;

  constructor(
    private readonly user: Pokemon,
    private readonly original: PokemonMove,
    zMoveId: MoveId,
  ) {
    super(original.moveId, original.ppUsed, original.ppUp, original.maxPpOverride);
    const { id, type, category, pp, generation } = original.getMove();
    this.zMove = new AttackMove(id, type, category, getZPower(original.getMove()), -1, pp, -1, 0, generation);
    this.zMove.makesContact(false);
    this.zMove.name = i18next.t(`move:${toCamelCase(MoveId[zMoveId])}.name`);
    this.zMove.effect = "A Z-Move that never misses. It loses the extra effects of the original move.";
  }

  public override getMove(): Move {
    // The parent constructor may ask before there is a Z-Move.
    return this.zMove ?? super.getMove();
  }

  public override usePp(count = 1): void {
    this.original.usePp(count);
    this.ppUsed = this.original.ppUsed;
    markPowerUsed(Command.Z_MOVE);
    globalScene.phaseManager.queueMessage(
      `${getPokemonNameWithAffix(this.user)} surrounds itself with Z-Power and unleashes its full force!`,
    );
  }
}

/** @returns The Z-Move that an attack turns into, or `null` for status moves and Struggle */
export function createZMove(user: Pokemon, move: PokemonMove): ZPoweredMove | null {
  const { id, type, category } = move.getMove();
  const zMoveId = Z_MOVES[type];
  return category === MoveCategory.STATUS || id === MoveId.STRUGGLE || zMoveId === undefined
    ? null
    : new ZPoweredMove(user, move, zMoveId);
}
