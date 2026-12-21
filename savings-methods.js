(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MisFinanzasSavingsMethods = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const METHODS = Object.freeze({
    '50-30-20': Object.freeze({ id: '50-30-20', name: '50/30/20', kind: 'budget', description: 'Distribuye el ingreso neto entre necesidades, deseos y ahorro.' }),
    '70-20-10': Object.freeze({ id: '70-20-10', name: '70/20/10', kind: 'budget', description: 'Distribuye el ingreso neto entre gastos, ahorro y otras prioridades.' }),
    '52-weeks': Object.freeze({ id: '52-weeks', name: 'Reto de 52 semanas', kind: 'challenge', description: 'Plan progresivo, inverso o fijo de aportaciones semanales.' }),
    'goal-based': Object.freeze({ id: 'goal-based', name: 'Ahorro por metas', kind: 'goal', description: 'Calcula aportaciones necesarias para alcanzar un objetivo.' })
  });

  function amount(value, name) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) throw new RangeError((name || 'El monto') + ' debe ser un número válido mayor o igual a cero.');
    return number;
  }

  function positive(value, name) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) throw new RangeError((name || 'El monto') + ' debe ser un número válido mayor que cero.');
    return number;
  }

  function integer(value, name, min) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < (min ?? 1)) throw new RangeError((name || 'El valor') + ' debe ser un entero válido.');
    return number;
  }

  function money(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function percentages(input, defaults) {
    const values = input || defaults;
    const keys = Object.keys(defaults);
    const result = {};
    let total = 0;
    keys.forEach(key => {
      const value = Number(values[key]);
      if (!Number.isFinite(value) || value < 0 || value > 100) throw new RangeError('Cada porcentaje debe estar entre 0 y 100.');
      result[key] = value;
      total += value;
    });
    if (Math.abs(total - 100) > 0.000001) throw new RangeError('Los porcentajes deben sumar exactamente 100%.');
    return result;
  }

  function budget(methodId, netIncome, customPercentages) {
    const income = amount(netIncome, 'El ingreso neto');
    let defaults, labels;
    if (methodId === '50-30-20') {
      defaults = { needs: 50, wants: 30, savings: 20 };
      labels = { needs: 'Necesidades', wants: 'Deseos', savings: 'Ahorro y objetivos financieros' };
    } else if (methodId === '70-20-10') {
      defaults = { expenses: 70, savings: 20, priorities: 10 };
      labels = { expenses: 'Gastos cotidianos', savings: 'Ahorro', priorities: 'Deudas adicionales u otros objetivos' };
    } else {
      throw new RangeError('Método de distribución desconocido.');
    }
    const pct = percentages(customPercentages, defaults);
    const allocations = {};
    Object.keys(defaults).forEach(key => {
      allocations[key] = { label: labels[key], percentage: pct[key], amount: money(income * pct[key] / 100) };
    });
    const roundedTotal = money(Object.values(allocations).reduce((sum, item) => sum + item.amount, 0));
    const difference = money(income - roundedTotal);
    if (difference !== 0) {
      const lastKey = Object.keys(allocations).at(-1);
      allocations[lastKey].amount = money(allocations[lastKey].amount + difference);
    }
    return { methodId, netIncome: money(income), allocations, total: money(income) };
  }

  function challenge(options) {
    const config = options || {};
    const week = integer(config.week, 'La semana', 1);
    if (week > 52) throw new RangeError('La semana debe estar entre 1 y 52.');
    const mode = config.mode || 'ascending';
    if (!['ascending', 'descending', 'fixed'].includes(mode)) throw new RangeError('Selecciona una modalidad válida.');
    let contribution, total;
    if (mode === 'fixed') {
      const fixed = positive(config.fixedAmount, 'El aporte fijo');
      contribution = fixed;
      total = money(fixed * 52);
    } else {
      const initial = positive(config.initialAmount ?? 1, 'El aporte inicial');
      const increment = amount(config.increment ?? 1, 'El incremento');
      contribution = mode === 'ascending'
        ? initial + increment * (week - 1)
        : initial + increment * (52 - week);
      total = money(52 * initial + increment * (52 * 51 / 2));
    }
    return {
      methodId: '52-weeks',
      mode,
      week,
      weeklyContribution: money(contribution),
      plannedTotal: total,
      completedWeeks: (() => { const completed = integer(config.completedWeeks ?? 0, 'Las semanas completadas', 0); if (completed > 52) throw new RangeError('Las semanas completadas no pueden superar 52.'); return completed; })(),
      note: 'El aporte calculado es una planificación; solo los movimientos registrados cuentan como ahorro realizado.'
    };
  }

  function goalPlan(options) {
    const config = options || {};
    const target = positive(config.target, 'El monto objetivo');
    const saved = amount(config.saved ?? 0, 'El ahorro acumulado');
    const remaining = money(Math.max(0, target - saved));
    const periods = integer(config.periodsRemaining ?? (remaining === 0 ? 0 : undefined), 'Los períodos restantes', remaining === 0 ? 0 : 1);
    const frequency = config.frequency || 'monthly';
    if (!['weekly', 'biweekly', 'monthly'].includes(frequency)) throw new RangeError('La frecuencia debe ser semanal, quincenal o mensual.');
    const contribution = remaining === 0 ? 0 : money(remaining / periods);
    return {
      methodId: 'goal-based',
      target: money(target),
      saved: money(saved),
      remaining,
      periodsRemaining: periods,
      frequency,
      requiredContribution: contribution,
      projectedTotal: money(saved + contribution * periods),
      completed: remaining === 0,
      note: 'El cálculo no crea aportes ni modifica metas o movimientos existentes.'
    };
  }

  function getMethod(id) {
    return METHODS[id] || null;
  }

  return Object.freeze({ METHODS, getMethod, budget, challenge, goalPlan, money });
});
