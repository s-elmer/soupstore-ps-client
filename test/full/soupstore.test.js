// Soup Store: teambuilder behavior for our formats (see soupstore/README.md).
// Needs a full build against our server repo (soupstore/build.sh).
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const {describe, it} = require('node:test');
const vm = require('vm');

const data = '../../play.pokemonshowdown.com/data/';
global.window = global;
global.BattlePokedex = require(data + 'pokedex.js').BattlePokedex;
global.BattleMovedex = require(data + 'moves.js').BattleMovedex;
global.BattleItems = require(data + 'items.js').BattleItems;
global.BattleAbilities = require(data + 'abilities.js').BattleAbilities;
global.BattleTypeChart = require(data + 'typechart.js').BattleTypeChart;
global.BattleLearnsets = require(data + 'learnsets.js').BattleLearnsets;
global.BattleTeambuilderTable = require(data + 'teambuilder-tables.js').BattleTeambuilderTable;
global.BattleText = require(data + 'text/en.js').BattleText;
Object.assign(global, require(data + 'search-index.js'));
global.BattleAliases = require(data + 'aliases.js').BattleAliases;
require('../../play.pokemonshowdown.com/js/battle-dex-data.js');
require('../../play.pokemonshowdown.com/js/battle-dex.js');
// Its classes are script globals, not exports
const searchPath = path.resolve(__dirname, '../../play.pokemonshowdown.com/js/battle-dex-search.js');
const DexSearch = vm.runInThisContext(`${fs.readFileSync(searchPath, 'utf8')}\nDexSearch;`, {filename: searchPath});

const FORMAT = 'gen9soupstoreseason4';

function learnableMoves(species, format = FORMAT) {
	const search = new DexSearch('', 'move', format);
	search.setType('move', format, {species, moves: []});
	return search.typedSearch.getResults().filter(([type]) => type === 'move').map(([, id]) => id);
}

describe('Soup Store teambuilder', () => {
	it('generates the format move bans from the server rules', () => {
		const bans = BattleTeambuilderTable.natdexchampions.metagameMoveBans.soupstoreseason4;
		for (const id of ['hiddenpower', 'hiddenpowerfire', 'shedtail', 'lastrespects', 'doubleteam', 'fissure']) {
			assert.ok(id in bans, id);
		}
		// Complex bans (e.g. Lopunnite + Swords Dance) don't ban the move itself
		assert.ok(!('swordsdance' in bans));
		assert.ok(!('batonpass' in bans));
	});

	it("doesn't list banned moves as learnable", () => {
		const moves = learnableMoves('Clefable');
		assert.ok(moves.includes('moonblast'));
		assert.ok(!moves.some(id => id.startsWith('hiddenpower')));
		assert.ok(!learnableMoves('Smeargle').includes('shedtail'));
	});

	it('generates item, ability and combination bans for the Soup Store Showdex extension', () => {
		const table = BattleTeambuilderTable.natdexchampions;
		assert.ok(table.metagameItemBans.soupstoreseason4.quickclaw);
		assert.ok(table.metagameItemBans.soupstoreseason4.kingsrock);
		assert.ok(!table.metagameItemBans.soupstoreseason4.leftovers);
		// Z-Crystals aren't in the item pool, and Mega Stones for banned Megas are banned with them
		assert.ok(table.metagameItemBans.soupstoreseason4.dragoniumz);
		assert.ok(table.metagameItemBans.soupstoreseason4.lucarionite);
		// Legal Mega Stones stay legal
		assert.ok(!table.metagameItemBans.soupstoreseason4.garchompite);
		assert.ok(!table.metagameItemBans.soupstoreseason4.starminite);
		assert.ok(table.metagameAbilityBans.soupstoreseason4.moody);
		assert.ok(!table.metagameAbilityBans.soupstoreseason4.levitate);
		const combos = table.metagameComplexBans.soupstoreseason4.map(c => c.join(','));
		assert.ok(combos.includes('item:alakazite,move:nastyplot'));
		assert.ok(combos.some(c => c.startsWith('species:zygarde10') && c.endsWith('ability:powerconstruct')));
	});

	it('shows Champions move text', () => {
		const dex = Dex.forFormat(FORMAT);
		assert.equal(dex.modid, 'championssoup');
		assert.match(dex.text.get(dex.moves.get('Moonblast')).shortDesc, /10% chance/);
		assert.match(dex.text.get(dex.moves.get('Rage Fist')).shortDesc, /Resets on switch-out/);
	});
});

