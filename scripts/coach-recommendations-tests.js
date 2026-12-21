'use strict';

const assert = require('node:assert/strict');
const recommendations = require('../coach-recommendations.js');

function diagnosis(overrides = {}) {
  return {
    canRecommendMethod: true,
    canEstimateSavingsCapacity: true,
    frequency: 'mensual',
    capacity: {
      status: 'estimated',
      monthlyIncome: 2000,
      monthlyDebtPayments: 100,
      estimatedMonthlySavingsCapacity: 500
    },
    dimensions: {
      debts: { assessment: 'known' },
      goals: { details: [] }
    },
    ...overrides
  };
}

const noDebt = recommendations.evaluate({
  diagnosis: diagnosis({ dimensions: { debts: { assessment: 'none' }, goals: { details: [] } }, capacity: { monthlyIncome: 2000, monthlyDebtPayments: 0, estimatedMonthlySavingsCapacity: 500 } }),
  liabilities: [],
  selectedMethod: null
});
assert.equal(noDebt.status, 'ready');
assert.equal(noDebt.debtRisk.level, 'none');
assert.equal(noDebt.methods.length, 4);
assert.ok(noDebt.recommendedMethodId);
assert.equal(noDebt.methods.find(x => x.id === '50-30-20').viable, true);
assert.equal(noDebt.methods.find(x => x.id === '70-20-10').viable, true);

const criticalOverdue = recommendations.evaluate({
  diagnosis: diagnosis({ capacity: { monthlyIncome: 2000, monthlyDebtPayments: 800, estimatedMonthlySavingsCapacity: 450 } }),
  liabilities: [{ id: 'd1', monthlyPayment: 800, interestRate: 12, paymentStatus: 'overdue' }]
});
assert.equal(criticalOverdue.debtRisk.level, 'critical');
assert.equal(criticalOverdue.debtPriority, true);
assert.equal(criticalOverdue.recommendedMethodId, '70-20-10');
assert.ok(criticalOverdue.recommended.reasons.some(x => /prioridades del 10%/.test(x)));

const criticalInterest = recommendations.debtRisk(
  diagnosis({ capacity: { monthlyIncome: 2000, monthlyDebtPayments: 100, estimatedMonthlySavingsCapacity: 500 } }),
  [{ monthlyPayment: 100, interestRate: 25, paymentStatus: 'current' }]
);
assert.equal(criticalInterest.level, 'critical');

const criticalBurden = recommendations.debtRisk(
  diagnosis({ capacity: { monthlyIncome: 2000, monthlyDebtPayments: 700, estimatedMonthlySavingsCapacity: 100 } }),
  [{ monthlyPayment: 700, interestRate: 10, paymentStatus: 'current' }]
);
assert.equal(criticalBurden.level, 'critical');
assert.equal(criticalBurden.debtServiceRatio, 35);

const incompleteDebtStatus = recommendations.debtRisk(
  diagnosis({ capacity: { monthlyIncome: 2000, monthlyDebtPayments: 100, estimatedMonthlySavingsCapacity: 500 } }),
  [{ monthlyPayment: 100, interestRate: 10 }]
);
assert.equal(incompleteDebtStatus.level, 'attention');
assert.ok(incompleteDebtStatus.reasons.some(x => /estado de pago/.test(x)));

const weekly = recommendations.evaluate({
  diagnosis: diagnosis({
    frequency: 'semanal',
    capacity: { monthlyIncome: 2400, monthlyDebtPayments: 100, estimatedMonthlySavingsCapacity: 600 },
    dimensions: { debts: { assessment: 'none' }, goals: { details: [] } }
  }),
  liabilities: []
});
assert.equal(weekly.capacity.frequency, 'semanal');
assert.equal(weekly.methods.find(x => x.id === '50-30-20').contribution.frequency, 'semanal');
assert.equal(weekly.methods.find(x => x.id === '52-weeks').viable, true);
assert.equal(weekly.methods.find(x => x.id === '52-weeks').contribution.frequency, 'semanal');

const irregular = recommendations.evaluate({
  diagnosis: diagnosis({
    frequency: 'irregular',
    capacity: { monthlyIncome: 900, monthlyDebtPayments: 0, estimatedMonthlySavingsCapacity: 150 },
    dimensions: { debts: { assessment: 'none' }, goals: { details: [] } }
  }),
  liabilities: []
});
assert.equal(irregular.methods.find(x => x.id === '52-weeks').viable, false);
assert.equal(irregular.methods.find(x => x.id === '50-30-20').contribution.frequency, 'per-income');
assert.match(irregular.methods.find(x => x.id === '50-30-20').contribution.rule, /cada ingreso efectivamente recibido/);

