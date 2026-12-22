'use strict';

const assert = require('node:assert/strict');
const diagnostics = require('../coach-diagnostics.js');

const today = '2026-12-21';
const weeklyData = {
  today,
  incomeFrequency: 'semanal',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 300, date: '2026-12-01' },
    { type: 'income', amount: 320, date: '2026-12-15' },
    { type: 'expense', amount: 40, category: 'Alimentación', date: '2026-11-22' },
    { type: 'expense', amount: 20, category: 'Transporte', date: '2026-11-28' },
    { type: 'expense', amount: 35, category: 'Alimentación', date: '2026-12-05' },
    { type: 'expense', amount: 15, category: 'Transporte', date: '2026-12-13' },
    { type: 'expense', amount: 50, category: 'Vivienda', date: '2026-12-21' },
    { type: 'save', amount: 25, goalId: 'g1', date: '2026-12-19' }
  ],
  recurring: [],
  goals: [{ id: 'g1', title: 'Emergencia', target: 100 }],
  liabilities: [],
  assets: []
};

const weekly = diagnostics.analyze(weeklyData);
assert.equal(weekly.overall, 'sufficient');
assert.equal(weekly.canRecommendMethod, true);
assert.equal(weekly.canEstimateSavingsCapacity, true);
assert.equal(weekly.dimensions.income.status, 'sufficient');
assert.equal(weekly.dimensions.expenses.status, 'sufficient');
assert.equal(weekly.dimensions.goals.details[0].balance, 25);
assert.equal(weekly.dimensions.cashflow.actualIncomeLast30Days, 620);
assert.equal(weekly.dimensions.cashflow.actualExpensesLast30Days, 160);
assert.equal(weekly.capacity.monthlyIncome, 620);
assert.equal(weekly.capacity.monthlyDebtPayments, 0);
assert.equal(weekly.capacity.estimatedMonthlySavingsCapacity, 435);

const monthly = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 1200, date: '2026-11-22' },
    { type: 'income', amount: 1250, date: '2026-12-21' },
    { type: 'expense', amount: 40, category: 'Alimentación', date: '2026-11-22' },
    { type: 'expense', amount: 20, category: 'Transporte', date: '2026-11-29' },
    { type: 'expense', amount: 35, category: 'Alimentación', date: '2026-12-02' },
    { type: 'expense', amount: 15, category: 'Transporte', date: '2026-12-09' },
    { type: 'expense', amount: 50, category: 'Vivienda', date: '2026-12-21' }
  ],
  recurring: [],
  goals: [],
  liabilities: [],
  assets: []
});
assert.equal(monthly.dimensions.income.status, 'sufficient');
assert.equal(monthly.dimensions.expenses.status, 'sufficient');
assert.equal(monthly.canRecommendMethod, true);
assert.equal(monthly.canEstimateSavingsCapacity, true);
assert.equal(monthly.capacity.monthlyIncome, 1225);

// Varias fuentes de ingreso dentro de un mismo mes se suman antes de promediar
// los meses observados; la cantidad de transacciones no debe reducir el ingreso estimado.
const multipleMonthlySources = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 1200, date: '2026-11-22' },
    { type: 'income', amount: 800, date: '2026-12-10' },
    { type: 'income', amount: 200, date: '2026-12-21' },
    { type: 'expense', amount: 40, category: 'Alimentación', date: '2026-11-22' },
    { type: 'expense', amount: 20, category: 'Transporte', date: '2026-11-29' },
    { type: 'expense', amount: 35, category: 'Alimentación', date: '2026-12-02' },
    { type: 'expense', amount: 15, category: 'Transporte', date: '2026-12-09' },
    { type: 'expense', amount: 50, category: 'Vivienda', date: '2026-12-21' }
  ],
  recurring: [],
  goals: [],
  liabilities: [],
  assets: []
});
assert.equal(multipleMonthlySources.dimensions.income.status, 'sufficient');
assert.equal(multipleMonthlySources.capacity.monthlyIncome, 1100,
  'Debe promediar $1.200 en noviembre y $1.000 en diciembre, no promediar las tres transacciones.');

