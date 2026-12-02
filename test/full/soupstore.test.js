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
require('../../play.pokemonshowdown.com/js/battle-dex-data.js');
require('../../play.pokemonshowdown.com/js/battle-dex.js');
// Its classes are script globals, not exports
const searchPath = path.resolve(__dirname, '../../play.pokemonshowdown.com/js/battle-dex-search.js');
const DexSearch = vm.runInThisContext(`${fs.readFileSync(searchPath, 'utf8')}\nDexSearch;`, {filename: searchPath});

const FORMAT = 'gen9soupstoreseason4';

function learnableMoves(species) {
	const search = new DexSearch('', 'move', FORMAT);
	search.setType('move', FORMAT, {species, moves: []});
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
		assert.equal(dex.modid, 'champions');
		assert.match(dex.text.get(dex.moves.get('Moonblast')).shortDesc, /10% chance/);
		assert.match(dex.text.get(dex.moves.get('Rage Fist')).shortDesc, /Resets on switch-out/);
	});
});

describe('B+ Brigade teambuilder', () => {
	const key = 'bbrigadeseason2';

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
		// Season 4's extra move bans aren't part of B+ Brigade
		assert.ok(!('shedtail' in table.metagameMoveBans[key]));
		assert.ok(!('lastrespects' in table.metagameMoveBans[key]));
		assert.ok(table.metagameItemBans[key].quickclaw);
		assert.ok(!table.metagameItemBans[key].leftovers);
	});

	it('uses Champions Stat Points with editable IVs and Happiness', () => {
		const format = new BattleFormat('gen9bbrigadeseason2');
		assert.ok(format.isChampions);
		assert.ok(format.editableIVs);
		assert.equal(format.defaultLevel, 50);
		// B+ Brigade's id has no generation prefix
		assert.equal(format.gen, 9);
		assert.equal(format.mod, 'champions');
		assert.ok(!new BattleFormat('gen9soupstoreseason4').editableIVs);
		assert.ok(!new BattleFormat('gen9championsvgc2026regmc').editableIVs);
	});
});
