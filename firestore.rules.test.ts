import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules exists and declares rules_version 2 with default deny', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
});

test('all blueprint collections are explicitly matched and guarded in firestore.rules', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
  const expectedMatches = [
    'match /users/{userId}',
    'match /dailySteps/{dateKey}',
    'match /dailyHydration/{dateKey}',
    'match /dailyDayTypes/{dateKey}',
    'match /meals/{mealId}',
    'match /workoutPlans/{planId}',
    'match /workoutAdaptations/{adaptationId}',
    'match /sleepLogs/{sleepId}',
    'match /customExercises/{exerciseId}',
    'match /chatMessages/{messageId}',
    'match /exerciseStats/{exerciseKey}',
    'match /customQuickProducts/{productId}',
    'match /favorite_meals/{favoriteId}',
    'match /weightLogs/{dateKey}',
    'match /exerciseNotes/{exerciseKey}',
    'match /daily_calorie_adjustments/{dateKey}',
  ];
  assert.equal(Object.keys(blueprint.firestore).length, expectedMatches.length);
  for (const m of expectedMatches) {
    assert.ok(rules.includes(m), `Missing rule block: ${m}`);
  }
});

test('Dirty Dozen security invariants are structurally enforced in firestore.rules', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  // 1-2. No blanket reads or client-delegated list queries
  assert.doesNotMatch(rules, /allow read:\s*if\s*isSignedIn\(\)/);
  assert.doesNotMatch(rules, /allow list:\s*if\s*isSignedIn\(\)\s*;/);
  assert.match(rules, /allow list:\s*if isOwner\(userId\) && resource\.data\.userId == request\.auth\.uid;/);

  // 3. Verified email required on writes
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // 4-5. Identity integrity & shadow field blocking via hasOnly
  assert.match(rules, /data\.userId == request\.auth\.uid/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);

  // 6. Master Gate parent existence check on subcollections
  assert.match(rules, /hasValidParentUser\(userId\)/);

  // 7-8. Path ID hardening and string size bounds
  assert.match(rules, /isValidId\(mealId\)/);
  assert.match(rules, /data\.rawInput\.size\(\) <= 1000/);

  // 9-10. Server timestamp enforcement and immutability
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);

  // 11. Terminal state lock on completed workout adaptations
  assert.match(rules, /existing\(\)\.status != 'completed'/);

  // 12. Array size & element type guards
  assert.match(rules, /data\.ingredients is list && data\.ingredients\.size\(\) <= 30/);
  assert.match(rules, /data\.ingredients\[0\] is map/);

  // 13. Dual macro targets map validation
  assert.match(rules, /function isValidMacroTargetsMap\(m\)/);
  assert.match(rules, /'trainingMacros'/);
  assert.match(rules, /'restMacros'/);
  // 14. 7-Day Deload Mode map validation
  assert.match(rules, /function isValidDeloadModeMap\(m\)/);
  assert.match(rules, /'deloadMode'/);
  // 15. Daily Calorie Adjustments validation
  assert.match(rules, /function isValidDailyCalorieAdjustment\(data, userId, dateKey\)/);
  assert.match(rules, /data\.spreadDays is number && data\.spreadDays in \[2, 3, 5\]/);
  // 16. Autopilot AI settings validation
  assert.match(rules, /function isValidAutopilotStateMap\(m\)/);
  assert.match(rules, /'autopilotEnabled'/);
  assert.match(rules, /'autopilotState'/);
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
  assert.ok(blueprint.entities.UserProfile.properties.trainingMacros);
  assert.ok(blueprint.entities.UserProfile.properties.restMacros);
  assert.ok(blueprint.entities.UserProfile.properties.deloadMode);
  assert.ok(blueprint.entities.UserProfile.properties.autopilotEnabled);
  assert.ok(blueprint.entities.UserProfile.properties.autopilotState);
  assert.ok(blueprint.entities.DailyCalorieAdjustment);
});


