/**
 * Soup Store: "Log in with Pokémon Showdown" for the new client (see soupstore/README.md).
 * The old client has its own copy in oldclient/soupstore-login.js; keep them in sync.
 *
 * PS's own client stays logged in through a `sid` cookie from play.pokemonshowdown.com,
 * which is a third-party cookie on our domain. Instead we use PS's OAuth-like flow
 * (https://github.com/smogon/pokemon-showdown-loginserver/blob/master/OAUTH.md):
 *
 *   - The player authorizes us once, in a popup on PS's own site, which sends a token back
 *     to soupstore/oauth-callback.html.
 *   - On every later connection we trade that token and the server's challstr for a fresh
 *     assertion (/api/oauth/api/getassertion) and log in with it.
 *   - The token is rotated weekly (/api/oauth/api/refreshtoken).
 *
 * All of this is off unless `Config.oauth.clientId` is set (soupstore/config/config.js).
 * While it's unset nothing here renders, listens or makes a request.
 *
 * Dependencies: client-main, client-connection
 */

import { PS, Config } from "./client-main.ts";
import { Net } from "./client-connection.ts";
import { toID } from "./battle-dex.ts";

const STORAGE_KEY = 'soupstore_login'; // { token, user, name, issuedAt }
const PENDING_KEY = 'soupstore_login_pending'; // { n, t, mode }: a login we started
const RESULT_KEY = 'soupstore_login_result'; // { user, assertion }: handed back by the popup
const ROTATE_AFTER = 7 * 24 * 60 * 60 * 1000;
const CALLBACK_PATH = '/soupstore/oauth-callback.html';

interface StoredLogin {
	token: string;
	user: string;
	name?: string;
	issuedAt?: number;
}
type OAuthResponse = { data?: string, success?: boolean | string, actionerror?: string, [k: string]: any };
type RefreshState = 'ok' | 'rejected' | 'error';

function storage(): Storage | null {
	try {
		return window.localStorage || null;
	} catch {
		return null;
	}
}
function readJSON(key: string): any {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(key);
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}
function writeJSON(key: string, value: any) {
	const store = storage();
	if (!store) return false;
	try {
		store.setItem(key, JSON.stringify(value));
		return true;
	} catch {
		return false;
	}
}
function removeKey(key: string) {
	const store = storage();
	if (!store) return;
	try {
		store.removeItem(key);
	} catch {}
}
function randomNonce() {
	try {
		const bytes = new Uint8Array(16);
		window.crypto.getRandomValues(bytes);
		let out = '';
		for (const byte of bytes) out += ('0' + byte.toString(16)).slice(-2);
		return out;
	} catch {
		return String(Math.random()).slice(2) + String(new Date().getTime());
	}
}
/**
 * The login server answers with a raw assertion on success and JSON (after a
 * leading `]`) for failures like { success: false } or { actionerror }.
 */
function parseResponse(text: string): OAuthResponse {
	text = text || '';
	if (text.startsWith(']')) text = text.substr(1);
	try {
		const parsed = JSON.parse(text);
		if (parsed && typeof parsed === 'object') return parsed;
	} catch {}
	return { data: text };
}
function request(action: string, query: Record<string, string>): Promise<OAuthResponse> {
	return Net(`${SoupStoreLogin.root()}/api/oauth/api/${action}`).get({ query }).then(parseResponse);
}

