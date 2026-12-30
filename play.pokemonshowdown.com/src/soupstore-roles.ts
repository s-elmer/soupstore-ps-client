/**
 * Soup Store: team roles for B+ Battle Classic (see soupstore/README.md)
 *
 * The Pokémon search can be filtered by the roles a species is able to fill, and
 * the team view shows which roles the team's sets actually fill (their chosen
 * ability and moves) and which are missing.
 *
 * Dependencies: battledata, moves
 */

import { type Dex, type ModdedDex, toID, type ID } from "./battle-dex.ts";
import { BattleLog } from "./battle-log.ts";

declare const require: any;
declare const global: any;
declare const BattleMovedex: any;

export interface Role {
	id: string;
	icon: string;
	name: string;
	moves?: string[];
	abilities?: string[];
	/** Filled by any damaging same-type move that hits both opponents */
	stabSpread?: boolean;
}

export interface RoleSet {
	name?: string;
	species: string;
	item?: string;
	ability?: string;
	moves?: string[];
}

/** Role id -> what fills it, for display */
export type FilledRoles = { [roleid: string]: string[] };

/** Not a role: the search's "two or more roles" (role compression) button */
const COMPRESSION: Role = { id: 'multi', icon: '2+', name: 'Role compression (two or more roles)' };

/** They hit both opponents, but knock the user out */
const SELF_KO_MOVES = ['explosion', 'mistyexplosion', 'selfdestruct'];