describe('B+ Battle Classic teambuilder', () => {
	const key = 'championsbbattleclassicseason2';

	it('generates the format bans from the server rules', () => {
		const table = BattleTeambuilderTable.natdexchampions;
		for (const id of ['mewtwo', 'rayquaza', 'zeraoramega', 'darkraimega', 'zygarde']) {
			assert.ok(id in table.metagameBans[key], id);
		}
		for (const id of ['dragapult', 'garchomp', 'deoxysdefense', 'zygardecomplete']) {
			assert.ok(!(id in table.metagameBans[key]), id);
		}
		for (const id of ['hiddenpower', 'assist', 'revivalblessing', 'darkvoid']) {
			assert.ok(id in table.metagameMoveBans[key], id);
		}
		// Season 4's extra move bans aren't part of B+ Battle Classic
		assert.ok(!('shedtail' in table.metagameMoveBans[key]));
		assert.ok(!('lastrespects' in table.metagameMoveBans[key]));
		assert.ok(table.metagameItemBans[key].quickclaw);
		assert.ok(!table.metagameItemBans[key].leftovers);
	});

	it('uses Champions Stat Points and its own mod', () => {
		const format = new BattleFormat('gen9championsbbattleclassicseason2');
		assert.ok(format.isChampions);
		assert.equal(format.defaultLevel, 50);
		assert.equal(format.gen, 9);
		assert.equal(format.mod, 'championsbattleclassic');
		assert.equal(new BattleFormat('gen9championsvgc2026regmc').mod, 'champions');
		assert.equal(new BattleFormat('gen9soupstoreseason4').mod, 'championssoup');
	});

	it('uses the B+ Battle Classic mod data (Pokemon Champions December 2nd update)', () => {
		const dex = Dex.mod('championsbattleclassic');
		assert.equal(dex.moves.get('rockslide').accuracy, 95);
		assert.equal(dex.moves.get('screech').accuracy, 100);
		assert.equal(dex.species.get('heatranmega').abilities[0], 'Water Compaction');
		assert.equal(dex.species.get('tatsugiricurlymega').abilities[0], 'Special Order');
		const specialOrder = dex.abilities.get('specialorder');
		assert.ok(specialOrder.exists);
		assert.equal(dex.text.get(specialOrder).desc, "On switch-in, this Pokemon's Sp. Atk is raised by 1 stage.");
		assert.ok(dex.text.get(dex.moves.get('rockslide')).shortDesc.includes('20%'));
		assert.match(dex.text.get(dex.abilities.get('toxicboost')).shortDesc, /2×/);
		// Season 4 keeps the data from before the update
		const season4 = Dex.mod('championssoup');
		assert.equal(season4.moves.get('rockslide').accuracy, 90);
		assert.equal(season4.moves.get('screech').accuracy, 85);
		assert.equal(season4.moves.get('wish').pp, 5);
		assert.ok(season4.text.get(season4.moves.get('rockslide')).shortDesc.includes('30%'));
		assert.match(season4.text.get(season4.abilities.get('toxicboost')).shortDesc, /1\.5×/);
		assert.doesNotMatch(season4.text.get(season4.abilities.get('stalwart')).desc, /substitutes/);
		// and still gets the rest of the Champions text
		assert.match(season4.text.get(season4.moves.get('Moonblast')).shortDesc, /10% chance/);
	});

	it('lists the new moves for B+ Battle Classic only', () => {
		const battleClassic = 'gen9championsbbattleclassicseason2';
		// Moves that are new to these Pokemon (others in the update, like Regirock's Counter, were already in their
		// National Dex learnsets)
		for (const [species, move] of [
			['Emboar', 'slackoff'], ['Vaporeon', 'playrough'], ['Terrakion', 'headsmash'], ['Virizion', 'hornleech'],
			['Grafaiai', 'toxicspikes'], ['Regieleki', 'safeguard'], ['Regice', 'mirrorcoat'], ['Registeel', 'metalburst'],
			['Zangoose', 'fakeout'], ['Porygon-Z', 'selfdestruct'], ['Porygon-Z', 'voltswitch'],
		]) {
			assert.ok(learnableMoves(species, battleClassic).includes(move), `${species} ${move}`);
			assert.ok(!learnableMoves(species).includes(move), `${species} ${move} in Season 4`);
		}
	});

	it('treats Mega Heatran and Mega Tatsugiri as legal in B+ Battle Classic only', () => {
		const table = BattleTeambuilderTable.natdexchampionsbattleclassic;
		const season4 = BattleTeambuilderTable.natdexchampionssoup;
		for (const id of ['heatranmega', 'tatsugiricurlymega', 'tatsugiridroopymega', 'tatsugiristretchymega']) {
			assert.ok(table.tiers.includes(id), id);
			assert.ok(!(id in table.metagameBans.championsbbattleclassicseason2), id);
			assert.ok(id in season4.metagameBans.soupstoreseason4 || id === 'heatranmega', id);
		}
	});
});

