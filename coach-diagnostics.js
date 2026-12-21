(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MisFinanzasCoachDiagnostics = api;
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  // Date calculations use UTC calendar days to keep diagnostic windows deterministic.
  const DAY = 86400000;
  const VALID_FREQUENCIES = ['semanal', 'mensual', 'irregular'];

  function finiteAmount(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split('-').map(Number);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return d.getUTCFullYear() === parts[0] &&
      d.getUTCMonth() === parts[1] - 1 &&
      d.getUTCDate() === parts[2];
  }

  function utcDay(value) {
    const parts = value.split('-').map(Number);
    return Date.UTC(parts[0], parts[1] - 1, parts[2]);
  }

  function dateDiff(from, to) {
    return Math.max(0, Math.floor((utcDay(to) - utcDay(from)) / DAY));
  }

  function addDays(date, days) {
    return new Date(utcDay(date) + days * DAY).toISOString().slice(0, 10);
  }

  function round(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function sum(items, predicate) {
    return round(items.filter(predicate).reduce((total, item) => total + finiteAmount(item.amount), 0));
  }

  function confidence({ coverageDays, count, requiredDays, requiredCount, recurringEvidence }) {
    const coverage = Math.min(1, coverageDays / Math.max(1, requiredDays));
    const volume = Math.min(1, count / Math.max(1, requiredCount));
    const base = Math.round((coverage * 55 + volume * 45) * 100) / 100;
    return Math.min(100, Math.round(base + (recurringEvidence ? 5 : 0)));
  }

  function evidenceSpan(items, today) {
    if (!items.length) return 0;
    const first = items.reduce((min, item) => item.date < min ? item.date : min, today);
    return dateDiff(first, today) + 1;
  }

  function analyze(input) {
    const data = input || {};
    const now = validDate(data.today) ? data.today : new Date().toISOString().slice(0, 10);
    // Only valid, already-dated movements are evidence. Future-dated records never count as received or spent.
    const tx = Array.isArray(data.transactions)
      ? data.transactions.filter(x => x && validDate(x.date) && x.date <= now)
      : [];
    const recurring = Array.isArray(data.recurring) ? data.recurring.filter(Boolean) : [];
    const goals = Array.isArray(data.goals) ? data.goals.filter(Boolean) : [];
    const liabilities = Array.isArray(data.liabilities) ? data.liabilities.filter(Boolean) : [];
    const assets = Array.isArray(data.assets) ? data.assets.filter(Boolean) : [];
    const declared = VALID_FREQUENCIES.includes(data.incomeFrequency) ? data.incomeFrequency : 'irregular';

    const incomeWindowDays = declared === 'semanal' ? 30 : declared === 'mensual' ? 90 : 90;
    const incomeRequiredSpan = declared === 'semanal' ? 7 : declared === 'mensual' ? 30 : 60;
    const incomeRequiredCount = declared === 'semanal' ? 2 : declared === 'mensual' ? 2 : 3;
    const incomeStart = addDays(now, -(incomeWindowDays - 1));
    const incomeEvidenceTransactions = tx.filter(x =>
      x.type === 'income' && x.date >= incomeStart && x.date <= now
    );
    const incomeCoverageDays = evidenceSpan(incomeEvidenceTransactions, now);
    const recurringIncome = recurring.filter(x => x.type === 'income');
    const recurringExpense = recurring.filter(x => x.type === 'expense');
    const incomeEnough = incomeEvidenceTransactions.length >= incomeRequiredCount &&
      incomeCoverageDays >= incomeRequiredSpan;

    const expenseStart = addDays(now, -29);
    const expenses = tx.filter(x => x.type === 'expense' && x.date >= expenseStart && x.date <= now);
    const expenseCoverageDays = evidenceSpan(expenses, now);
    const expenseEnough = expenses.length >= 5 && expenseCoverageDays >= 14;

    const savings = tx.filter(x => x.type === 'save' && x.date >= expenseStart && x.date <= now);
    const coreEnough = incomeEnough && expenseEnough;

    // The app currently has no explicit debt-declaration flow. Absence of entries must remain unknown.
    const debtStatus = liabilities.length > 0
      ? data.debtStatus === 'known' ? 'known' : 'incomplete'
      : data.debtStatus === 'none' ? 'none' : data.debtStatus === 'known' ? 'known' : 'unknown';
    const debtDetailsComplete = debtStatus === 'none' ||
      (debtStatus === 'known' && liabilities.length > 0 && liabilities.every(item =>
        Number.isFinite(Number(item.monthlyPayment)) &&
        Number(item.monthlyPayment) >= 0 &&
        Number.isFinite(Number(item.interestRate)) &&
        Number(item.interestRate) >= 0 &&
        validDate(item.dueDate)
      ));
    const canEstimateSavingsCapacity = coreEnough && debtDetailsComplete;

    const expenseByCategory = Object.create(null);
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

    const actualIncomeLast30Days = sum(tx.filter(x => x.type === 'income' && x.date >= expenseStart), () => true);
    const actualAmountLast30Days = actualIncomeLast30Days;
    const actualExpensesLast30Days = sum(expenses, () => true);
    const actualSavingsLast30Days = sum(savings, () => true);
    const registeredDebtBalance = sum(liabilities, () => true);
    const registeredAssetValue = sum(assets, () => true);

    const dimensions = {
      income: {
        status: incomeEnough ? 'sufficient' : incomeEvidenceTransactions.length ? 'partial' : 'insufficient',
        confidence: confidence({
          coverageDays: incomeCoverageDays,
          count: incomeEvidenceTransactions.length,
          requiredDays: incomeRequiredSpan,
          requiredCount: incomeRequiredCount,
          recurringEvidence: recurringIncome.length > 0
        }),
        coverageDays: incomeCoverageDays,
        observationWindowDays: incomeWindowDays,
        recordedTransactions: incomeEvidenceTransactions.length,
        recurringRules: recurringIncome.length,
        actualAmountLast30Days,
        recurringAmountDeclared: round(recurringIncome.reduce((total, rule) => {
          const amount = finiteAmount(rule.amount);
          if (rule.frequency === 'weekly') return total + amount * 52 / 12;
          if (rule.frequency === 'monthly') return total + amount;
          return total;
        }, 0)),
        frequency: declared,
        note: 'Las reglas recurrentes son previsiones; no sustituyen ingresos efectivamente registrados.'
      },
      expenses: {
        status: expenseEnough ? 'sufficient' : expenses.length ? 'partial' : 'insufficient',
        confidence: confidence({
          coverageDays: expenseCoverageDays,
          count: expenses.length,
          requiredDays: 14,
          requiredCount: 5,
          recurringEvidence: recurringExpense.length > 0
        }),
        coverageDays: expenseCoverageDays,
        observationWindowDays: 30,
        recordedTransactions: expenses.length,
        actualAmountLast30Days: actualExpensesLast30Days,
        recurringRules: recurringExpense.length,
        categories
      },
      debts: {
        status: debtStatus === 'none' || debtDetailsComplete ? 'sufficient' : debtStatus === 'incomplete' || debtStatus === 'known' ? 'partial' : 'insufficient',
        confidence: debtDetailsComplete ? 100 : 0,
        assessment: debtStatus,
        registeredItems: liabilities.length,
        registeredBalance: registeredDebtBalance,
        paymentDetailsKnown: debtDetailsComplete,
        note: debtStatus === 'none'
          ? 'La persona declaró que no tiene deudas.'
          : debtStatus === 'known'
            ? 'Las obligaciones registradas incluyen cuota, interés y vencimiento.'
            : liabilities.length
              ? 'Hay obligaciones registradas, pero faltan datos verificados de cuota, interés o vencimiento.'
              : 'No hay obligaciones registradas y tampoco una declaración que confirme que no existen deudas.'
      },
      goals: {
        status: goals.length ? 'sufficient' : 'insufficient',
        confidence: goals.length ? 100 : 0,
        registeredItems: goals.length,
        details: goalDetails
      },
      assets: {
        status: assets.length ? 'sufficient' : 'insufficient',
        confidence: assets.length ? 100 : 0,
        registeredItems: assets.length,
        registeredValue: registeredAssetValue,
        note: 'Valor declarado de activos; no se interpreta como efectivo disponible.'
      },
      cashflow: {
        status: coreEnough ? 'sufficient' : incomeEvidenceTransactions.length || expenses.length ? 'partial' : 'insufficient',
        confidence: Math.round((
          confidence({
            coverageDays: incomeCoverageDays,
            count: incomeEvidenceTransactions.length,
            requiredDays: incomeRequiredSpan,
            requiredCount: incomeRequiredCount,
            recurringEvidence: recurringIncome.length > 0
          }) +
          confidence({
            coverageDays: expenseCoverageDays,
            count: expenses.length,
            requiredDays: 14,
            requiredCount: 5,
            recurringEvidence: recurringExpense.length > 0
          })
        ) / 2),
        actualIncomeLast30Days,
        actualExpensesLast30Days,
        actualSavingsLast30Days,
        netRecordedBeforeSavings: round(actualIncomeLast30Days - actualExpensesLast30Days)
      }
    };

    const missing = [];
    if (!incomeEnough) missing.push('más ciclos de ingresos efectivamente recibidos y registrados');
    if (!expenseEnough) missing.push('más registros de gastos distribuidos durante al menos 14 días');
    if (!debtDetailsComplete) missing.push('confirmar si existen deudas y, si existen, registrar cuotas, intereses y vencimientos');

    return {
      version: 2,
      generatedFor: now,
      overall: canEstimateSavingsCapacity ? 'sufficient' : coreEnough ? 'partial' :
        (incomeEvidenceTransactions.length || expenses.length || goals.length ? 'partial' : 'insufficient'),
      canRecommendMethod: coreEnough,
      canEstimateSavingsCapacity,
      frequency: declared,
      dimensions,
      missingInformation: missing,
      caveats: [
        'Los movimientos registrados no garantizan que el historial esté completo.',
        'Los ingresos recurrentes previstos se muestran por separado y no se suman al dinero disponible.',
        'La ausencia de deudas registradas no demuestra que la persona no tenga deudas.',
        'Los activos declarados no se consideran dinero líquido disponible.',
        'El diagnóstico es descriptivo y no modifica ni guarda movimientos, perfiles, metas, activos u obligaciones.'
      ],
      counts: {
        transactionsAnalyzed: tx.length,
        transactionsLast30Days: tx.filter(x => x.date >= expenseStart).length,
        recurringRules: recurring.length,
        goals: goals.length,
        liabilities: liabilities.length,
        assets: assets.length
      }
    };
  }

  return Object.freeze({ analyze });
});
