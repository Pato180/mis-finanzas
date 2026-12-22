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

  function hasNonNegativeNumber(value) {
    return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '') &&
      Number.isFinite(Number(value)) && Number(value) >= 0;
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

  function evidenceSpan(items) {
    if (!items.length) return 0;
    const first = items.reduce((min, item) => item.date < min ? item.date : min, items[0].date);
    const last = items.reduce((max, item) => item.date > max ? item.date : max, items[0].date);
    return dateDiff(first, last) + 1;
  }

  function daysSinceLatest(items, today) {
    if (!items.length) return Infinity;
    const latest = items.reduce((max, item) => item.date > max ? item.date : max, items[0].date);
    return dateDiff(latest, today);
  }

  function estimateEssentialMonthlyExpenses(transactions, today) {
    const now = validDate(today) ? today : new Date().toISOString().slice(0, 10);
    const start = addDays(now, -89);
    const allExpenses = (Array.isArray(transactions) ? transactions : []).filter(item =>
      item && item.type === 'expense' && validDate(item.date) && item.date >= start && item.date <= now
    );
    const essentialCategories = new Set([
      'vivienda', 'alimentacion', 'transporte', 'servicios', 'salud',
      'educacion', 'trabajo', 'familia y hogar', 'mascotas', 'seguros'
    ]);
    const discretionarySubcategories = [
      'restaurantes', 'cafeterias', 'snacks', 'delivery', 'comida preparada',
      'pasajes / viajes', 'transporte en viaje', 'regalos', 'cursos recreativos'
    ];
    const included = allExpenses.filter(item => {
      const category = String(item.category || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const subcategory = String(item.subcategory || item.sub || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const essential = essentialCategories.has(category) ||
        (category === 'ropa y cuidado personal' && subcategory === 'productos de higiene');
      if (!essential) return false;
      if (discretionarySubcategories.some(term => subcategory.includes(term))) return false;
      return true;
    });
    const firstDate = allExpenses.reduce((min, item) => item.date < min ? item.date : min, now);
    const observedDays = allExpenses.length ? Math.min(90, dateDiff(firstDate, now) + 1) : 0;
    const total = round(included.reduce((sum, item) => sum + finiteAmount(item.amount), 0));
    const sufficient = allExpenses.length >= 5 && observedDays >= 14 && included.length > 0;
    const monthlyAmount = sufficient ? round(total / (observedDays / (365.2425 / 12))) : null;
    const byCategory = Object.create(null);
    included.forEach(item => {
      const category = String(item.category || 'Sin categoría');
      byCategory[category] = (byCategory[category] || 0) + finiteAmount(item.amount);
    });
    return {
      monthlyAmount,
      totalObserved: total,
      observedDays,
      transactionCount: included.length,
      sufficient,
      categories: Object.entries(byCategory)
        .map(([category, amount]) => ({ category, amount: round(amount) }))
        .sort((a, b) => b.amount - a.amount),
      note: 'Estimación de categorías habitualmente esenciales en los últimos 90 días. Es editable y no sustituye la confirmación de la persona.'
    };
  }

  function analyze(input) {
    const data = input || {};
    const now = validDate(data.today) ? data.today : new Date().toISOString().slice(0, 10);
    const tx = Array.isArray(data.transactions)
      ? data.transactions.filter(x => x && validDate(x.date) && x.date <= now)
      : [];
    const recurring = Array.isArray(data.recurring) ? data.recurring.filter(Boolean) : [];
    const goals = Array.isArray(data.goals) ? data.goals.filter(Boolean) : [];
    const liabilities = Array.isArray(data.liabilities) ? data.liabilities.filter(Boolean) : [];
    const assets = Array.isArray(data.assets) ? data.assets.filter(Boolean) : [];
    const budgets = Array.isArray(data.budgets) ? data.budgets.filter(Boolean) : [];
    const profileAnswers = data.profileAnswers && typeof data.profileAnswers === 'object' && !Array.isArray(data.profileAnswers)
      ? data.profileAnswers : {};
    const answerNumber = key => hasNonNegativeNumber(profileAnswers[key]) ? Number(profileAnswers[key]) : null;
    const declared = VALID_FREQUENCIES.includes(data.incomeFrequency) ? data.incomeFrequency : 'irregular';

    const incomeWindowDays = declared === 'semanal' ? 30 : 90;
    const incomeRequiredSpan = declared === 'semanal' ? 7 : declared === 'mensual' ? 30 : 60;
    const incomeRequiredCount = declared === 'irregular' ? 3 : 2;
    const incomeStart = addDays(now, -(incomeWindowDays - 1));
    const incomeEvidenceTransactions = tx.filter(x =>
      x.type === 'income' && x.date >= incomeStart && x.date <= now
    );
    const incomeCoverageDays = evidenceSpan(incomeEvidenceTransactions);
    const incomeObservedMonths = new Set(incomeEvidenceTransactions.map(item => item.date.slice(0, 7)));
    const incomeRecentDays = daysSinceLatest(incomeEvidenceTransactions, now);
    const incomeFreshnessLimit = declared === 'semanal' ? 14 : declared === 'mensual' ? 45 : 60;
    const recurringIncome = recurring.filter(x => x.type === 'income');
    const recurringExpense = recurring.filter(x => x.type === 'expense');
    // Para ingresos mensuales, la evidencia debe cubrir al menos dos meses distintos.
    // Varias fuentes o pagos dentro del mismo mes se suman; no deben confundirse con meses independientes.
    const incomeSpanEnough = declared === 'mensual'
      ? incomeObservedMonths.size >= 2
      : incomeCoverageDays >= incomeRequiredSpan;
    const incomeEnough = incomeEvidenceTransactions.length >= incomeRequiredCount &&
      incomeSpanEnough && incomeRecentDays <= incomeFreshnessLimit;

    const expenseStart = addDays(now, -29);
    const expenses = tx.filter(x => x.type === 'expense' && x.date >= expenseStart && x.date <= now);
    const expenseCoverageDays = evidenceSpan(expenses);
    const expenseRecentDays = daysSinceLatest(expenses, now);
    const expenseEnough = expenses.length >= 5 && expenseCoverageDays >= 14 && expenseRecentDays <= 14;
    const expenseCapacityEnough = expenseEnough && expenseCoverageDays >= 30 && expenseRecentDays <= 7;
    const savings = tx.filter(x => x.type === 'save' && x.date >= expenseStart && x.date <= now);
    const coreEnough = incomeEnough && expenseEnough;

    // Existing liabilities always take precedence over a contradictory "no debts" declaration.
    const declaredDebtStatus = profileAnswers.debtStatus || data.debtStatus;
    let debtAssessment;
    if (liabilities.length) debtAssessment = declaredDebtStatus === 'known' ? 'known' : 'incomplete';
    else if (declaredDebtStatus === 'none') debtAssessment = 'none';
    else if (declaredDebtStatus === 'known') debtAssessment = 'known';
    else debtAssessment = 'unknown';

    const debtDeclarationKnown = debtAssessment === 'none' ||
      (debtAssessment === 'known' && liabilities.length > 0);
    const debtPaymentDetailsComplete = debtAssessment === 'none' ||
      (debtAssessment === 'known' && liabilities.length > 0 &&
        liabilities.every(item => hasNonNegativeNumber(item.monthlyPayment)));
    const debtDetailsComplete = debtAssessment === 'none' ||
      (debtAssessment === 'known' && liabilities.length > 0 &&
        liabilities.every(item =>
          hasNonNegativeNumber(item.monthlyPayment) &&
          hasNonNegativeNumber(item.interestRate) &&
          validDate(item.dueDate)
        ));
    const debtCashflowKnown = debtDeclarationKnown && debtPaymentDetailsComplete;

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
      const primary = id && id === String(profileAnswers.primaryGoalId || '');
      const contributed = sum(tx, x => x.type === 'save' && String(x.goalId ?? '') === id);
      const used = sum(tx, x => x.type === 'expense' && String(x.fundingGoalId ?? '') === id);
      const balance = Math.max(0, round(contributed - used));
      const target = finiteAmount(goal.target);
      const externalSavings = primary ? answerNumber('goalExternalSavings') : null;
      const totalProgress = balance + (externalSavings || 0);
      return {
        id,
        title: String(goal.title || 'Meta sin nombre'),
        target: round(target),
        contributed,
        used,
        balance,
        externalSavings,
        remaining: Math.max(0, round(target - balance)),
        planningRemaining: Math.max(0, round(target - totalProgress)),
        progress: target > 0 ? Math.min(100, Math.round(balance / target * 100)) : null,
        planningProgress: target > 0 ? Math.min(100, Math.round(totalProgress / target * 100)) : null,
        isPrimary: primary,
        priority: primary ? String(profileAnswers.goalPriority || '') : String(goal.coachPriority || ''),
        deadline: primary ? String(profileAnswers.goalDeadline || '') : String(goal.coachDeadline || ''),
        goalType: primary ? String(profileAnswers.goalType || '') : String(goal.coachType || '')
      };
    });

    const actualIncomeLast30Days = sum(tx.filter(x => x.type === 'income' && x.date >= expenseStart), () => true);
    const actualExpensesLast30Days = sum(expenses, () => true);
    const actualSavingsLast30Days = sum(savings, () => true);
    const incomeInObservationWindow = sum(incomeEvidenceTransactions, () => true);
    const monthlyIncomeTotals = Object.create(null);
    incomeEvidenceTransactions.forEach(item => {
      const month = item.date.slice(0, 7);
      monthlyIncomeTotals[month] = (monthlyIncomeTotals[month] || 0) + finiteAmount(item.amount);
    });
    const observedMonthlyIncomeTotals = Object.values(monthlyIncomeTotals);
    const estimatedMonthlyIncome = declared === 'mensual'
      ? round(observedMonthlyIncomeTotals.reduce((total, amount) => total + amount, 0) /
        Math.max(1, observedMonthlyIncomeTotals.length))
      : declared === 'semanal'
        ? round(actualIncomeLast30Days)
        : round(incomeInObservationWindow / 3);
    const registeredDebtBalance = sum(liabilities, () => true);
    const registeredAssetValue = sum(assets, () => true);
    const monthlyDebtPayments = debtPaymentDetailsComplete && debtAssessment !== 'none'
      ? round(liabilities.reduce((total, item) => total + Number(item.monthlyPayment), 0))
      : debtAssessment === 'none' ? 0 : null;
    const minimumIncomePerPeriod = answerNumber('usualMinimumIncome');
    const minimumMonthlyIncome = minimumIncomePerPeriod === null ? null :
      declared === 'semanal' ? round(minimumIncomePerPeriod * 52 / 12) :
        declared === 'mensual' ? minimumIncomePerPeriod : null;
    const variableIncome = ['variable', 'seasonal'].includes(profileAnswers.incomeStability);
    const planningMonthlyIncome = incomeEnough
      ? variableIncome && minimumMonthlyIncome !== null
        ? Math.min(estimatedMonthlyIncome, minimumMonthlyIncome)
        : estimatedMonthlyIncome
      : null;
    const declaredEssentialExpenses = answerNumber('essentialMonthlyExpenses');
    const planningMonthlyExpenses = declaredEssentialExpenses === null
      ? actualExpensesLast30Days
      : Math.max(actualExpensesLast30Days, declaredEssentialExpenses);
    // Solo los egresos programados de tipo "una vez" se reservan como compromisos próximos.
    // Las reglas recurrentes se gestionan en el flujo normal de gastos fijos.
    const upcomingOneTimeExpenses = recurringExpense.filter(rule =>
      rule.frequency === 'once' && validDate(rule.start) && rule.start >= now &&
      rule.start <= addDays(now, 30) && !rule.last &&
      !tx.some(item => String(item.rid || '') === String(rule.id) && item.date === rule.start)
    );
    const upcomingExpenseReserve = round(upcomingOneTimeExpenses.reduce((total, rule) =>
      total + finiteAmount(rule.amount), 0));
    const emergencyFundBalance = answerNumber('emergencyFundBalance');
    const emergencyTargetMonths = Number(profileAnswers.emergencyFundTargetMonths) > 0
      ? Number(profileAnswers.emergencyFundTargetMonths) : null;
    const essentialExpenseBase = declaredEssentialExpenses === null ? actualExpensesLast30Days : declaredEssentialExpenses;
    const emergencyCoverageMonths = emergencyFundBalance !== null && essentialExpenseBase > 0
      ? round(emergencyFundBalance / essentialExpenseBase) : null;
    const emergencyTargetAmount = emergencyTargetMonths !== null && essentialExpenseBase > 0
      ? round(emergencyTargetMonths * essentialExpenseBase) : null;
    const emergencyFundGap = emergencyTargetAmount !== null && emergencyFundBalance !== null
      ? round(Math.max(0, emergencyTargetAmount - emergencyFundBalance)) : null;

    const canRecommendMethod = coreEnough && debtCashflowKnown;
    const canEstimateSavingsCapacity = incomeEnough && expenseCapacityEnough && debtCashflowKnown;
    const monthlySurplusBeforeSavings = canEstimateSavingsCapacity
      ? round(planningMonthlyIncome - planningMonthlyExpenses - monthlyDebtPayments)
      : null;
    const estimatedMonthlySavingsCapacity = canEstimateSavingsCapacity
      ? Math.max(0, round(monthlySurplusBeforeSavings - actualSavingsLast30Days - upcomingExpenseReserve))
      : null;
    const monthlyShortfallAfterSavings = canEstimateSavingsCapacity
      ? Math.max(0, round(actualSavingsLast30Days + upcomingExpenseReserve - monthlySurplusBeforeSavings))
      : null;

    const todayDate = new Date(utcDay(now));
    const weekStartDate = new Date(utcDay(now) - ((todayDate.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
    const budgetDetails = budgets.map(budget => {
      const frequency = budget.frequency === 'weekly' ? 'weekly' : 'monthly';
      const start = frequency === 'weekly' ? weekStartDate : now.slice(0, 8) + '01';
      const limit = finiteAmount(budget.amount ?? budget.limit);
      const spent = sum(tx, item => item.type === 'expense' && item.category === budget.category && item.date >= start);
      return {
        category: String(budget.category || 'Sin categoría'),
        frequency,
        limit: round(limit),
        spent,
        remaining: round(Math.max(0, limit - spent)),
        usagePercent: limit > 0 ? round(spent / limit * 100) : null,
        status: limit > 0 && spent > limit ? 'over' : limit > 0 && spent >= limit ? 'full' : limit > 0 && spent >= limit * 0.8 ? 'warning' : 'ok'
      };
    });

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
        daysSinceLastRecord: Number.isFinite(incomeRecentDays) ? incomeRecentDays : null,
        observationWindowDays: incomeWindowDays,
        recordedTransactions: incomeEvidenceTransactions.length,
        recurringRules: recurringIncome.length,
        actualAmountLast30Days: actualIncomeLast30Days,
        observedAmountInWindow: incomeInObservationWindow,
        estimatedMonthlyAmount: incomeEnough ? estimatedMonthlyIncome : null,
        recurringAmountDeclared: round(recurringIncome.reduce((total, rule) => {
          const amount = finiteAmount(rule.amount);
          if (rule.frequency === 'weekly') return total + amount * 52 / 12;
          if (rule.frequency === 'monthly') return total + amount;
          return total;
        }, 0)),
        frequency: declared,
        stability: String(profileAnswers.incomeStability || 'unknown'),
        declaredMinimumPerPeriod: minimumIncomePerPeriod,
        conservativeMonthlyIncome: minimumMonthlyIncome,
        planningMonthlyAmount: planningMonthlyIncome,
        note: 'Las reglas recurrentes son previsiones; no sustituyen ingresos efectivamente registrados. Si se declaró variabilidad, la planificación usa el ingreso mínimo declarado cuando es comparable.'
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
        daysSinceLastRecord: Number.isFinite(expenseRecentDays) ? expenseRecentDays : null,
        observationWindowDays: 30,
        recordedTransactions: expenses.length,
        actualAmountLast30Days: actualExpensesLast30Days,
        capacityEvidenceSufficient: expenseCapacityEnough,
        recurringRules: recurringExpense.length,
        declaredEssentialMonthly: declaredEssentialExpenses,
        planningMonthlyAmount: planningMonthlyExpenses,
        upcomingExpense: {
          scheduledCount: upcomingOneTimeExpenses.length,
          scheduledItems: upcomingOneTimeExpenses.map(rule => ({
            description: String(rule.description || 'Egreso programado'),
            amount: round(finiteAmount(rule.amount)),
            date: rule.start
          })),
          reserveWithin30Days: upcomingExpenseReserve
        },
        categories
      },
      debts: {
        status: debtDetailsComplete ? 'sufficient' :
          debtAssessment === 'unknown' || debtAssessment === 'incomplete' ? 'insufficient' : 'partial',
        confidence: debtDetailsComplete ? 100 : debtPaymentDetailsComplete ? 65 : 0,
        assessment: debtAssessment,
        registeredItems: liabilities.length,
        registeredBalance: registeredDebtBalance,
        declarationKnown: debtDeclarationKnown,
        paymentDetailsKnown: debtPaymentDetailsComplete,
        detailsComplete: debtDetailsComplete,
        monthlyPayments: monthlyDebtPayments,
        reportedPaymentStatus: String(profileAnswers.debtPaymentStatus || 'unknown'),
        declaredTotalBalance: answerNumber('debtTotalBalance'),
        declaredMonthlyPayment: answerNumber('debtMonthlyPayment'),
        note: debtAssessment === 'none'
          ? 'La persona declaró que no tiene deudas.'
          : debtAssessment === 'known' && !liabilities.length
            ? 'La persona declaró que tiene deudas, pero todavía no registró ninguna obligación.'
            : debtDetailsComplete
              ? 'Las obligaciones registradas incluyen cuota, interés y vencimiento.'
              : liabilities.length
                ? 'Hay obligaciones registradas; se deben completar los datos que falten. Los datos desconocidos no se consideran cero.'
                : 'No hay obligaciones registradas y tampoco una declaración que confirme que no existen deudas.'
      },
      goals: {
        status: goals.length ? 'sufficient' : 'insufficient',
        confidence: goals.length ? 100 : 0,
        registeredItems: goals.length,
        details: goalDetails,
        primaryGoalId: String(profileAnswers.primaryGoalId || ''),
        primaryGoalPriority: String(profileAnswers.goalPriority || ''),
        primaryGoalDeadline: String(profileAnswers.goalDeadline || ''),
        primaryGoalType: String(profileAnswers.goalType || ''),
        externalSavingsDeclared: answerNumber('goalExternalSavings')
      },
      emergencyFund: {
        status: String(profileAnswers.hasEmergencyFund || data.hasEmergencyFund || 'unknown'),
        balance: emergencyFundBalance,
        targetMonths: emergencyTargetMonths,
        coverageMonths: emergencyCoverageMonths,
        targetAmount: emergencyTargetAmount,
        gapToTarget: emergencyFundGap,
        immediatelyAvailable: String(profileAnswers.emergencyFundAvailable || 'unknown'),
        note: 'El fondo de emergencia declarado se mantiene separado de las metas y de los activos registrados.'
      },
      liquidity: {
        externalCash: profileAnswers.hasExternalCash === 'no' ? null : answerNumber('externalCash'),
        committedMoney: profileAnswers.hasExternalCash === 'no' ? null : answerNumber('committedMoney'),
        availableCash: profileAnswers.hasExternalCash === 'no' ? null : answerNumber('availableCash'),
        illiquidAssets: String(profileAnswers.illiquidAssetsValue || 'unknown'),
        registeredAssetValue,
        note: 'El efectivo externo y los bienes declarados no se suman al saldo de la aplicación ni a la capacidad mensual observada.'
      },
      behavior: {
        spendingControl: String(profileAnswers.spendingControl || 'unknown'),
        impulseFrequency: String(profileAnswers.impulseFrequency || 'unknown'),
        savingsConsistency: String(profileAnswers.savingsConsistency || 'unknown'),
        goalWithdrawals: String(profileAnswers.goalWithdrawals || 'unknown')
      },
      budgets: {
        status: budgetDetails.length ? 'registered' : 'unregistered',
        registeredItems: budgetDetails.length,
        details: budgetDetails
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
        planningMonthlyIncome,
        planningMonthlyExpenses,
        upcomingExpenseReserve,
        netRecordedBeforeSavings: round(actualIncomeLast30Days - actualExpensesLast30Days)
      }
    };

    const missing = [];
    if (!incomeEnough) missing.push(incomeEvidenceTransactions.length && incomeRecentDays > incomeFreshnessLimit
      ? 'registrar ingresos recientes acordes con la frecuencia declarada'
      : 'más ciclos de ingresos efectivamente recibidos y registrados');
    if (!expenseEnough) missing.push('más registros de gastos distribuidos durante al menos 14 días');
    else if (!expenseCapacityEnough) missing.push(expenseRecentDays > 7
      ? 'registrar gastos recientes para completar una ventana representativa de 30 días'
      : 'completar al menos 30 días de gastos distribuidos en el tiempo para estimar capacidad de ahorro');
    if (debtAssessment === 'unknown') missing.push('confirmar si existen deudas o declarar que no existen');
    if (debtAssessment === 'incomplete') missing.push('resolver la declaración de deudas: existen pasivos registrados, pero no están confirmados como obligaciones vigentes');
    if (debtAssessment === 'known' && !liabilities.length) missing.push('registrar al menos una obligación para la deuda declarada');
    if (liabilities.length && !debtPaymentDetailsComplete) missing.push('registrar la cuota mensual de cada deuda; los datos desconocidos no se interpretan como cero');
    if (liabilities.length) {
      if (liabilities.some(item => !hasNonNegativeNumber(item.interestRate))) missing.push('completar la tasa de interés anual de las deudas cuando esté disponible');
      if (liabilities.some(item => !validDate(item.dueDate))) missing.push('completar la fecha del próximo vencimiento de las deudas');
    }

    const overall = canEstimateSavingsCapacity ? 'sufficient' :
      (incomeEvidenceTransactions.length || expenses.length || goals.length || liabilities.length) ? 'partial' : 'insufficient';

    return {
      version: 3,
      generatedFor: now,
      overall,
      canRecommendMethod,
      canEstimateSavingsCapacity,
      capacity: {
        status: canEstimateSavingsCapacity ? 'estimated' : 'insufficient',
        monthlyIncome: canEstimateSavingsCapacity ? planningMonthlyIncome : null,
        observedMonthlyIncome: canEstimateSavingsCapacity ? estimatedMonthlyIncome : null,
        minimumMonthlyIncome,
        monthlyExpenses: canEstimateSavingsCapacity ? planningMonthlyExpenses : null,
        observedMonthlyExpenses: canEstimateSavingsCapacity ? actualExpensesLast30Days : null,
        upcomingExpenseReserve,
        monthlyDebtPayments,
        savingsAlreadySetAside: canEstimateSavingsCapacity ? actualSavingsLast30Days : null,
        monthlySurplusBeforeSavings,
        estimatedMonthlySavingsCapacity,
        monthlyShortfallAfterSavings,
        note: canEstimateSavingsCapacity
          ? 'Estimación orientativa basada en ingresos registrados según su frecuencia declarada, gastos observados durante 30 días, cuotas mensuales declaradas y ahorros registrados. No garantiza dinero disponible.'
          : 'Aún no hay evidencia suficiente de ingresos, gastos y obligaciones para estimar una capacidad de ahorro responsable.'
      },
      frequency: declared,
      dimensions,
      missingInformation: missing,
      caveats: [
        'Los movimientos registrados no garantizan que el historial esté completo.',
        'Los ingresos recurrentes previstos se muestran por separado y no se suman al dinero disponible.',
        'La ausencia de deudas registradas no demuestra que la persona no tenga deudas.',
        'Los datos desconocidos de una deuda no se interpretan como cero.',
        'Los activos declarados no se consideran dinero líquido disponible.',
        'El efectivo externo declarado no se suma al saldo de la aplicación.',
        'Los gastos esenciales declarados se usan como piso conservador cuando superan los gastos observados.',
        'Los egresos programados de una sola vez se reservan si vencen dentro de los próximos 30 días.',
        'La capacidad estimada es orientativa y no modifica ni guarda movimientos, perfiles, metas, activos u obligaciones.'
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

  return Object.freeze({ analyze, estimateEssentialMonthlyExpenses });
});
