/** Soup Store client config. Copied to config/config.js by soupstore/build.sh. */
/** @type {import('../play.pokemonshowdown.com/src/client-main').PSConfig} */
var Config = Config || {};

/* version */ Config.version = "0";

Config.bannedHosts = [];

// Shown in browser tabs, e.g. "Lobby - Soup Store Showdown"
Config.title = 'Soup Store Showdown';
// The new client's header shows this wide logo where upstream has a square icon
Config.headerLogo = {
	src: '/pokemonshowdownbeta.png', srcSet: '/pokemonshowdownbeta@2x.png 2x', width: 146, height: 44,
};

// Links to these domains open without a "this link leads outside" warning in chat.
Config.whitelist = [
	'soupstore.dev',
	'pokemonshowdown.com',
	'smogon.com',
	'wikipedia.org',
];

// The Soup Store game server.
Config.defaultserver = {
	id: 'soupstore',
	host: 'showdown.soupstore.dev',
	port: 443,
	httpport: 80,
	altport: 80,
	registered: false,
};

// News box content: our replay site's API (Markdown posts + /news chat command posts).
Config.newsURL = 'https://replay.soupstore.dev/api/news';

// Logins go straight to PS's login server so everyone uses their existing PS
// account (see play.pokemonshowdown.com/src/oldclient/client.js).
Config.loginServerHost = 'play.pokemonshowdown.com';


// "Log in with Pokémon Showdown" (play.pokemonshowdown.com/src/oldclient/soupstore-login.js).
// The whole feature stays hidden until a client ID is set. Request one from PS (the steps
// are in soupstore/README.md), then uncomment this and put the ID in.
// Config.oauth = { clientId: '' };


Config.roomsFirstOpenScript = function () {
};

Config.customcolors = {};