const sameMonthOnly = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 800, date: '2026-12-10' },
    { type: 'income', amount: 200, date: '2026-12-21' }
  ]
});
assert.equal(sameMonthOnly.dimensions.income.status, 'partial',
  'Dos fuentes en el mismo mes no sustituyen evidencia de dos períodos mensuales.');

const irregular = diagnostics.analyze({
  today,
  incomeFrequency: 'irregular',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 100, date: '2026-10-01' },
    { type: 'income', amount: 150, date: '2026-11-01' },
    { type: 'income', amount: 120, date: '2026-12-01' },
    ...Array.from({ length: 6 }, (_, i) => ({ type: 'expense', amount: 10 + i, date: '2026-12-' + String(i + 2).padStart(2, '0') }))
  ]
});
assert.equal(irregular.dimensions.income.status, 'sufficient');
assert.equal(irregular.dimensions.expenses.status, 'partial', 'Los gastos concentrados en pocos días no prueban una ventana representativa.');
assert.equal(irregular.canEstimateSavingsCapacity, false, 'Se necesitan 30 días de evidencia de gastos distribuida en el tiempo.');

const sparse = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [{ type: 'expense', amount: 20, date: today }],
  recurring: [],
  goals: [],
  liabilities: [],
  assets: []
});
assert.equal(sparse.overall, 'partial');
assert.equal(sparse.canEstimateSavingsCapacity, false);
assert.equal(sparse.dimensions.income.status, 'insufficient');
assert.equal(sparse.dimensions.expenses.status, 'partial');

const recurringIncome = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'expense', amount: 20, date: '2026-11-20' },
    { type: 'expense', amount: 15, date: '2026-11-25' },
    { type: 'expense', amount: 30, date: '2026-12-01' },
    { type: 'expense', amount: 25, date: '2026-12-05' },
    { type: 'expense', amount: 10, date: '2026-12-10' }
  ],
  recurring: [{ type: 'income', amount: 1200, frequency: 'monthly' }],
  goals: [],
  liabilities: [],
  assets: []
});
assert.equal(recurringIncome.dimensions.income.status, 'insufficient', 'Una regla prevista no sustituye ingresos realmente recibidos.');
assert.equal(recurringIncome.dimensions.income.recurringAmountDeclared, 1200);
assert.equal(recurringIncome.canRecommendMethod, false);


const staleIncome = diagnostics.analyze({
  today,
  incomeFrequency: 'semanal',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 300, date: '2026-11-22' },
    { type: 'income', amount: 320, date: '2026-11-29' },
    ...weeklyData.transactions.filter(x => x.type === 'expense')
  ]
});
assert.equal(staleIncome.dimensions.income.status, 'partial', 'No debe tratar ingresos antiguos como evidencia actual para una frecuencia semanal.');
assert.equal(staleIncome.canRecommendMethod, false);

const debtUnknown = diagnostics.analyze({
  ...weeklyData,
  liabilities: [{ id: 'debt-1', name: 'Préstamo', amount: 1000 }]
});
assert.equal(debtUnknown.dimensions.debts.status, 'insufficient');
assert.equal(debtUnknown.dimensions.debts.paymentDetailsKnown, false);
assert.equal(debtUnknown.canRecommendMethod, false);
assert.equal(debtUnknown.canEstimateSavingsCapacity, false);
assert.equal(debtUnknown.dimensions.debts.assessment, 'incomplete');
assert.match(debtUnknown.missingInformation.join(' '), /resolver la declaración de deudas/);

const debtsDeclaredButNotEntered = diagnostics.analyze({
  ...weeklyData,
  debtStatus: 'known',
  liabilities: []
});
assert.equal(debtsDeclaredButNotEntered.dimensions.debts.assessment, 'known');
assert.equal(debtsDeclaredButNotEntered.dimensions.debts.status, 'partial');
assert.equal(debtsDeclaredButNotEntered.dimensions.debts.paymentDetailsKnown, false);
assert.equal(debtsDeclaredButNotEntered.canRecommendMethod, false);
assert.equal(debtsDeclaredButNotEntered.canEstimateSavingsCapacity, false);

