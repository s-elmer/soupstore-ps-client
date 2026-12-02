// Applies Soup Store branding to the built client (soupstore/build.sh runs this).
// Works on the build output instead of upstream files, so upstream merges stay clean.
//   node soupstore/brand.mjs <brand dir> <output dir>
import fs from 'node:fs';
import path from 'node:path';

const [brandDir, out] = process.argv.slice(2);
if (!brandDir || !out) throw new Error('usage: brand.mjs <brand dir> <output dir>');
const here = import.meta.dirname;
const copy = (from, to) => fs.copyFileSync(path.join(brandDir, from), path.join(out, to));

// Images: same file names and sizes the upstream HTML already references
copy('header-logo.png', 'pokemonshowdownbeta.png');
copy('header-logo@2x.png', 'pokemonshowdownbeta@2x.png');
copy('favicon.ico', 'favicon.ico');
copy('icon-16.png', 'favicon-16.png');
copy('icon-32.png', 'favicon-32.png');
copy('icon-192.png', 'favicon-256.png');
copy('apple-touch-icon.png', 'apple-touch-icon.png');
// The new client's header icon
copy('icon-192.png', 'iconbeta.png');

fs.mkdirSync(path.join(out, 'soupstore'), { recursive: true });
fs.copyFileSync(path.join(here, 'soupstore.css'), path.join(out, 'soupstore', 'soupstore.css'));
// The page Pokemon Showdown sends players back to after "Log in with Pokemon Showdown"
for (const file of ['oauth-callback.html', 'oauth-callback.js']) {
	fs.copyFileSync(path.join(here, file), path.join(out, 'soupstore', file));
}

// Web app manifest
const manifestPath = path.join(out, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
Object.assign(manifest, { short_name: 'Soup Store', name: 'Soup Store Showdown', theme_color: '#5c8477' });
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

// Page shells: the old client (the default) and the new client (opt-in)
const version = Date.now().toString(36);
const footer = `<div class="mainmenufooter">
		<div class="bgcredit"></div>
		<small>
			<a href="https://soupstore.dev" target="_blank">Soup Store</a> | <a href="https://replay.soupstore.dev" target="_blank">Replays</a> | <a href="//dex.pokemonshowdown.com/" target="_blank">Pok&eacute;dex</a> | <a href="https://github.com/s-elmer/soupstore-ps-client" target="_blank">Source</a> | Powered by <a href="https://pokemonshowdown.com" target="_blank">Pok&eacute;mon Showdown</a>
		</small>
	</div>`;
for (const shell of ['index-old.html', 'index-new.html']) {
	const isNew = shell === 'index-new.html';
	const indexPath = path.join(out, 'caches', shell);
	let html = fs.readFileSync(indexPath, 'utf8');
	const replace = (pattern, value, label) => {
		if (!pattern.test(html)) throw new Error(`brand.mjs: couldn't find ${label} in ${shell} (did upstream change it?)`);
		html = html.replace(pattern, value);
	};
	replace(/<title>[^<]*<\/title>/, '<title>Soup Store Showdown</title>', 'the <title>');
	replace(/alt="Pok&eacute;mon Showdown! \(beta\)"|alt="Pokémon Showdown! \(beta\)"/, 'alt="Soup Store"', 'the logo alt text');
	if (isNew) {
		// The new client loads its stylesheets from a script; add ours after font-awesome
		replace(/(linkStyle\("\/style\/font-awesome\.css[^"]*"\);)/, `$1\n\t\tlinkStyle("/soupstore/soupstore.css?v=${version}");`, 'the font-awesome linkStyle call');
		// The header icon is drawn by the client and points at Config.routes.client; we serve our own iconbeta.png
		html = html.replace(/https:\/\/play\.pokemonshowdown\.com\/iconbeta\.png/, '/iconbeta.png');
	} else {
		// Upstream's build moves the logo's src to our host but not its high-DPI srcset,
		// which would show PS's logo on Retina screens. Load our @2x from the same host.
		replace(/srcset="[^"]*\/pokemonshowdownbeta@2x\.png 2x"/,
			`srcset="${/src="([^"]*)\/pokemonshowdownbeta\.png"/.exec(html)?.[1] ?? ''}/pokemonshowdownbeta@2x.png 2x"`,
			'the logo srcset');
		replace(/(<link rel="stylesheet" href="[^"]*font-awesome\.css[^"]*"[^>]*>)/, `$1\n<link rel="stylesheet" href="/soupstore/soupstore.css?v=${version}" />`, 'the font-awesome stylesheet link');
	}
	// When the build couldn't fetch news, upstream leaves a placeholder; our live news replaces it either way
	html = html.replace(/\[failed to retrieve news\]/, '<p><em>Loading news&hellip;</em></p>');
	replace(/<div class="mainmenufooter">[\s\S]*?<\/small>\s*<\/div>/, footer, 'the main menu footer');
	fs.writeFileSync(indexPath, html);
}
console.log('Applied Soup Store branding');
