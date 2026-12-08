import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import process from 'node:process';

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const token = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const str = (v) => typeof v === 'string' && token.test(v);
const arrayOfNames = (v) => Array.isArray(v) && v.every(str) && new Set(v).size === v.length;
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bits = (v) => {
  let n = 0;
  while (v) { n++; v &= v - 1; }
  return n;
};

function validate(input) {
  requireThat(obj(input), 'expected a JSON object');
  const {dimensions, key, fixtures} = input;
  requireThat(arrayOfNames(dimensions) && dimensions.length >= 1 && dimensions.length <= 12,
    'dimensions must contain 1–12 unique identifiers');
  requireThat(arrayOfNames(key) && key.every(d => dimensions.includes(d)),
    'key must be an array of distinct declared dimensions');
  requireThat(Array.isArray(fixtures) && fixtures.length >= 1 && fixtures.length <= 300,
    'fixtures must contain 1–300 rows');
  const seen = new Set();
  for (const row of fixtures) {
    requireThat(obj(row) && str(row.id) && str(row.shape) && obj(row.values), 'invalid fixture row');
    requireThat(!seen.has(row.id), 'duplicate fixture id');
    seen.add(row.id);
    requireThat(Object.keys(row.values).length === dimensions.length &&
      dimensions.every(d => Object.hasOwn(row.values, d) && str(row.values[d])),
    'every fixture must give one identifier for each declared dimension');
  }
}

export function audit(input) {
  validate(input);
  const {dimensions, key, fixtures} = input;
  const extra = dimensions.filter(d => !key.includes(d)).sort(cmp);
  const buckets = new Map();
  for (const row of [...fixtures].sort((a,b) => cmp(a.id,b.id))) {
    const tuple = JSON.stringify(key.map(d => row.values[d]));
    if (!buckets.has(tuple)) buckets.set(tuple, []);
    buckets.get(tuple).push(row);
  }
  const masks = new Set();
  const conflicts = [];
  let impossiblePairs = 0;
  let collisionPairs = 0;
  for (const rows of buckets.values()) {
    let pairs = 0;
    let indistinguishable = 0;
    let witness;
    const implicated = new Set();
    for (let a = 0; a < rows.length; ++a) {
      for (let b = a + 1; b < rows.length; ++b) {
        if (rows[a].shape === rows[b].shape) continue;
        let mask = 0;
        extra.forEach((d, i) => {
          if (rows[a].values[d] !== rows[b].values[d]) {
            mask |= 1 << i;
            implicated.add(d);
          }
        });
        if (!mask) indistinguishable++;
        else masks.add(mask);
        pairs++;
        witness ??= [rows[a].id, rows[b].id];
      }
    }
    if (pairs) conflicts.push({ crossShapePairs:pairs, indistinguishablePairs:indistinguishable,
      witness, varyingOmittedDimensions:[...implicated].sort(cmp) });
    impossiblePairs += indistinguishable;
    collisionPairs += pairs;
  }
  const additions = [];
  if (impossiblePairs === 0) {
    // A smaller mask implies every superset; prune redundant conditions.
    const conditions = [];
    for (const mask of [...masks].sort((a,b) => bits(a) - bits(b) || a - b)) {
      if (!conditions.some(previous => (previous & mask) === previous)) conditions.push(mask);
    }
    let best = extra.length + 1;
    for (let candidate = 0; candidate < (1 << extra.length); candidate++) {
      const count = bits(candidate);
      if (count > best || !conditions.every(m => m & candidate)) continue;
      if (count < best) additions.length = 0;
      best = count;
      additions.push(extra.filter((_, i) => candidate & (1 << i)));
    }
    additions.sort((a,b) => cmp(a.join(','), b.join(',')));
  }
  return { status: impossiblePairs ? 'needs_fixture_review' : collisionPairs ? 'needs_key_change' : 'no_observed_collision',
    fixtures: fixtures.length, key:[...key], buckets:buckets.size, collisionPairs, impossiblePairs,
    minimalAdditionalKeys:additions, conflicts };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: node audit.mjs <synthetic-fixtures.json>\nExit 0: no observed collision; 1: conflicts; 2: invalid input.');
    return;
  }
  try {
    requireThat(args.length === 1, 'provide exactly one JSON fixture path');
    const raw = readFileSync(args[0], 'utf8');
    const report = audit(JSON.parse(raw));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.collisionPairs ? 1 : 0;
  } catch (error) {
    // Avoid echoing malformed JSON or user-supplied strings to logs.
    const detail = error instanceof SyntaxError ? 'invalid JSON' :
      error.code ? 'could not read fixture file' : error.message;
    console.error('Audit failed: ' + detail);
    process.exitCode = 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