const withGoal = recommendations.evaluate({
  diagnosis: diagnosis({
    frequency: 'mensual',
    capacity: { monthlyIncome: 1500, monthlyDebtPayments: 0, estimatedMonthlySavingsCapacity: 100 },
    dimensions: {
      debts: { assessment: 'none' },
      goals: { details: [{ id: 'g1', title: 'Estudios', balance: 200, remaining: 800 }] }
    }
  }),
  liabilities: [],
  selectedMethod: 'goal-based'
});
assert.equal(withGoal.methods.find(x => x.id === 'goal-based').viable, true);
assert.equal(withGoal.recommendedMethodId, 'goal-based');
assert.equal(withGoal.selectedMethodId, 'goal-based');
assert.equal(withGoal.selected.contribution.amount, 100);

const noCapacity = recommendations.evaluate({
  diagnosis: diagnosis({ capacity: { monthlyIncome: 2000, monthlyDebtPayments: 100, estimatedMonthlySavingsCapacity: 0 } }),
  liabilities: [{ monthlyPayment: 100, interestRate: 10, paymentStatus: 'current' }]
});
assert.equal(noCapacity.status, 'no-capacity');
assert.equal(noCapacity.recommendedMethodId, null);

const insufficient = recommendations.evaluate({
  diagnosis: diagnosis({ canRecommendMethod: false }),
  liabilities: []
});
assert.equal(insufficient.status, 'needs-data');
assert.equal(insufficient.recommendedMethodId, null);

const capacityUnknown = recommendations.evaluate({
  diagnosis: diagnosis({ canEstimateSavingsCapacity: false }),
  liabilities: []
});
assert.equal(capacityUnknown.status, 'capacity-unknown');
assert.equal(capacityUnknown.recommendedMethodId, null);

const original = JSON.stringify({ diagnosis: diagnosis(), liabilities: [{ monthlyPayment: 100, interestRate: 10, paymentStatus: 'current' }] });
const input = JSON.parse(original);
recommendations.evaluate(input);
assert.equal(JSON.stringify(input), original, 'El motor no debe modificar el diagnóstico ni las deudas originales.');


const overdueWithoutItemDetails = recommendations.evaluate({
  diagnosis: diagnosis({
    canRecommendMethod: false,
    dimensions: { debts: { assessment: 'known', reportedPaymentStatus: 'overdue' }, goals: { details: [] } }
  }),
  liabilities: []
});
assert.equal(overdueWithoutItemDetails.debtRisk.level, 'critical', 'Una declaración explícita de atrasos debe activar una alerta aunque falten los registros individuales.');

const prioritizedGoal = recommendations.evaluate({
  diagnosis: diagnosis({
    generatedFor: '2026-12-21',
    dimensions: {
      debts: { assessment: 'none' },
      goals: {
        primaryGoalId: 'g2',
        details: [
          { id: 'g1', title: 'Meta cercana', balance: 0, remaining: 100, priority: 'low', deadline: '2027-03-21' },
          { id: 'g2', title: 'Estudios', balance: 100, remaining: 400, isPrimary: true, priority: 'high', deadline: '2027-03-21', goalType: 'need' }
        ]
      },
      emergencyFund: { status: 'no' }
    }
  }),
  liabilities: []
});
assert.equal(prioritizedGoal.methods.find(x => x.id === 'goal-based').goal.id, 'g2', 'Debe respetar la meta principal elegida en el diagnóstico.');
assert.equal(prioritizedGoal.methods.find(x => x.id === 'goal-based').goal.periods, 3, 'Debe calcular las aportaciones usando el plazo declarado.');
assert.ok(prioritizedGoal.methods.find(x => x.id === 'goal-based').reasons.some(x => /Prioridad declarada: alta/.test(x)));



// Simula la carga real del navegador: scripts clásicos, sin CommonJS ni require().
const fs = require('node:fs');
const vm = require('node:vm');
const browserContext = vm.createContext({ console });
vm.runInContext(fs.readFileSync(require.resolve('../savings-methods.js'), 'utf8'), browserContext);
vm.runInContext(fs.readFileSync(require.resolve('../coach-recommendations.js'), 'utf8'), browserContext);
assert.equal(typeof browserContext.MisFinanzasSavingsMethods, 'object');
assert.equal(typeof browserContext.MisFinanzasCoachRecommendations, 'object');
const browserResult = browserContext.MisFinanzasCoachRecommendations.evaluate({
  diagnosis: diagnosis({ dimensions: { debts: { assessment: 'none' }, goals: { details: [] } } }),
  liabilities: []
});
assert.equal(browserResult.status, 'ready', 'El Coach debe cargar las fórmulas desde globalThis en navegador, sin require().');
assert.equal(browserResult.methods.length, 4, 'Los cuatro métodos deben evaluarse en navegador.');
assert.deepEqual(
  Array.from(browserResult.methods, method => method.id).sort(),
  ['50-30-20', '52-weeks', '70-20-10', 'goal-based'].sort()
);

console.log('Coach recommendation tests: OK (incluye atrasos declarados y prioridades/plazos de metas).');
