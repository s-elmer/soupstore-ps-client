// Soup Store: B+ Battle Classic team roles (see soupstore/README.md).
// Needs a full build against our server repo (soupstore/build.sh).
const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const {describe, it} = require('node:test');
const vm = require('vm');

const data = '../../play.pokemonshowdown.com/data/';
const js = '../../play.pokemonshowdown.com/js/';
global.window = global;
global.Config = {routes: {}};
for (const [name, file] of [
	['BattlePokedex', 'pokedex'], ['BattleMovedex', 'moves'], ['BattleItems', 'items'], ['BattleAbilities', 'abilities'],
	['BattleTypeChart', 'typechart'], ['BattleLearnsets', 'learnsets'], ['BattleTeambuilderTable', 'teambuilder-tables'],
	['BattleText', 'text/en'], ['BattleAliases', 'aliases'], ['BattleSearchIndex', 'search-index'],
	['BattleSearchIndexOffset', 'search-index'],
]) {
	global[name] = require(`${data}${file}.js`)[name];
}
require(js + 'battle-dex-data.js');
require(js + 'battle-dex.js');
// These files' classes are script globals, not exports
function load(file, name) {
	const filePath = path.resolve(__dirname, js, file);
	return vm.runInThisContext(`${fs.readFileSync(filePath, 'utf8')}\n${name};`, {filename: filePath});
}
load('battle-log.js', 'BattleLog');
const Roles = load('soupstore-roles.js', 'SoupStoreRoles');
const DexSearch = load('battle-dex-search.js', 'DexSearch');

const FORMAT = 'gen9championsbbattleclassicseason2';
const dex = Dex.mod('championsbattleclassic');

function pokemonSearch(roles = [], format = FORMAT) {
	const search = new DexSearch('pokemon', format);
	search.find('');
	for (const role of roles) search.toggleRole(role);
	search.find('');
	return search;
}
function listed(search) {
	return search.results.filter(([type]) => type === 'pokemon').map(([, id]) => id);
}

describe('B+ Battle Classic roles', () => {
	it("reads a set's roles from its chosen ability and moves", () => {
		const filled = Roles.forSet({
			species: 'Incineroar', ability: 'Intimidate', moves: ['Fake Out', 'Flare Blitz'],
		}, dex);
		assert.deepEqual(Object.keys(filled), ['intimidate', 'fakeout']);
		// Incineroar can learn Heat Wave, but this set doesn't run it
		assert.ok(!filled.spread);
		assert.deepEqual(Roles.forSet({species: 'Incineroar', ability: 'Blaze', moves: []}, dex), {});
	});

	it('counts same-type spread moves, noting the ones that hit your partner', () => {
		const filled = Roles.forSet({species: 'Garchomp', ability: 'Rough Skin', moves: ['Earthquake', 'Rock Slide']}, dex);
		assert.deepEqual(filled.spread, ['Earthquake (also hits your partner)']);
		assert.ok(!Roles.forSet({species: 'Snorlax', moves: ['Self-Destruct']}, dex).spread);
	});

	it("counts a Mega's ability and the one from before Mega Evolving", () => {
		const mega = {species: 'Gyarados', item: 'Gyaradosite', ability: 'Intimidate', moves: []};
		assert.ok(Roles.forSet(mega, dex).intimidate);
		const search = pokemonSearch(['intimidate']);
		assert.ok(listed(search).includes('gyaradosmega'));
		assert.ok(listed(search).includes('mawilemega'));
	});

	it('filters the Pokemon search, requiring every chosen role', () => {
		const intimidate = listed(pokemonSearch(['intimidate']));
		assert.ok(intimidate.includes('incineroar'));
		assert.ok(!intimidate.includes('garchomp'));
		const both = listed(pokemonSearch(['intimidate', 'fakeout']));
		assert.ok(both.includes('incineroar'));
		assert.ok(!both.includes('gyarados'));
		assert.ok(listed(pokemonSearch(['redirect'])).includes('amoonguss'));
		assert.ok(listed(pokemonSearch(['weather'])).includes('pelipper'));
		assert.ok(!listed(pokemonSearch(['weather'])).includes('garchomp'));
	});

	it('toggles a role off again', () => {
		const search = pokemonSearch(['intimidate']);
		search.toggleRole('intimidate');
		search.find('');
		assert.ok(listed(search).includes('garchomp'));
		assert.equal(search.filters, null);
	});

	it('ranks role compression by number of roles', () => {
		const search = pokemonSearch(['multi']);
		const ids = listed(search);
		const counts = ids.map(id => Object.keys(search.rolesFor(id)).length);
		assert.ok(counts.length > 10);
		assert.ok(counts.every(count => count >= 2));
		assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
	});

	it('shows the role buttons and icons only where they apply', () => {
		assert.equal(pokemonSearch().results[0][0], 'rolebar');
		assert.equal(pokemonSearch().roleIcons('incineroar'), '');
		assert.match(pokemonSearch(['intimidate']).roleIcons('incineroar'), /ss-roleicons/);
		for (const format of ['gen9soupstoreseason4', 'gen9ou']) {
			assert.ok(!pokemonSearch([], format).results.some(([type]) => type === 'rolebar'), format);
		}
	});

	it('renders the filled and missing team roles, escaping names', () => {
		const html = Roles.renderTeam([{name: '<b>', species: 'Incineroar', ability: 'Intimidate', moves: []}], dex);
		assert.match(html, /ss-teamrole" title="Intimidate: &lt;b&gt;/);
		assert.match(html, /ss-missing" title="Missing: Fake Out"/);
		assert.equal(Roles.renderTeam([], dex), '');
	});
});
