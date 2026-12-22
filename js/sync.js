// Keeps this device's recipes and the GitHub repository in step.
// Each recipe is one file, recipes/<id>.json, so two devices rarely touch the same thing.
const API = 'https://api.github.com';
// GitHub can briefly list old contents after a write. A version we already replaced (`past`) is
// always ignored; a recipe missing from the list right after we wrote it is given time to appear.
const SETTLE_MS = 120000;

export class SyncError extends Error {}
const toB64 = (s) => { let o = ''; for (const c of new TextEncoder().encode(s)) o += String.fromCharCode(c); return btoa(o); };
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
const same = (a, b) => { const k = ({ updatedAt, ...r }) => JSON.stringify(r, Object.keys(r).sort()); return k(a) === k(b); };

export class GitHub {
  constructor({ owner, repo, token }, fetcher = (...a) => fetch(...a)) {
    Object.assign(this, { base: `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, token, fetcher });
  }
  async call(method, path, body, okay = []) {
    let res;
    try {
      res = await this.fetcher(this.base + path, { method, cache: 'no-store', body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch { throw new SyncError('No internet connection. Your changes are safe here and will sync later.'); }
    if (res.ok || okay.includes(res.status)) return { status: res.status, data: res.status === 204 ? null : await res.json().catch(() => null) };
    if (res.status === 401) throw new SyncError('GitHub did not accept the token. It may have expired: make a new one and enter it in Settings.');
    if (res.status === 403 || res.status === 429) {
      throw new SyncError(res.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub asked us to slow down. It will retry later.'
        : 'The token is not allowed to save. It needs "Contents: Read and write" on your recipe repository.');
    }
    if (res.status === 404) throw new SyncError('Cannot find that repository. Check the names, and that the token includes that repository.');
    throw new SyncError(`GitHub had a problem (${res.status}). It will retry later.`);
  }
  async list() {
    if (!this.branch) this.branch = (await this.call('GET', '')).data.default_branch;
    const { status, data } = await this.call('GET', `/git/trees/${encodeURIComponent(this.branch)}?recursive=1`, null, [404, 409]);
    if (status !== 200) return new Map(); // brand-new, empty repository
    if (data.truncated) throw new SyncError('There are too many files in the repository to list safely.');
    return new Map(data.tree.flatMap((f) => { const m = /^recipes\/([\w-]+)\.json$/.exec(f.path); return m ? [[m[1], f.sha]] : []; }));
  }
  async read(sha) { return JSON.parse(fromB64((await this.call('GET', `/git/blobs/${sha}`)).data.content)); }
  async write(recipe, sha) {
    const { status, data } = await this.call('PUT', `/contents/recipes/${recipe.id}.json`, { message: `Save ${recipe.title}`,
      content: toB64(JSON.stringify(recipe, null, 2) + '\n'), ...(sha && { sha }) }, [409, 422]);
    return status < 300 ? data.content.sha : null;
  }
  async remove(id, sha, title = '') { return (await this.call('DELETE', `/contents/recipes/${id}.json`, { message: `Delete ${title} [${id}]`, sha }, [404, 409, 422])).status; }
  /** Saved versions of one recipe, newest first. */
  async versions(id) {
    const { data } = await this.call('GET', `/commits?path=recipes/${id}.json&per_page=30`);
    return data.filter((c) => !c.commit.message.startsWith('Delete ')).map((c) => ({ ref: c.sha, when: c.commit.committer.date, title: c.commit.message.split('\n')[0].replace(/^Save /, '') }));
  }
  async readAt(id, ref) { return { ...JSON.parse(fromB64((await this.call('GET', `/contents/recipes/${id}.json?ref=${ref}`)).data.content)), id }; }
  /** Recipes deleted lately. `ref` is the moment just before, when the file still existed. */
  async deleted() {
    const { data } = await this.call('GET', '/commits?path=recipes&per_page=100');
    return data.flatMap((c) => { const m = /^Delete (?:(.*) \[)?([\w-]+)\]?$/.exec(c.commit.message.split('\n')[0]); return m && c.parents[0] ? [{ id: m[2], title: m[1], ref: c.parents[0].sha, when: c.commit.committer.date }] : []; });
  }
  /** Proves the token can write, by leaving a small note the first time. */
  async check() {
    await this.list();
    const path = '/contents/about-recipe-box.md';
    if ((await this.call('GET', path, null, [404])).status === 404) {
      await this.call('PUT', path, { message: 'Set up Recipe Box',
        content: toB64('Your recipes live in the `recipes` folder, one file each. The Recipe Box app manages them.\n') });
    }
  }
}

const outdated = (it) => [...(it?.past || []), it?.sha].filter(Boolean).slice(-10);

/**
 * items: { id: { recipe, sha, past, dirty, deleted, wroteAt } }. Changed in place; `save` persists after every change.
 * Rules: newest edit wins, the losing version is kept as a copy, and an edit always beats a delete.
 */
export async function sync(gh, items, save, now = Date.now, newId = () => crypto.randomUUID()) {
  const remote = await gh.list();
  const settling = (it) => it?.wroteAt && now() - it.wroteAt < SETTLE_MS;
  let changed = 0;

  const pull = async (id, sha) => {
    const before = items[id], stamp = before?.recipe?.updatedAt;
    let recipe;
    try { recipe = { ...await gh.read(sha), id }; } catch (e) { if (e instanceof SyncError) throw e; return; } // skip a damaged file
    const cur = items[id];
    if (cur !== before || cur?.recipe?.updatedAt !== stamp) return; // edited while we were downloading
    items[id] = { recipe, sha, past: outdated(before) }; changed++; save();
  };

  const pulls = [];
  for (const [id, sha] of remote) {
    const it = items[id];
    if (!it) pulls.push([id, sha]);
    else if (it.sha === sha || it.past?.includes(sha)) continue;
    else if (it.deleted || !it.dirty) pulls.push([id, sha]);
    else {
      const theirs = { ...await gh.read(sha), id }, mine = it.recipe;
      if (items[id] !== it) continue;
      if (same(theirs, mine)) items[id] = { recipe: theirs, sha, past: outdated(it) };
      else {
        const [win, lose] = (mine.updatedAt || 0) >= (theirs.updatedAt || 0) ? [mine, theirs] : [theirs, mine];
        const copy = newId();
        items[copy] = { recipe: { ...lose, id: copy, title: `${lose.title} (other version)` }, sha: null, dirty: true };
        items[id] = { recipe: win, sha, past: outdated(it), dirty: win === mine };
      }
      changed++; save();
    }
  }
  while (pulls.length) await Promise.all(pulls.splice(0, 6).map((p) => pull(...p)));

  for (const [id, it] of Object.entries(items)) {
    if (!remote.has(id) && !it.dirty && !settling(it)) { delete items[id]; changed++; save(); continue; }
    if (!it.dirty) continue;
    if (it.deleted) {
      if (!it.sha || (!remote.has(id) && !settling(it))) { delete items[id]; save(); continue; }
      const status = await gh.remove(id, it.sha, it.recipe?.title);
      if (status < 300 || status === 404) { it.dirty = false; it.wroteAt = now(); save(); }
    } else {
      const sent = it.recipe;
      const sha = await gh.write(sent, remote.has(id) || settling(it) ? it.sha : null);
      if (!sha) continue; // changed elsewhere a moment ago; the next sync sorts it out
      const cur = items[id];
      cur.past = outdated(cur); cur.sha = sha; cur.wroteAt = now();
      if (cur.recipe === sent) cur.dirty = false;
      save();
    }
  }
  return changed;
}