export const SoupStoreRoles = new class {
	readonly roles: readonly Role[] = [
		{ id: 'intimidate', icon: '😠', name: 'Intimidate', abilities: ['Intimidate'] },
		{ id: 'fakeout', icon: '✋', name: 'Fake Out', moves: ['Fake Out'] },
		{ id: 'speed', icon: '💨', name: 'Speed control', moves: ['Trick Room', 'Tailwind'] },
		{ id: 'redirect', icon: '🎯', name: 'Redirection', moves: ['Follow Me', 'Rage Powder'] },
		{
			id: 'cleric', icon: '💚', name: 'Cleric', moves: [
				'Heal Pulse', 'Floral Healing', 'Life Dew', 'Pollen Puff', 'Wish', 'Heal Bell', 'Aromatherapy',
				'Jungle Healing', 'Lunar Blessing', 'Healing Wish', 'Lunar Dance',
			],
		},
		{
			id: 'weather', icon: '⛅', name: 'Weather/Terrain', abilities: [
				'Drizzle', 'Drought', 'Sand Stream', 'Snow Warning', 'Orichalcum Pulse', 'Hadron Engine',
				'Electric Surge', 'Grassy Surge', 'Misty Surge', 'Psychic Surge', 'Sand Spit', 'Seed Sower',
				'Primordial Sea', 'Desolate Land', 'Delta Stream',
			],
		},
		{ id: 'prankster', icon: '🃏', name: 'Prankster', abilities: ['Prankster'] },
		{ id: 'screens', icon: '🛡️', name: 'Screens', moves: ['Reflect', 'Light Screen', 'Aurora Veil'] },
		{ id: 'spread', icon: '💥', name: 'STAB spread move', stabSpread: true },
	];

	spreadMoveCache: { [dexid: string]: Dex.Move[] } = {};

	appliesTo(format: string) {
		return format.includes('bbattleclassic');
	}

	get(roleid: string): Role | undefined {
		if (roleid === COMPRESSION.id) return COMPRESSION;
		return this.roles.find(role => role.id === roleid);
	}

	spreadMoves(dex: ModdedDex) {
		let moves = this.spreadMoveCache[dex.modid];
		if (moves) return moves;
		moves = this.spreadMoveCache[dex.modid] = [];
		for (const id in BattleMovedex) {
			const move = dex.moves.get(id);
			if (move.category === 'Status' || move.isZ || move.isMax || SELF_KO_MOVES.includes(move.id)) continue;
			if (move.target === 'allAdjacentFoes' || move.target === 'allAdjacent') moves.push(move);
		}
		return moves;
	}

	private fill(
		abilities: ID[], types: readonly string[], knows: (moveid: ID) => boolean, dex: ModdedDex
	): FilledRoles {
		const filled: FilledRoles = {};
		for (const role of this.roles) {
			const via = [
				...(role.abilities || []).filter(ability => abilities.includes(toID(ability))),
				...(role.moves || []).filter(move => knows(toID(move))),
			];
			if (role.stabSpread) {
				for (const move of this.spreadMoves(dex)) {
					if (!types.includes(move.type) || !knows(move.id)) continue;
					via.push(move.target === 'allAdjacent' ? `${move.name} (also hits your partner)` : move.name);
				}
			}
			if (via.length) filled[role.id] = via;
		}
		return filled;
	}

	/** Roles a species is able to fill. A Mega also has its abilities from before Mega Evolving. */
	forSpecies(speciesid: string, dex: ModdedDex, canLearn: (moveid: ID) => boolean): FilledRoles {
		const species = dex.species.get(speciesid);
		const abilities = Object.values(species.abilities).map(toID);
		if (species.isMega) {
			const base = typeof species.battleOnly === 'string' ? species.battleOnly : species.baseSpecies;
			abilities.push(...Object.values(dex.species.get(base).abilities).map(toID));
		}
		return this.fill(abilities, species.types, canLearn, dex);
	}

	/** Roles a set fills with its chosen ability and moves (and its Mega's ability) */
	forSet(set: RoleSet, dex: ModdedDex): FilledRoles {
		let species = dex.species.get(set.species);
		const item = dex.items.get(set.item || '');
		const megaName = item.megaStone?.[species.name] || item.megaStone?.[species.baseSpecies];
		if (megaName && dex.species.get(megaName).exists) species = dex.species.get(megaName);
		const abilities = [toID(set.ability)];
		if (species.isMega) abilities.push(toID(species.abilities['0']));
		const moves = (set.moves || []).map(toID);
		return this.fill(abilities, species.types, moveid => moves.includes(moveid), dex);
	}

	/** Short description of what fills a role in the search */
	describe(role: Role) {
		if (role === COMPRESSION) return role.name;
		if (role.stabSpread) return `${role.name}: damaging same-type move that hits both opponents`;
		const list = (role.moves || role.abilities)!;
		if (list.length === 1 && list[0] === role.name) return role.name;
		return `${role.name}: ${list.join(', ')}`;
	}

	/** The row of role filter buttons above the Pokémon search results */
	renderSearchBar(active: string[]) {
		let buf = `<div class="ss-rolebar"><span class="ss-rolelabel">Roles:</span>`;
		for (const role of [...this.roles, COMPRESSION]) {
			const on = active.includes(role.id);
			buf += `<button type="button" class="ss-rolebutton${on ? ' ss-on' : ''}" data-role="${role.id}" `;
			buf += `aria-pressed="${on ? 'true' : 'false'}" title="${BattleLog.escapeHTML(this.describe(role))}">${role.icon}</button>`;
		}
		return buf + `</div>`;
	}

	/** Compact icons for one Pokémon, with its roles in the tooltip */
	renderIcons(filled: FilledRoles) {
		const roles = this.roles.filter(role => filled[role.id]);
		const title = roles.map(role => `${role.name}: ${filled[role.id].join(', ')}`).join('\n');
		return `<span class="ss-roleicons" title="${BattleLog.escapeHTML(title)}">${roles.map(role => role.icon).join('')}</span>`;
	}

	/** Role icons under a Pokémon's card in the team view */
	renderCard(set: RoleSet, dex: ModdedDex) {
		if (!set.species) return '';
		const filled = this.forSet(set, dex);
		if (!Object.keys(filled).length) return '';
		return `<div class="ss-cardroles">Roles: ${this.renderIcons(filled)}</div>`;
	}

	/** Which roles the team fills and which it's missing */
	renderTeam(sets: RoleSet[], dex: ModdedDex) {
		const team = sets.filter(set => set.species).map(set => ({
			name: set.name || dex.species.get(set.species).name,
			filled: this.forSet(set, dex),
		}));
		if (!team.length) return '';
		// (no loop: our build can't compile closures over loop variables)
		const icons = this.roles.map(role => {
			const fillers = team.filter(member => member.filled[role.id]);
			const detail = fillers.map(member => `${member.name} (${member.filled[role.id].join(', ')})`);
			const title = fillers.length ? `${role.name}: ${detail.join('; ')}` : `Missing: ${this.describe(role)}`;
			const missing = fillers.length ? '' : ' ss-missing';
			const count = fillers.length ? `<small>${fillers.length}</small>` : '';
			return `<span class="ss-teamrole${missing}" title="${BattleLog.escapeHTML(title)}">${role.icon}${count}</span>`;
		});
		return `<div class="ss-teamroles"><span class="ss-rolelabel">Team roles:</span>${icons.join('')}</div>`;
	}
};

if (typeof require === 'function') {
	// in Node
	global.SoupStoreRoles = SoupStoreRoles;
}
