'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const questionnaire = html.match(/const COACH_QUESTION_BLOCKS=\[([\s\S]*?)\n\];/);
assert.ok(questionnaire, 'Debe existir la configuración del cuestionario del Coach.');

const blocks = questionnaire[1];
assert.doesNotMatch(blocks, /Fondo de emergencia|hasEmergencyFund|emergencyFundBalance/,
  'El fondo de emergencia debe tener una única fuente de verdad en el perfil, no repetirse en el cuestionario.');
assert.doesNotMatch(blocks, /upcomingExpense|gasto extraordinario/,
  'Los gastos extraordinarios no deben preguntarse en el diagnóstico del Coach.');
assert.match(blocks, /id:'essentialMonthlyExpenses'/,
  'El diagnóstico debe conservar la pregunta de gastos esenciales mensuales.');

assert.match(blocks, /id:'debtStatus'/);
assert.match(blocks, /id:'debtTotalBalance',[\s\S]*?showWhen:\{field:'debtStatus',values:\['known'\]\}/,
  'El saldo de deuda solo debe abrirse cuando la persona declara que sí tiene deudas.');
assert.match(blocks, /id:'debtMonthlyPayment',[\s\S]*?showWhen:\{field:'debtStatus',values:\['known'\]\}/);
assert.match(blocks, /id:'debtPaymentStatus',[\s\S]*?showWhen:\{field:'debtStatus',values:\['known'\]\}/);
assert.match(blocks, /id:'hasExternalCash'/);
for (const field of ['externalCash', 'committedMoney', 'availableCash', 'goalExternalSavings']) {
  assert.match(blocks, new RegExp("id:'" + field + "'[\\s\\S]*?showWhen:\\{field:'hasExternalCash',values:\\['yes'\\]\\}"),
    field + ' solo debe abrirse cuando la persona declara que tiene dinero externo.');
}

assert.match(html, /name="obHasEmergencyFund"/,
  'El alta inicial del perfil debe seguir preguntando por el fondo de emergencia.');
assert.match(html, /id="pfEmergencyStatus"/,
  'El perfil debe permitir actualizar la situación del fondo de emergencia.');
assert.match(html, /S\.profile\.hasEmergencyFund\?\{hasEmergencyFund:S\.profile\.hasEmergencyFund\}/,
  'El diagnóstico debe tomar la situación del fondo desde el perfil.');
assert.match(html, /if\(coachQAnswers\.debtStatus!=='known'\)/,
  'Al cambiar a no tener deudas, los campos de deuda dependientes deben limpiarse.');
assert.match(html, /if\(coachQAnswers\.hasExternalCash!=='yes'\)/,
  'Al responder que no hay dinero externo, los campos dependientes deben limpiarse.');

assert.match(html, /¿Este egreso se repetirá\?/,
  'El registro de egresos debe preguntar explícitamente si se repetirá.');
assert.match(html, /No, se pagará una sola vez/);
assert.match(html, /oneTimeScheduled/,
  'Un egreso futuro de una sola vez debe identificarse como programado y explicarse al usuario.');
assert.match(html, /frequency:'once',start:o\.date/,
  'Un egreso futuro no recurrente debe guardarse como una regla de una sola ocurrencia.');
assert.match(html, /id="recFL">¿Se repite este egreso\?/,
  'La edición del egreso programado debe mantener explícita la decisión de repetición.');
assert.match(html, /Se registrará una sola vez en la fecha indicada\. No se repetirá\./,
  'La edición debe explicar que un pago único no volverá a repetirse.');

console.log('Coach questionnaire tests: OK (preguntas condicionales, perfil y egresos programados).');