const debtPartialDetails = diagnostics.analyze({
  ...weeklyData,
  debtStatus: 'known',
  liabilities: [{ id: 'debt-2', name: 'Tarjeta', amount: 500, monthlyPayment: 75 }]
});
assert.equal(debtPartialDetails.dimensions.debts.status, 'partial');
assert.equal(debtPartialDetails.dimensions.debts.paymentDetailsKnown, true);
assert.equal(debtPartialDetails.dimensions.debts.detailsComplete, false);
assert.equal(debtPartialDetails.canRecommendMethod, true);
assert.equal(debtPartialDetails.canEstimateSavingsCapacity, true);
assert.equal(debtPartialDetails.capacity.monthlyDebtPayments, 75);
assert.match(debtPartialDetails.missingInformation.join(' '), /tasa de interés/);
assert.match(debtPartialDetails.missingInformation.join(' '), /vencimiento/);

const debtMissingPayment = diagnostics.analyze({
  ...weeklyData,
  debtStatus: 'known',
  liabilities: [{ id: 'debt-3', name: 'Préstamo', amount: 900, interestRate: 12, dueDate: '2026-12-28' }]
});
assert.equal(debtMissingPayment.canRecommendMethod, false);
assert.equal(debtMissingPayment.canEstimateSavingsCapacity, false);
assert.equal(debtMissingPayment.capacity.monthlyDebtPayments, null);

const noDebtDeclared = diagnostics.analyze({ ...weeklyData, debtStatus: 'none' });
assert.equal(noDebtDeclared.dimensions.debts.status, 'sufficient');
assert.equal(noDebtDeclared.canRecommendMethod, true);
assert.equal(noDebtDeclared.canEstimateSavingsCapacity, true);

const legacyProfileWithoutDebtDeclaration = diagnostics.analyze({
  ...weeklyData,
  debtStatus: undefined
});
assert.equal(legacyProfileWithoutDebtDeclaration.dimensions.debts.assessment, 'unknown');
assert.equal(legacyProfileWithoutDebtDeclaration.canRecommendMethod, false);
assert.equal(legacyProfileWithoutDebtDeclaration.canEstimateSavingsCapacity, false);

const futureMovements = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 1000, date: '2026-12-01' },
    { type: 'income', amount: 1000, date: '2026-12-22' },
    ...Array.from({ length: 5 }, (_, i) => ({ type: 'expense', amount: 10, date: '2026-12-' + String(i + 1).padStart(2, '0') })),
    { type: 'save', amount: 500, goalId: 'future-goal', date: '2026-12-22' }
  ],
  goals: [{ id: 'future-goal', title: 'Meta futura', target: 500 }]
});
assert.equal(futureMovements.dimensions.income.recordedTransactions, 1);
assert.equal(futureMovements.dimensions.goals.details[0].contributed, 0);
assert.equal(futureMovements.counts.transactionsAnalyzed, 6);

const clusteredExpenses = diagnostics.analyze({
  today,
  incomeFrequency: 'mensual',
  debtStatus: 'none',
  transactions: [
    { type: 'income', amount: 1000, date: '2026-11-01' },
    { type: 'income', amount: 1000, date: '2026-12-01' },
    ...Array.from({ length: 5 }, () => ({ type: 'expense', amount: 10, date: '2026-12-20' }))
  ]
});
assert.equal(clusteredExpenses.dimensions.expenses.status, 'partial');

const invalidDebtDate = diagnostics.analyze({
  ...weeklyData,
  debtStatus: 'known',
  liabilities: [{ id: 'debt-4', name: 'Préstamo', amount: 500, monthlyPayment: 50, interestRate: 10, dueDate: '2026-02-31' }]
});
assert.equal(invalidDebtDate.dimensions.debts.detailsComplete, false);


