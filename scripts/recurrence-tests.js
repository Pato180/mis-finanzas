'use strict';

const assert = require('node:assert/strict');
const recurrence = require('../recurrence.js');

const ymd = date => date.toISOString().slice(0, 10);
const rule = {
  id: 'once-1',
  type: 'expense',
  amount: 125,
  description: 'Matrícula',
  category: 'Educación',
  frequency: 'once',
  start: '2026-12-28',
  last: null
};
const state = { rec: [{ ...rule }], tx: [] };

const upcoming = recurrence.upcomingOccurrences(state.rec, '2026-12-21', 30, ymd);
assert.equal(upcoming.length, 1);
assert.equal(upcoming[0].date, '2026-12-28');
assert.equal(upcoming[0].amount, 125);

const beforeDue = recurrence.applyFixed(state, () => ({ category: 'Otros' }), ymd, new Date('2026-12-27T12:00:00'));
assert.equal(beforeDue, 0);
assert.equal(state.tx.length, 0);

const onDue = recurrence.applyFixed(state, () => ({ category: 'Otros' }), ymd, new Date('2026-12-28T12:00:00'));
assert.equal(onDue, 1);
assert.equal(state.tx.length, 1);
assert.equal(state.tx[0].rid, 'once-1');
assert.equal(state.tx[0].date, '2026-12-28');
assert.equal(state.rec[0].last, '2026-12-28');

const secondRun = recurrence.applyFixed(state, () => ({ category: 'Otros' }), ymd, new Date('2026-12-29T12:00:00'));
assert.equal(secondRun, 0, 'Un egreso de una sola vez nunca debe duplicarse.');
assert.equal(state.tx.length, 1);
assert.equal(recurrence.upcomingOccurrences(state.rec, '2026-12-21', 30, ymd).length, 0);

const edit = recurrence.buildRecurringEdit(rule, 'Matrícula', 130, 'once', '2027-01-10', 'once', '2026-12-28', '2026-12-21', ymd);
assert.equal(edit.error, undefined);
assert.equal(edit.frequency, 'once');
assert.equal(edit.start, '2027-01-10');

const convertFutureToOnce = recurrence.buildRecurringEdit({ ...rule, frequency: 'monthly' }, 'Matrícula', 130, 'once', '2026-12-28', 'monthly', '2026-12-28', '2026-12-21', ymd);
assert.equal(convertFutureToOnce.start, '2026-12-28', 'Al convertir una regla futura en un pago único debe conservarse la fecha futura seleccionada.');

const rescheduleState = { rec: [{ ...rule }], tx: [] };
const previous = { id: 'tx-1', rid: 'once-1', date: '2026-12-28', fixed: true };
recurrence.rescheduleRecurring(rescheduleState, previous, '2026-12-30', ymd);
assert.equal(rescheduleState.rec[0].start, '2026-12-30');
assert.equal(rescheduleState.rec[0].last, null);
assert.equal(previous.date, '2026-12-30');

console.log('Recurrence tests: OK (egresos únicos, vencimiento y prevención de duplicados).');
