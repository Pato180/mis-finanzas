'use strict';

const assert = require('node:assert/strict');
const savings = require('../savings-methods.js');

assert.deepEqual(Object.keys(savings.METHODS).sort(), ['50-30-20', '52-weeks', '70-20-10', 'goal-based']);

const classic = savings.budget('50-30-20', 1000);
assert.equal(classic.allocations.needs.amount, 500);
assert.equal(classic.allocations.wants.amount, 300);
assert.equal(classic.allocations.savings.amount, 200);
assert.equal(classic.total, 1000);

const adjusted = savings.budget('50-30-20', 1000, { needs: 60, wants: 25, savings: 15 });
assert.deepEqual(Object.values(adjusted.allocations).map(item => item.percentage), [60, 25, 15]);
assert.throws(() => savings.budget('50-30-20', 1000, { needs: 50, wants: 30, savings: 10 }), /sumar exactamente 100/);
assert.throws(() => savings.budget('50-30-20', -1), /mayor o igual a cero/);

const simple = savings.budget('70-20-10', 1000);
assert.equal(simple.allocations.expenses.amount, 700);
assert.equal(simple.allocations.savings.amount, 200);
assert.equal(simple.allocations.priorities.amount, 100);

const weekly = savings.challenge({ week: 1 });
assert.equal(weekly.weeklyContribution, 1);
assert.equal(weekly.plannedTotal, 1378);
const lastWeek = savings.challenge({ week: 52 });
assert.equal(lastWeek.weeklyContribution, 52);
const inverse = savings.challenge({ week: 1, mode: 'descending' });
assert.equal(inverse.weeklyContribution, 52);
assert.equal(inverse.plannedTotal, 1378);
const fixed = savings.challenge({ week: 12, mode: 'fixed', fixedAmount: 10 });
assert.equal(fixed.weeklyContribution, 10);
assert.equal(fixed.plannedTotal, 520);
assert.throws(() => savings.challenge({ week: 53 }), /entre 1 y 52/);
assert.throws(() => savings.challenge({ week: 2, mode: 'fixed' }), /mayor que cero/);
assert.throws(() => savings.challenge({ week: 52, completedWeeks: 53 }), /no pueden superar 52/);

const goal = savings.goalPlan({ target: 900, saved: 300, periodsRemaining: 6, frequency: 'monthly' });
assert.equal(goal.remaining, 600);
assert.equal(goal.requiredContribution, 100);
assert.equal(goal.projectedTotal, 900);
assert.equal(goal.completed, false);
const complete = savings.goalPlan({ target: 500, saved: 600, periodsRemaining: 4, frequency: 'weekly' });
assert.equal(complete.remaining, 0);
assert.equal(complete.requiredContribution, 0);
assert.equal(complete.completed, true);
const alreadyComplete = savings.goalPlan({ target: 500, saved: 500 });
assert.equal(alreadyComplete.periodsRemaining, 0);
assert.equal(alreadyComplete.requiredContribution, 0);
assert.equal(alreadyComplete.completed, true);
assert.throws(() => savings.goalPlan({ target: 100, periodsRemaining: 0 }), /entero válido/);
assert.throws(() => savings.goalPlan({ target: 100, periodsRemaining: 2, frequency: 'yearly' }), /frecuencia/);

console.log('Pruebas correctas: métodos 50/30/20, 70/20/10, reto de 52 semanas y ahorro por metas.');