const debtNoneFromDiagnosis = diagnostics.analyze({
  ...weeklyData,
  debtStatus: undefined,
  profileAnswers: { debtStatus: 'none' }
});
assert.equal(debtNoneFromDiagnosis.dimensions.debts.status, 'sufficient');
assert.equal(debtNoneFromDiagnosis.capacity.monthlyDebtPayments, 0);
assert.equal(debtNoneFromDiagnosis.canEstimateSavingsCapacity, true, 'Una declaración explícita de no tener deudas no debe exigir cuotas ni pasivos.');

const noExternalCash = diagnostics.analyze({
  ...weeklyData,
  profileAnswers: { hasExternalCash: 'no', externalCash: '500', committedMoney: '200', availableCash: '300' }
});
assert.equal(noExternalCash.dimensions.liquidity.externalCash, null);
assert.equal(noExternalCash.dimensions.liquidity.committedMoney, null);
assert.equal(noExternalCash.dimensions.liquidity.availableCash, null);

const scheduledOneTimeExpense = diagnostics.analyze({
  ...weeklyData,
  recurring: [{ id: 'once-1', type: 'expense', amount: 125, description: 'Matrícula', frequency: 'once', start: '2026-12-28', last: null }]
});
assert.equal(scheduledOneTimeExpense.capacity.upcomingExpenseReserve, 125);
assert.equal(scheduledOneTimeExpense.dimensions.expenses.upcomingExpense.scheduledCount, 1);
assert.equal(scheduledOneTimeExpense.dimensions.expenses.upcomingExpense.scheduledItems[0].description, 'Matrícula');

const scheduledExpenseOutsideWindow = diagnostics.analyze({
  ...weeklyData,
  recurring: [{ id: 'once-2', type: 'expense', amount: 125, description: 'Matrícula', frequency: 'once', start: '2027-02-01', last: null }]
});
assert.equal(scheduledExpenseOutsideWindow.capacity.upcomingExpenseReserve, 0);

const original = JSON.stringify(weeklyData);
diagnostics.analyze(weeklyData);
assert.equal(JSON.stringify(weeklyData), original, 'El diagnóstico no debe modificar los datos de entrada.');


const personalized = diagnostics.analyze({
  ...weeklyData,
  profileAnswers: {
    incomeStability: 'variable',
    usualMinimumIncome: '80',
    essentialMonthlyExpenses: '200',
    upcomingExpenseDescription: 'Matrícula',
    upcomingExpenseAmount: '100',
    upcomingExpenseDate: '2026-12-25',
    debtPaymentStatus: 'current',
    primaryGoalId: 'g1',
    goalPriority: 'high',
    goalDeadline: '2027-01-21',
    goalType: 'need',
    hasEmergencyFund: 'no',
    emergencyFundBalance: '0',
    emergencyFundTargetMonths: '3',
    emergencyFundAvailable: 'no',
    externalCash: '150',
    committedMoney: '40',
    availableCash: '110',
    illiquidAssetsValue: 'yes',
    spendingControl: 'medium',
    impulseFrequency: 'sometimes',
    savingsConsistency: 'variable',
    goalWithdrawals: 'never',
    goalExternalSavings: '25'
  },
  budgets: [{ id: 'b1', category: 'Vivienda', amount: 50, frequency: 'monthly' }]
});
assert.equal(personalized.dimensions.income.stability, 'variable');
assert.equal(personalized.capacity.minimumMonthlyIncome, 346.67);
assert.equal(personalized.capacity.monthlyIncome, 346.67, 'Los ingresos variables deben planificarse con el mínimo declarado cuando es más conservador.');
assert.equal(personalized.capacity.monthlyExpenses, 200, 'Los gastos esenciales declarados funcionan como piso conservador.');
assert.equal(personalized.capacity.upcomingExpenseReserve, 0, 'Los datos antiguos de gastos extraordinarios del cuestionario ya no deben generar reservas.');
assert.equal(personalized.capacity.estimatedMonthlySavingsCapacity, 121.67, 'La capacidad ya no debe descontar un gasto extraordinario que no está registrado como egreso programado.');
assert.equal(personalized.dimensions.goals.details[0].isPrimary, true);
assert.equal(personalized.dimensions.goals.details[0].priority, 'high');
assert.equal(personalized.dimensions.goals.details[0].deadline, '2027-01-21');
assert.equal(personalized.dimensions.goals.details[0].externalSavings, 25);
assert.equal(personalized.dimensions.goals.details[0].remaining, 75, 'El saldo registrado de la meta no debe alterarse por ahorros externos.');
assert.equal(personalized.dimensions.goals.details[0].planningRemaining, 50, 'El ahorro externo reservado debe reducir lo que falta para planificar, sin registrarlo como movimiento.');
assert.equal(personalized.dimensions.goals.details[0].progress, 25);
assert.equal(personalized.dimensions.goals.details[0].planningProgress, 50);
assert.equal(personalized.dimensions.emergencyFund.status, 'no');
assert.equal(personalized.dimensions.liquidity.externalCash, 150);
assert.equal(personalized.dimensions.behavior.impulseFrequency, 'sometimes');
assert.equal(personalized.dimensions.budgets.details[0].category, 'Vivienda');
assert.equal(personalized.dimensions.budgets.details[0].status, 'full');

