// Séances du coach dans un sport du club : npx -y esbuild@0.25.0 scripts/test-club.ts --bundle --platform=node | node
import assert from 'node:assert/strict';
import { clubPlanningText, coachMayPlan } from '../src/lib/clubCoaching';

const data = { clubCoaching: { sports: ['swim' as const], coaches: '' } };
assert.equal(coachMayPlan(data, { sport: 'run' }), true); // sport libre
assert.equal(coachMayPlan(data, { sport: 'swim' }), false); // le club passe d'abord
assert.equal(coachMayPlan(data, { sport: 'swim', whyNotClub: ' ' }), false);
assert.equal(coachMayPlan(data, { sport: 'swim', whyNotClub: '5e nage, plus de créneau possible' }), true); // le club ne suffit pas
assert.equal(coachMayPlan({}, { sport: 'swim' }), false); // natation confiée au club par défaut

// Planning du club pour le coach
const past = [{ eventId: 'e1', date: '2027-01-04', sport: 'swim' as const, title: 'Natation 12h', description: '3500m\nEch : 900m' }];
const slot = { date: '2027-01-11', startTime: '20:00', durationMin: 120, sport: 'swim' as const, title: 'Natation 20h/22h', mine: true };
assert.match(clubPlanningText({}), /non lu/);
assert.match(clubPlanningText({ clubPlanning: { past } }), /non lu[\s\S]*3500m \/ Ech : 900m/);
assert.match(clubPlanningText({ clubPlanning: { past, slots: [slot] } }, 'swim'), /2027-01-11 \(lundi\) 20:00, 120 min \| Natation \| Natation 20h\/22h \| DÉJÀ COCHÉE/);
assert.doesNotMatch(clubPlanningText({ clubPlanning: { past, slots: [slot] } }, 'run'), /Natation/);
console.log('ok');
