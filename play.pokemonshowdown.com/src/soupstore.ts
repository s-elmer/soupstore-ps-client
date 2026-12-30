/**
 * Soup Store helpers for the new client (see soupstore/README.md). The old
 * client has its own copy in oldclient/soupstore.js; keep them in sync.
 *
 * - Hiding formats other than ours unless the "Show all formats" option is on.
 * - Defaulting new searches, challenges and teams to our format.
 * - Live news from Config.newsURL.
 * - Converting teams built for Champions formats into Soup Store teams.
 *
 * Dependencies: client-main, battle-log
 */

import { PS, Config } from "./client-main.ts";
import { Net } from "./client-connection.ts";
import type { SelectType } from "./panel-teamdropdown.tsx";
import type { Dex } from "./battle-dex.ts";
import { BattleLog } from "./battle-log.ts";

const SS_STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
const SS_STAT_NAMES: Record<string, string> = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const SS_MAX_STAT_POINTS = 32;
const SS_EV_LIMIT = 510;

declare global {
	interface Window {
		/** Set up by the server repo's brand/theme.js; missing on builds without it */
		LeagueTheme?: {
			id: string,
			name: string,
			themes: Record<string, { name: string }>,
			set(id: string): void,
		};
	}
}

interface NewsPost {
	id: number | string;
	title: string;
	html: string;
	author: string;
	date: number;
}

export const SoupStore = {
	/** The site's name in the player's league theme */
	siteName() {
		return window.LeagueTheme?.name ?? 'B+ Battle Classic';
	},

	/** The format Champions teams are converted to */
	teamFormat: 'gen9soupstoreseason4',

	/** Season 4 and the B+ Battle Classic league formats */
	isSoupStoreFormat(formatid: string) {
		return !!formatid && (formatid.includes('soupstore') || formatid.includes('bbattleclassic'));
	},

	/**
	 * Whether a format list should hide this format, i.e. it isn't one of ours
	 * and the player hasn't turned on "Show all formats" in Options.
	 */
	isFormatHidden(formatid: string) {
		return !PS.prefs.allformats && !SoupStore.isSoupStoreFormat(formatid);
	},

	/**
	 * The format that new searches, challenges or teams start with, even when
	 * all formats are shown: our first one that fits. '' if none.
	 */
	defaultFormat(selectType: SelectType | undefined): string {
		if (!window.BattleFormats) return '';
		for (const id in BattleFormats) {
			const format = BattleFormats[id];
			if (!SoupStore.isSoupStoreFormat(id)) continue;
			if (selectType === 'teambuilder') {
				if (format.isTeambuilderFormat) return id;
			} else if (format.effectType === 'Format' && !format.battleFormat) {
				if (selectType === 'search' && format.searchShow === false) continue;
				if (selectType === 'challenge' && format.challengeShow === false) continue;
				return id;
			}
		}
		return '';
	},

	/**
	 * Champions stats use the mainline formula, with the first Stat Point in a
	 * stat worth 4 EVs and each one after it worth 8 (see the server's
	 * data/mods/champions/scripts.ts).
	 */
	statPointsToEVs(statPoints: number) {
		return statPoints > 0 ? statPoints * 8 - 4 : 0;
	},

	/**
	 * Converts sets imported from a Champions team in place. A few legal Stat
	 * Point spreads come to more than 510 EVs; those lose the extra EVs from
	 * their smallest invested stat, with a warning.
	 */
	convertChampionsSets(sets: Dex.PokemonSet[] | null): { sets?: Dex.PokemonSet[], warnings?: string[], error?: string } {
		if (!sets?.length) {
			return { error: "Paste a team exported from a Champions format, then press this button again." };
		}
		const warnings: string[] = [];
		for (let i = 0; i < sets.length; i++) {
			const set = sets[i];
			const label = set.name || set.species || `Pokémon ${i + 1}`;
			const evs: Record<string, number> = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
			let total = 0;
			for (const stat of SS_STATS) {
				const statPoints = set.evs?.[stat] || 0;
				if (statPoints > SS_MAX_STAT_POINTS) {
					return {
						error: `${label} has ${statPoints} in ${SS_STAT_NAMES[stat]}, but Champions Stat Points only go up to ` +
							`${SS_MAX_STAT_POINTS}. This team seems to use EVs already, so import it normally instead.`,
					};
				}
				evs[stat] = SoupStore.statPointsToEVs(statPoints);
				total += evs[stat];
			}
			const originalTotal = total;
			while (total > SS_EV_LIMIT) {
				let smallest: string | null = null;
				for (const stat of SS_STATS) {
					if (evs[stat] && (!smallest || evs[stat] < evs[smallest])) smallest = stat;
				}
				if (!smallest) break;
				const before = evs[smallest];
				// EVs only count in multiples of 4, so round down to one
				evs[smallest] = Math.max(0, Math.floor((before - (total - SS_EV_LIMIT)) / 4) * 4);
				total -= before - evs[smallest];
				warnings.push(
					`${label}'s Stat Points convert to ${originalTotal} EVs, over the limit of ${SS_EV_LIMIT}, ` +
					`so its ${SS_STAT_NAMES[smallest]} EVs were lowered from ${before} to ${evs[smallest]}.`
				);
			}
			set.evs = evs as Dex.StatsTable;
			// Level 100, all IVs 31 (Champions has no IVs), and no Tera (Terastal Clause)
			delete (set as Partial<Dex.PokemonSet>).level;
			delete (set as Partial<Dex.PokemonSet>).ivs;
			delete (set as Partial<Dex.PokemonSet>).teraType;
		}
		return { sets, warnings };
	},

	/**
	 * Fills the News panel from Config.newsURL (our replay site's /api/news),
	 * so posts made with the /news chat command show up without a client
	 * rebuild. Unread tracking works like the built-in news.
	 */
	loadLiveNews(): Promise<void> {
		if (!Config.newsURL) return Promise.resolve();
		return Net(Config.newsURL).get().then((res: string) => {
			const posts = JSON.parse(res) as NewsPost[];
			let html = '';
			let newestId: number | null = null;
			if (!posts?.length) {
				html = '<p><em>No news yet.</em></p>';
			} else {
				for (const post of posts.slice(0, 5)) {
					html += `<div class="newsentry" data-newsid="${Number(post.id)}">`;
					html += `<h4>${BattleLog.escapeHTML(post.title)}</h4>`;
					html += BattleLog.sanitizeHTML(post.html);
					html += `<p>&mdash;<strong>${BattleLog.escapeHTML(post.author)}</strong> `;
					html += `<small class="date">on ${new Date(post.date * 1000).toDateString()}</small></p>`;
					html += `</div>`;
				}
				newestId = Number(posts[0].id);
			}
			return { html, newestId };
		}).catch(() => ({
			html: '<p><em>News is unavailable right now.</em></p>',
			newestId: null as number | null,
		})).then(({ html, newestId }) => {
			PS.newsHTML = html;
			PS.newsId = newestId ? `${newestId}` : null;
			PS.rooms['news']?.update(null);
		});
	},
};
