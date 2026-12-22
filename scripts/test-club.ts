// Séances du coach dans un sport du club : npx -y esbuild@0.25.0 scripts/test-club.ts --bundle --platform=node | node
import assert from 'node:assert/strict';
import { coachMayPlan } from '../src/lib/clubCoaching';

const data = { clubCoaching: { sports: ['swim' as const], coaches: '' } };
assert.equal(coachMayPlan(data, { sport: 'run' }), true); // sport libre
assert.equal(coachMayPlan(data, { sport: 'swim' }), false); // le club passe d'abord
assert.equal(coachMayPlan(data, { sport: 'swim', whyNotClub: ' ' }), false);
assert.equal(coachMayPlan(data, { sport: 'swim', whyNotClub: '5e nage, plus de créneau possible' }), true); // le club ne suffit pas
assert.equal(coachMayPlan({}, { sport: 'swim' }), false); // natation confiée au club par défaut
console.log('ok');