export const SoupStoreLogin = {
	/** Whether the feature is turned on; everything else checks this first */
	enabled(): boolean {
		const config = Config.oauth;
		return !!(config && typeof config.clientId === 'string' && config.clientId);
	},
	root(): string {
		return (Config.oauth?.root || 'https://play.pokemonshowdown.com').replace(/\/+$/, '');
	},
	usersRoot(): string {
		return (Config.oauth?.usersRoot || 'https://pokemonshowdown.com').replace(/\/+$/, '');
	},
	callbackURL(nonce: string): string {
		return `${window.location.protocol}//${window.location.host}${CALLBACK_PATH}?n=${encodeURIComponent(nonce)}`;
	},
	authorizeURL(challstr: string, nonce: string): string {
		return `${SoupStoreLogin.root()}/api/oauth/authorize?${Net.encodeQuery({
			client_id: Config.oauth!.clientId,
			redirect_uri: SoupStoreLogin.callbackURL(nonce),
			challenge: challstr,
		})}`;
	},

	// stored login

	load(): StoredLogin | null {
		const login = readJSON(STORAGE_KEY);
		return login && typeof login.token === 'string' && login.token && typeof login.user === 'string' && login.user ?
			login : null;
	},
	save(login: StoredLogin) {
		return writeJSON(STORAGE_KEY, login);
	},
	clear() {
		removeKey(STORAGE_KEY);
		removeKey(PENDING_KEY);
		removeKey(RESULT_KEY);
	},

	/** Shown after logging out; '' while the feature is off */
	logoutNote(): string {
		if (!SoupStoreLogin.enabled()) return '';
		return "\n\nThis browser has forgotten its Pokémon Showdown login. To also revoke this site's access, " +
			"use your authorized applications on Pokémon Showdown: https://play.pokemonshowdown.com/api/oauth/authorized";
	},

	// logging in

	/** Called on the "Log in with Pokémon Showdown" button */
	start() {
		if (!SoupStoreLogin.enabled()) return;
		const challstr = PS.user.challstr;
		if (!challstr) {
			PS.alert("Still connecting to the server. Try again in a moment.");
			return;
		}
		const nonce = randomNonce();
		const url = SoupStoreLogin.authorizeURL(challstr, nonce);
		const popup = window.open(url, 'soupstore-login', 'popup=1,width=520,height=680');
		// A blocked popup means leaving this page for PS instead; the callback then sends the
		// player back here and they're logged in from the saved token.
		writeJSON(PENDING_KEY, { n: nonce, t: new Date().getTime(), mode: popup ? 'popup' : 'redirect' });
		if (!popup) {
			window.location.href = url;
			return;
		}
		SoupStoreLogin.listen();
	},
	listening: false,
	listen() {
		if (SoupStoreLogin.listening) return;
		SoupStoreLogin.listening = true;
		window.addEventListener('storage', e => {
			if (e.key !== RESULT_KEY || !e.newValue) return;
			let result;
			try {
				result = JSON.parse(e.newValue);
			} catch {
				return;
			}
			removeKey(RESULT_KEY);
			if (result && typeof result.assertion === 'string') SoupStoreLogin.finishLogin(result.assertion);
		}, false);
	},
	/** The popup authorized us: the callback page has saved the token and passed on the assertion */
	finishLogin(assertion: string) {
		const login = SoupStoreLogin.load();
		if (!login) return;
		void SoupStoreLogin.withName(login).then(name => SoupStoreLogin.logIn(name, assertion));
	},
	logIn(name: string, assertion: string) {
		PS.user.registered = { name, userid: toID(name) };
		PS.user.handleAssertion(name, assertion);
	},
	/**
	 * The OAuth `user` is a lowercase userid. Get the properly capitalized name from PS's
	 * public user API once and remember it; if that fails, the userid still works.
	 */
	withName(login: StoredLogin): Promise<string> {
		if (login.name) return Promise.resolve(login.name);
		return Net(`${SoupStoreLogin.usersRoot()}/users/${encodeURIComponent(login.user)}.json`).get().then(text => {
			const data = JSON.parse(text);
			const name = data && typeof data.username === 'string' ? data.username : '';
			if (name && toID(name) === toID(login.user)) {
				login.name = name;
				// only if it's still this login (it may have changed in another tab meanwhile)
				const current = SoupStoreLogin.load();
				if (current?.token === login.token) SoupStoreLogin.save(login);
				return name;
			}
			return login.user;
		}).catch(() => login.user);
	},

	// returning players

	/**
	 * On a new connection (challstr received), log in from the saved token if there is one.
	 * Returns whether it took over; if so it calls `fallback` (the usual cookie-session
	 * check) itself when it can't log in.
	 */
	tryRestore(fallback: () => void): boolean {
		if (!SoupStoreLogin.enabled()) return false;
		const login = SoupStoreLogin.load();
		if (!login) return false;
		SoupStoreLogin.restore(login, false, fallback);
		return true;
	},
	restore(login: StoredLogin, retried: boolean, fallback: () => void) {
		request('getassertion', {
			client_id: Config.oauth!.clientId!,
			token: login.token,
			challenge: PS.user.challstr,
		}).then(result => {
			if (result.actionerror) {
				// Can't ask right now (a setup problem): keep the login for next time
				if (window.console) window.console.warn(`Pokemon Showdown login: ${result.actionerror}`);
				return fallback();
			}
			if (result.success === false) {
				if (retried) return SoupStoreLogin.expire(fallback);
				// Expired, revoked or replaced by another browser's refresh. A refresh can still rescue a just-expired token.
				return SoupStoreLogin.refresh(login, (state, newLogin) => {
					if (state === 'ok') return SoupStoreLogin.restore(newLogin!, true, fallback);
					if (state === 'error') return fallback();
					SoupStoreLogin.expire(fallback);
				});
			}
			const assertion = result.data;
			if (typeof assertion !== 'string' || !assertion) return fallback();
			if (assertion.startsWith(';')) {
				// e.g. the name is no longer available: let the usual popups explain
				SoupStoreLogin.clear();
				return PS.user.handleAssertion(login.name || login.user, assertion);
			}
			void SoupStoreLogin.withName(login).then(name => {
				SoupStoreLogin.logIn(name, assertion);
				if (new Date().getTime() - (login.issuedAt || 0) > ROTATE_AFTER) {
					SoupStoreLogin.refresh(login, () => {});
				}
			});
		}, () => {
			// Offline: keep the login for next time
			fallback();
		});
	},
	/**
	 * Swap the token for a new one that lasts another 14 days, and keep it only if PS
	 * says it worked. callback(state, login): 'ok', 'rejected' (PS refused) or 'error'.
	 */
	refresh(login: StoredLogin, callback: (state: RefreshState, login: StoredLogin | null) => void) {
		request('refreshtoken', { client_id: Config.oauth!.clientId!, token: login.token }).then(result => {
			const latest = SoupStoreLogin.load();
			if (!result || typeof result.success !== 'string' || !result.success) {
				// Another tab may have rotated it first; that tab's token is the good one
				if (latest && latest.token !== login.token) return callback('ok', latest);
				return callback('rejected', null);
			}
			const newLogin: StoredLogin = {
				token: result.success, user: login.user, name: login.name, issuedAt: new Date().getTime(),
			};
			SoupStoreLogin.save(newLogin);
			callback('ok', newLogin);
		}, () => callback('error', null));
	},
	/** The saved token no longer works: forget it and carry on as a guest */
	expire(fallback: () => void) {
		SoupStoreLogin.clear();
		PS.alert(
			"Your Pokémon Showdown login has expired, so you're not logged in. " +
			"Choose \"Log in with Pokémon Showdown\" to log in again."
		);
		fallback();
	},
};
