(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MisFinanzasCoachRecommendations = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const LIMITS = Object.freeze({
    highAnnualInterestRate: 25,
    elevatedAnnualInterestRate: 15,
    criticalDebtServiceRatio: 0.35,
    elevatedDebtServiceRatio: 0.20
  });

  const METHOD_ORDER = Object.freeze(['50-30-20', '70-20-10', '52-weeks', 'goal-based']);

  function finite(value) {
    return value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
  }

  function money(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function debtRisk(diagnosis, liabilities) {
    const debts = Array.isArray(liabilities) ? liabilities.filter(Boolean) : [];
    const debtDimension = diagnosis && diagnosis.dimensions && diagnosis.dimensions.debts;
    if (!debtDimension || debtDimension.assessment === 'unknown' || debtDimension.assessment === 'incomplete') {
      return { level: 'unknown', debtServiceRatio: null, reasons: ['La situación de las deudas no está confirmada.'] };
    }
    if (debtDimension.assessment === 'none') {
      return { level: 'none', debtServiceRatio: 0, reasons: ['Declaraste que no tienes deudas.'] };
    }
    if (!debts.length || !finite(diagnosis.capacity && diagnosis.capacity.monthlyDebtPayments) ||
        !finite(diagnosis.capacity && diagnosis.capacity.monthlyIncome)) {
      return { level: 'unknown', debtServiceRatio: null, reasons: ['Faltan datos para evaluar el peso de las deudas.'] };
    }

    const income = Number(diagnosis.capacity.monthlyIncome);
    const payments = Number(diagnosis.capacity.monthlyDebtPayments);
    const ratio = income > 0 ? payments / income : (payments > 0 ? Infinity : 0);
    const reasons = [];
    let critical = false;
    let attention = false;

    if (debts.some(item => item.paymentStatus === 'overdue')) {
      critical = true;
      reasons.push('Hay al menos una deuda declarada con pagos atrasados.');
    }
    if (debts.some(item => finite(item.interestRate) && Number(item.interestRate) >= LIMITS.highAnnualInterestRate)) {
      critical = true;
      reasons.push('Al menos una deuda tiene una tasa anual igual o superior al umbral de alerta alta (25%).');
    } else if (debts.some(item => finite(item.interestRate) && Number(item.interestRate) >= LIMITS.elevatedAnnualInterestRate)) {
      attention = true;
      reasons.push('Al menos una deuda tiene una tasa anual elevada (15% o más).');
    }
    if (ratio >= LIMITS.criticalDebtServiceRatio) {
      critical = true;
      reasons.push('Las cuotas mensuales representan al menos el 35% del ingreso mensual estimado.');
    } else if (ratio >= LIMITS.elevatedDebtServiceRatio) {
      attention = true;
      reasons.push('Las cuotas mensuales representan al menos el 20% del ingreso mensual estimado.');
    }
    if (debts.some(item => !['current', 'overdue'].includes(item.paymentStatus))) {
      attention = true;
      reasons.push('No se ha confirmado el estado de pago de todas las deudas.');
    }
    if (debts.some(item => !finite(item.interestRate))) {
      attention = true;
      reasons.push('Falta la tasa de interés de una o más deudas; el riesgo podría estar subestimado.');
    }
    if (debts.some(item => !finite(item.monthlyPayment))) {
      return { level: 'unknown', debtServiceRatio: Number.isFinite(ratio) ? money(ratio * 100) : null, reasons: reasons.concat('Falta la cuota mensual de una o más deudas.') };
    }

    return {
      level: critical ? 'critical' : attention ? 'attention' : 'manageable',
      debtServiceRatio: Number.isFinite(ratio) ? money(ratio * 100) : null,
      reasons: reasons.length ? reasons : ['Las cuotas, tasas y estado de pago registrados no muestran señales de alerta según los umbrales orientativos.']
    };
  }

  function evaluate(input) {
    const data = input || {};
    const diagnosis = data.diagnosis || {};
    const capacity = diagnosis.capacity || {};
    const frequency = diagnosis.frequency || 'irregular';
    const savings = data.savingsMethods || (typeof require === 'function' ? require('./savings-methods.js') : null);
    const liabilities = Array.isArray(data.liabilities) ? data.liabilities : [];
    const goals = Array.isArray(diagnosis.dimensions && diagnosis.dimensions.goals && diagnosis.dimensions.goals.details)
      ? diagnosis.dimensions.goals.details
      : [];
    const risk = debtRisk(diagnosis, liabilities);
    const hasIncomeEvidence = diagnosis.canRecommendMethod === true;
    const hasCapacity = diagnosis.canEstimateSavingsCapacity === true &&
      finite(capacity.monthlyIncome) && finite(capacity.estimatedMonthlySavingsCapacity);
    const monthlyIncome = hasCapacity ? Math.max(0, Number(capacity.monthlyIncome)) : null;
    const monthlyCapacity = hasCapacity ? Math.max(0, Number(capacity.estimatedMonthlySavingsCapacity)) : null;
    const weeklyCapacity = hasCapacity ? money(monthlyCapacity * 12 / 52) : null;

    if (!savings || !savings.budget || !savings.challenge || !savings.goalPlan) {
      return { status: 'error', message: 'No se pudieron cargar las fórmulas de los métodos de ahorro.', recommendedMethodId: null, methods: [], debtRisk: risk };
    }
    if (!hasIncomeEvidence) {
      return { status: 'needs-data', message: 'Aún faltan registros suficientes de ingresos, gastos o declaración de deudas para comparar métodos con responsabilidad.', recommendedMethodId: null, methods: [], debtRisk: risk };
    }
    if (!hasCapacity) {
      return { status: 'capacity-unknown', message: 'El diagnóstico todavía no puede estimar una capacidad de ahorro fiable. Completa los registros de gastos y las cuotas de tus deudas antes de fijar una aportación.', recommendedMethodId: null, methods: [], debtRisk: risk };
    }
    if (monthlyCapacity <= 0) {
      return { status: 'no-capacity', message: 'Con los datos registrados no aparece una capacidad de ahorro disponible. Conviene revisar primero los gastos y las obligaciones.', recommendedMethodId: null, methods: [], debtRisk: risk, monthlyCapacity };
    }

    const methods = [];
    const add = (id, result) => methods.push(Object.assign({ id, viable: false, score: 0, reasons: [], contribution: null }, result));
    const budgetMethods = [
      { id: '50-30-20', score: 50, name: '50/30/20' },
      { id: '70-20-10', score: 50, name: '70/20/10' }
    ];

    budgetMethods.forEach(method => {
      const plan = savings.budget(method.id, monthlyIncome);
      const monthlyContribution = plan.allocations.savings.amount;
      const viable = monthlyContribution > 0 && monthlyContribution <= monthlyCapacity;
      const reasons = [viable
        ? 'La asignación de ahorro del 20% cabe dentro de la capacidad estimada.'
        : 'La asignación de ahorro del 20% supera la capacidad estimada actual.',
        'Esta evaluación preliminar comprueba la aportación de ahorro; no clasifica automáticamente cada gasto como necesidad, deseo o prioridad.'];
      if (method.id === '70-20-10' && risk.level === 'critical') {
        reasons.push('Su componente de prioridades del 10% puede dirigirse primero a obligaciones críticas; no reemplaza los pagos mínimos.');
      }
      if (risk.level === 'critical' && method.id === '50-30-20') reasons.push('No reserva una categoría específica para prioridades o deudas adicionales.');
      add(method.id, {
        name: method.name,
        viable,
        score: method.score + (method.id === '70-20-10' && risk.level === 'critical' ? 25 : 0),
        reasons,
        contribution: {
          amount: frequency === 'semanal' ? money(monthlyContribution * 12 / 52) : frequency === 'mensual' ? monthlyContribution : null,
          frequency: frequency === 'irregular' ? 'per-income' : frequency,
          monthlyEquivalent: monthlyContribution,
          rule: frequency === 'irregular' ? 'Apartar hasta el 20% de cada ingreso efectivamente recibido, sin comprometer pagos ni necesidades.' : null
        },
        calculation: plan
      });
    });

    const challenge = savings.challenge({ week: 52, mode: 'ascending' });
    const challengeViable = frequency !== 'irregular' && weeklyCapacity >= challenge.weeklyContribution;
    add('52-weeks', {
      name: 'Reto de 52 semanas',
      viable: challengeViable,
      score: 55 + (frequency === 'semanal' ? 15 : 0),
      reasons: [
        frequency === 'irregular'
          ? 'No se recomienda un compromiso semanal fijo con ingresos irregulares.'
          : challengeViable
            ? 'La capacidad semanal equivalente alcanza para cubrir incluso la aportación más alta del reto.'
            : 'La aportación máxima del reto supera la capacidad semanal equivalente.'
      ],
      contribution: {
        amount: challenge.weeklyContribution,
        frequency: 'semanal',
        weeklyMaximum: challenge.weeklyContribution,
        monthlyEquivalent: money(challenge.weeklyContribution * 52 / 12)
      },
      calculation: challenge
    });

    const activeGoals = goals.filter(goal => Number(goal.remaining) > 0);
    const goal = activeGoals.slice().sort((a, b) => Number(a.remaining) - Number(b.remaining))[0];
    if (goal) {
      const periodFrequency = frequency === 'semanal' ? 'weekly' : 'monthly';
      const periodCapacity = frequency === 'semanal' ? weeklyCapacity : monthlyCapacity;
      const periods = Math.max(1, Math.ceil(Number(goal.remaining) / Math.max(0.01, periodCapacity)));
      const plan = savings.goalPlan({
        target: Number(goal.balance) + Number(goal.remaining),
        saved: Number(goal.balance),
        periodsRemaining: periods,
        frequency: periodFrequency
      });
      const viable = plan.requiredContribution > 0 && plan.requiredContribution <= periodCapacity;
      add('goal-based', {
        name: 'Ahorro por metas',
        viable,
        score: 65 + (risk.level === 'critical' ? 8 : 0),
        reasons: [
          'Existe una meta activa: ' + String(goal.title || 'Meta de ahorro') + '.',
          viable ? 'La aportación calculada cabe dentro de la capacidad estimada.' : 'La aportación necesaria supera la capacidad estimada.'
        ],
        contribution: {
          amount: frequency === 'irregular' ? null : plan.requiredContribution,
          frequency: frequency === 'irregular' ? 'flexible' : frequency,
          monthlyEquivalent: frequency === 'semanal' ? money(plan.requiredContribution * 52 / 12) : plan.requiredContribution,
          rule: frequency === 'irregular' ? 'Realizar aportaciones variables únicamente después de recibir ingresos y confirmar que quedan cubiertos los gastos y pagos prioritarios.' : null
        },
        goal: { id: goal.id, title: goal.title, remaining: Number(goal.remaining), periods },
        calculation: plan
      });
    } else {
      add('goal-based', {
        name: 'Ahorro por metas',
        viable: false,
        score: 0,
        reasons: ['No hay una meta activa con saldo pendiente; registra una meta para evaluar este método.']
      });
    }

    const viableMethods = methods.filter(method => method.viable).sort((a, b) =>
      b.score - a.score || METHOD_ORDER.indexOf(a.id) - METHOD_ORDER.indexOf(b.id)
    );
    const recommended = viableMethods[0] || null;
    const selectedId = METHOD_ORDER.includes(data.selectedMethod) ? data.selectedMethod : null;
    const selected = selectedId ? methods.find(method => method.id === selectedId && method.viable) || null : null;

    return {
      status: recommended ? 'ready' : 'no-viable-method',
      message: recommended ? null : 'Ninguno de los cuatro métodos resulta viable con la capacidad estimada actual. No conviene forzar una aportación.',
      recommendedMethodId: recommended ? recommended.id : null,
      recommended,
      selectedMethodId: selected ? selected.id : null,
      selected,
      methods,
      debtRisk: risk,
      capacity: {
        monthlyIncome,
        monthlySavingsCapacity: monthlyCapacity,
        weeklySavingsCapacity: weeklyCapacity,
        frequency
      },
      debtPriority: risk.level === 'critical',
      notes: [
        'Las cifras son estimaciones orientativas basadas en los movimientos registrados; no garantizan efectivo disponible.',
        'La clasificación de deuda es una señal preventiva, no una calificación crediticia ni una conclusión legal.',
        'La viabilidad preliminar de los métodos de presupuesto comprueba que su 20% de ahorro cabe en la capacidad estimada; la distribución de gastos debe revisarse al configurar el método.',
        'Elegir un método no crea aportaciones, no modifica metas ni activa un plan de ahorro.'
      ]
    };
  }

  return Object.freeze({ LIMITS, evaluate, debtRisk });
});
