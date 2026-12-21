(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MisFinanzasCoachDiagnostics = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const DAY = 86400000;
  const VALID_FREQUENCIES = ['semanal', 'mensual', 'irregular'];

  function finiteAmount(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + 'T00:00:00');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }

  function dateDiff(from, to) {
    return Math.max(0, Math.floor((new Date(to + 'T00:00:00').getTime() - new Date(from + 'T00:00:00').getTime()) / DAY));
  }

  function round(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function sum(items, predicate) {
    return round(items.filter(predicate).reduce((total, item) => total + finiteAmount(item.amount), 0));
  }

  function statusFor({ enough, coverageDays, count, thresholdDays, thresholdCount }) {
    if (enough) return 'sufficient';
    if (coverageDays > 0 || count > 0) return 'partial';
    return 'insufficient';
  }

  function confidence({ coverageDays, count, requiredDays, requiredCount, recurringEvidence }) {
    const coverage = Math.min(1, coverageDays / Math.max(1, requiredDays));
    const volume = Math.min(1, count / Math.max(1, requiredCount));
    const base = Math.round((coverage * 55 + volume * 45) * 100) / 100;
    return Math.min(100, Math.round(base + (recurringEvidence ? 10 : 0)));
  }

  function analyze(input) {
    const data = input || {};
    const now = validDate(data.today) ? data.today : new Date().toISOString().slice(0, 10);
    const tx = Array.isArray(data.transactions) ? data.transactions.filter(x => x && validDate(x.date)) : [];
    const recurring = Array.isArray(data.recurring) ? data.recurring.filter(Boolean) : [];
    const goals = Array.isArray(data.goals) ? data.goals.filter(Boolean) : [];
    const liabilities = Array.isArray(data.liabilities) ? data.liabilities.filter(Boolean) : [];
    const assets = Array.isArray(data.assets) ? data.assets.filter(Boolean) : [];
    const declared = VALID_FREQUENCIES.includes(data.incomeFrequency) ? data.incomeFrequency : 'irregular';
    const firstDate = tx.reduce((min, x) => !min || x.date < min ? x.date : min, null);
    const coverageDays = firstDate ? dateDiff(firstDate, now) + 1 : 0;
    const recentStart = new Date(new Date(now + 'T00:00:00').getTime() - 29 * DAY).toISOString().slice(0, 10);
    const recent = tx.filter(x => x.date >= recentStart && x.date <= now);
    const incomes = recent.filter(x => x.type === 'income');
    const incomeWindowStart = declared === 'irregular'
      ? new Date(new Date(now + 'T00:00:00').getTime() - 89 * DAY).toISOString().slice(0, 10)
      : recentStart;
    const incomeEvidenceTransactions = tx.filter(x => x.type === 'income' && x.date >= incomeWindowStart && x.date <= now);
    const expenses = recent.filter(x => x.type === 'expense');
    const savings = recent.filter(x => x.type === 'save');
    const recurringIncome = recurring.filter(x => x.type === 'income');
    const recurringExpense = recurring.filter(x => x.type === 'expense');
    const requiredDays = declared === 'semanal' ? 14 : declared === 'mensual' ? 30 : 60;
    const requiredIncomeCount = declared === 'semanal' ? 2 : declared === 'mensual' ? 2 : 3;
    const incomeEvidence = incomeEvidenceTransactions.length;
    const hasRecurringIncome = recurringIncome.length > 0;
    const incomeEnough = coverageDays >= requiredDays && (incomeEvidence >= requiredIncomeCount || hasRecurringIncome);
    const expenseEnough = coverageDays >= 14 && expenses.length >= 5;
    const coreEnough = incomeEnough && expenseEnough;
    const overallEnough = coreEnough && liabilities.length === 0;
    const expenseByCategory = {};
    expenses.forEach(x => {
      const key = String(x.category || 'Sin categoría');
      expenseByCategory[key] = (expenseByCategory[key] || 0) + finiteAmount(x.amount);
    });
    const categories = Object.entries(expenseByCategory)
      .map(([category, amount]) => ({ category, amount: round(amount) }))
      .sort((a, b) => b.amount - a.amount);
    const goalDetails = goals.map(goal => {
      const id = String(goal.id ?? '');
      const contributed = sum(tx, x => x.type === 'save' && String(x.goalId ?? '') === id);
      const used = sum(tx, x => x.type === 'expense' && String(x.fundingGoalId ?? '') === id);
      const balance = Math.max(0, round(contributed - used));
      const target = finiteAmount(goal.target);
      return {
        id,
        title: String(goal.title || 'Meta sin nombre'),
        target: round(target),
        contributed,
        used,
        balance,
        remaining: Math.max(0, round(target - balance)),
        progress: target > 0 ? Math.min(100, Math.round(balance / target * 100)) : null
      };
    });
    const liabilitiesKnown = liabilities.length === 0;
    const recurringFrequencyKnown = VALID_FREQUENCIES.includes(data.incomeFrequency);
    const dimensions = {
      income: {
        status: statusFor({ enough: incomeEnough, coverageDays, count: incomeEvidence }),
        confidence: confidence({ coverageDays, count: incomeEvidence, requiredDays, requiredCount: requiredIncomeCount, recurringEvidence: hasRecurringIncome }),
        coverageDays,
        recordedTransactions: incomeEvidence,
        recurringRules: recurringIncome.length,
        actualAmountLast30Days: sum(incomes, () => true),
        recurringAmountDeclared: round(recurringIncome.reduce((total, rule) => {
          const amount = finiteAmount(rule.amount);
          if (rule.frequency === 'weekly') return total + amount * 52 / 12;
          if (rule.frequency === 'monthly') return total + amount;
          return total;
        }, 0)),
        frequency: declared
      },
      expenses: {
        status: statusFor({ enough: expenseEnough, coverageDays, count: expenses.length }),
        confidence: confidence({ coverageDays, count: expenses.length, requiredDays: 14, requiredCount: 5, recurringEvidence: recurringExpense.length > 0 }),
        coverageDays,
        recordedTransactions: expenses.length,
        actualAmountLast30Days: sum(expenses, () => true),
        recurringRules: recurringExpense.length,
        categories
      },
      debts: {
        status: liabilities.length ? 'partial' : 'insufficient',
        confidence: 0,
        registeredItems: liabilities.length,
        paymentDetailsKnown: false,
        note: liabilities.length
          ? 'Hay obligaciones registradas, pero el diagnóstico no interpreta cuotas, intereses ni vencimientos sin campos verificados.'
          : 'No hay obligaciones registradas; esto no demuestra que la persona no tenga deudas.'
      },
      goals: {
        status: goals.length ? 'sufficient' : 'insufficient',
        confidence: goals.length ? 100 : 0,
        registeredItems: goals.length,
        details: goalDetails
      },
      cashflow: {
        status: overallEnough ? 'sufficient' : 'partial',
        confidence: Math.round((confidence({ coverageDays, count: incomeEvidence, requiredDays, requiredCount: requiredIncomeCount, recurringEvidence: hasRecurringIncome }) +
          confidence({ coverageDays, count: expenses.length, requiredDays: 14, requiredCount: 5, recurringEvidence: recurringExpense.length > 0 })) / 2),
        actualIncomeLast30Days: sum(incomes, () => true),
        actualExpensesLast30Days: sum(expenses, () => true),
        actualSavingsLast30Days: sum(savings, () => true),
        netRecordedBeforeSavings: round(sum(incomes, () => true) - sum(expenses, () => true))
      }
    };
    const missing = [];
    if (!incomeEnough) missing.push('más historial de ingresos o una fuente recurrente confirmada');
    if (!expenseEnough) missing.push('más registros de gastos distribuidos en el tiempo');
    if (liabilities.length) missing.push('cuotas, intereses y vencimientos de las obligaciones para evaluar deudas');
    return {
      version: 1,
      generatedFor: now,
      overall: coreEnough && liabilities.length ? 'partial' : (coreEnough ? 'sufficient' : (incomeEvidence || expenses.length || goals.length ? 'partial' : 'insufficient')),
      canEstimateSavingsCapacity: overallEnough,
      frequency: declared,
      dimensions,
      missingInformation: missing,
      caveats: [
        'Los movimientos registrados no garantizan que el historial esté completo.',
        'Los ingresos recurrentes previstos se muestran por separado y no se suman al dinero disponible.',
        'No se modifican ni guardan movimientos, perfiles, metas, activos ni obligaciones.'
      ],
      counts: {
        transactionsAnalyzed: tx.length,
        transactionsLast30Days: recent.length,
        recurringRules: recurring.length,
        goals: goals.length,
        liabilities: liabilities.length,
        assets: assets.length
      }
    };
  }

  return Object.freeze({ analyze });
});