describe('Mega abilities in the ability search', () => {
	const battleClassic = 'gen9championsbbattleclassicseason2';
	function abilityRows(species, format) {
		const search = new DexSearch('', 'ability', format);
		search.setType('ability', format, {species, moves: []});
		return search.typedSearch.getResults();
	}

	it('lists the Mega ability as a legal row for a Mega species', () => {
		const rows = abilityRows('Tatsugiri-Curly-Mega', battleClassic);
		assert.ok(rows.some(([type, id]) => type === 'ability' && id === 'specialorder'));
		const search = new DexSearch('', 'ability', battleClassic);
		search.setType('ability', battleClassic, {species: 'Tatsugiri-Curly-Mega', moves: []});
		search.typedSearch.getResults();
		assert.equal(search.illegalLabel('specialorder'), null);
	});

	it('makes mod-only abilities searchable', () => {
		const index = require(data + 'search-index.js').BattleSearchIndex;
		assert.ok(index.some(([id, type]) => id === 'specialorder' && type === 'ability'));
	});
});

describe('Draft league learnsets', () => {
	it("don't list older-gen-only moves as learnable", () => {
		for (const mod of ['champions', 'championssoup', 'championsbattleclassic']) {
			// Blissey only ever got Rock Climb in Gen 4
			assert.ok(!BattleTeambuilderTable[`natdex${mod}`].learnsets.blissey.rockclimb.includes('9'), mod);
		}
	});
});

describe('Unavailable entries in teambuilder search', () => {
	const battleClassic = 'gen9championsbbattleclassicseason2';
	/** Ids of `type` listed for `query` ('' is the default list) */
	function listed(type, query, format, species = '') {
		const search = new DexSearch(type, format);
		search.setType(type, format, species ? {species, moves: []} : '');
		search.find('');
		if (query) search.find(query);
		return search.results.filter(([rowType]) => rowType === type).map(([, id]) => id);
	}

	it("doesn't list Staff Bros or CAP abilities", () => {
		for (const format of [battleClassic, FORMAT, 'gen9ou']) {
			const surge = listed('ability', 'surge', format, 'Pincurchin');
			assert.ok(surge.includes('electricsurge'), format);
			assert.ok(!surge.includes('stormsurge'), format);
			assert.ok(!listed('ability', 'mountaineer', format, 'Pincurchin').includes('mountaineer'), format);
			// As a filter in the Pokemon search too
			assert.ok(!listed('ability', 'surge', format).includes('stormsurge'), format);
		}
		assert.ok(!('stormsurge' in BattleAbilities));
	});

	it('keeps real abilities the selected Pokemon cannot have', () => {
		assert.ok(listed('ability', 'levitate', battleClassic, 'Garchomp').includes('levitate'));
		assert.ok(listed('ability', 'specialorder', battleClassic, 'Tatsugiri-Curly-Mega').includes('specialorder'));
		assert.ok(!listed('ability', 'specialorder', 'gen9ou', 'Garchomp').includes('specialorder'));
	});

	it("doesn't list CAP, Z or Max entries", () => {
		assert.deepEqual(listed('move', 'paleowave', battleClassic, 'Garchomp'), []);
		assert.ok(!listed('move', 'max', 'gen9ou', 'Garchomp').includes('maxflare'));
		assert.ok(!listed('item', 'vilevial', 'gen9ou', 'Garchomp').includes('vilevial'));
		assert.ok(!listed('pokemon', 'syclant', 'gen9ou').includes('syclant'));
	});

	it('leaves CAP and Custom Game alone', () => {
		assert.ok(listed('pokemon', 'syclant', 'gen9cap').includes('syclant'));
		assert.ok(listed('move', 'paleowave', 'gen9customgame', 'Garchomp').includes('paleowave'));
	});

	it("doesn't list what our formats ban", () => {
		for (const format of [battleClassic, FORMAT]) {
			assert.ok(!listed('item', '', format).includes('brightpowder'), format);
			assert.ok(!listed('item', 'quickclaw', format, 'Garchomp').includes('quickclaw'), format);
			assert.ok(!listed('ability', '', format, 'Garchomp').includes('sandveil'), format);
			assert.ok(!listed('move', 'hiddenpower', format, 'Garchomp').includes('hiddenpower'), format);
			assert.ok(!listed('pokemon', 'mewtwo', format).includes('mewtwo'), format);
			assert.ok(listed('item', '', format).includes('leftovers'), format);
		}
		assert.ok(listed('item', '', 'gen9nationaldex').includes('brightpowder'));
	});
});