const declaredOverdue = diagnostics.analyze({
  ...weeklyData,
  debtStatus: 'known',
  liabilities: [],
  profileAnswers: { debtPaymentStatus: 'overdue', debtTotalBalance: '500', debtMonthlyPayment: '50' }
});
assert.equal(declaredOverdue.dimensions.debts.reportedPaymentStatus, 'overdue');
assert.equal(declaredOverdue.dimensions.debts.declaredTotalBalance, 500);
assert.equal(declaredOverdue.dimensions.debts.declaredMonthlyPayment, 50);

const essentialEstimate = diagnostics.estimateEssentialMonthlyExpenses([
  { type: 'expense', date: '2026-10-01', amount: 300, category: 'Vivienda', subcategory: 'Arriendo' },
  { type: 'expense', date: '2026-10-15', amount: 100, category: 'Alimentación', subcategory: 'Supermercado' },
  { type: 'expense', date: '2026-11-01', amount: 300, category: 'Vivienda', subcategory: 'Arriendo' },
  { type: 'expense', date: '2026-11-15', amount: 100, category: 'Alimentación', subcategory: 'Supermercado' },
  { type: 'expense', date: '2026-12-01', amount: 300, category: 'Vivienda', subcategory: 'Arriendo' },
  { type: 'expense', date: '2026-12-15', amount: 100, category: 'Alimentación', subcategory: 'Supermercado' },
  { type: 'expense', date: '2026-12-16', amount: 60, category: 'Alimentación', subcategory: 'Restaurantes' },
  { type: 'expense', date: '2026-12-17', amount: 30, category: 'Entretenimiento', subcategory: 'Streaming' }
], '2026-12-21');
assert.equal(essentialEstimate.sufficient, true);
assert.equal(essentialEstimate.transactionCount, 6);
assert.equal(essentialEstimate.totalObserved, 1200);
assert.ok(essentialEstimate.monthlyAmount > 400 && essentialEstimate.monthlyAmount < 500);
assert.deepEqual(essentialEstimate.categories.map(item => item.category).sort(), ['Alimentación', 'Vivienda']);

const insufficientEssentialEstimate = diagnostics.estimateEssentialMonthlyExpenses([
  { type: 'expense', date: '2026-12-20', amount: 20, category: 'Transporte', subcategory: 'Transporte público' }
], '2026-12-21');
assert.equal(insufficientEssentialEstimate.sufficient, false);
assert.equal(insufficientEssentialEstimate.monthlyAmount, null);

console.log('Coach diagnostics tests: OK (incluye respuestas personales, presupuestos y capacidad conservadora).');

