import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateTerrainDefinition } from '../../src/engine/terrainLoader';

const dir = join(process.cwd(), 'src/content/terrains');
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
let failures = 0;

files.forEach((name) => {
  const raw = readFileSync(join(dir, name), 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.log(`  ✗ ${name} — JSON פגום: ${(error as Error).message}`);
    failures += 1;
    return;
  }
  const problems = validateTerrainDefinition(parsed);
  if (problems.length) {
    failures += 1;
    console.log(`  ✗ ${name} — ${problems.length} ממצאים:`);
    problems.forEach((problem) => console.log(`      ${problem.field}: ${problem.message}`));
    return;
  }
  console.log(`  ✓ ${name}`);
});

// ה־fixture הפגום **חייב** להיפסל, אחרת הוולידציה עצמה שבורה ואיש לא ידע.
const fixture = JSON.parse(readFileSync(join(dir, '__fixtures__/broken.json'), 'utf8'));
const fixtureProblems = validateTerrainDefinition(fixture);
const expected = ['spawn.x', 'goal.successRadiusMeters', 'north.magneticDeclinationDegrees', 'impassableZones[0].polygon'];
const missing = expected.filter((field) => !fixtureProblems.some((problem) => problem.field === field));
if (missing.length) {
  console.log(`  ✗ ה־fixture הפגום לא נפסל על ${missing.join(', ')}`);
  failures += 1;
} else {
  console.log(`  ✓ __fixtures__/broken.json נפסל כצפוי — ${fixtureProblems.map((problem) => problem.field).join(', ')}`);
}

console.log(failures ? `\n✗ ${failures} קבצים נכשלו` : `\n✓ ${files.length} קובצי שטח תקינים`);
process.exit(failures ? 1 : 0);
