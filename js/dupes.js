// Spots recipes that are already saved, or that appear twice in one upload.
const words = (s) => String(s).toLowerCase().replace(/[’‘']/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\u2044/g, '/').match(/[\p{L}]+|[\d./]+/gu) || [];
const nameKey = (t) => words(t).filter((w) => !/^(?:recipe|the|a|an)$/.test(w)).join(' ') || words(t).join(' ');
const bag = (list) => list.flatMap(words);
/** 0 = nothing in common, 1 = the same words. */
function alike(a, b) {
  if (!a.length || !b.length) return 0;
  const n = new Map(); a.forEach((w) => n.set(w, (n.get(w) || 0) + 1));
  let both = 0; b.forEach((w) => { if (n.get(w) > 0) { both++; n.set(w, n.get(w) - 1); } });
  return (2 * both) / (a.length + b.length);
}
const sketch = (r) => ({ r, name: nameKey(r.title), ing: bag(r.ingredients), steps: bag(r.steps) });
function compare(a, b) {
  const ing = alike(a.ing, b.ing), steps = alike(a.steps, b.steps), sameName = a.name === b.name;
  const body = a.ing.length && b.ing.length ? ing : steps, exact = ing === 1 && steps === 1;
  if (sameName && (body >= 0.8 || (!a.ing.length && !b.ing.length && !a.steps.length && !b.steps.length))) return exact ? 'same' : 'near';
  // Under another name it must match word for word: blueberry and raspberry muffins differ by one word.
  if (exact) return 'same';
  return sameName ? 'name' : null;
}
/**
 * Marks each new recipe: skip = { where, title, id, near } when it is a duplicate,
 * or clash = title when it only shares a name with a different recipe.
 */
export function markDuplicates(found, saved) {
  const known = saved.map((r) => ({ ...sketch(r), where: 'saved' }));
  return found.map((r) => {
    const s = sketch(r); let skip, clash;
    for (const k of known) {
      const c = compare(s, k);
      if (c === 'name') clash ||= k.r.title;
      else if (c && (!skip || (skip.near && c === 'same'))) skip = { where: k.where, title: k.r.title, id: k.r.id, near: c === 'near' };
    }
    if (skip) return { ...r, skip };
    known.push({ ...s, where: 'upload' });
    return clash ? { ...r, clash } : r;
  });
}
