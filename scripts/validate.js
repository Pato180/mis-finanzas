'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function fail(message) {
  console.error('ERROR:', message);
  process.exitCode = 1;
}

function requireFile(relativePath) {
  if (!fs.existsSync(path.join(root, relativePath))) {
    fail(`Falta el archivo requerido: ${relativePath}`);
    return false;
  }
  return true;
}

const htmlPath = path.join(root, 'index.html');
const recurrencePath = path.join(root, 'recurrence.js');
const savingsMethodsPath = path.join(root, 'savings-methods.js');
const coachDiagnosticsPath = path.join(root, 'coach-diagnostics.js');
const coachRecommendationsPath = path.join(root, 'coach-recommendations.js');
const swPath = path.join(root, 'sw.js');
const manifestPath = path.join(root, 'manifest.webmanifest');

if (!requireFile('index.html') || !requireFile('recurrence.js') || !requireFile('savings-methods.js') || !requireFile('coach-diagnostics.js') || !requireFile('coach-recommendations.js') || !requireFile('sw.js') || !requireFile('manifest.webmanifest')) {
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');
let manifest;

try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (error) {
  fail(`manifest.webmanifest no es JSON válido: ${error.message}`);
}

if (manifest) {
  if (!manifest.name || !manifest.start_url || !manifest.scope) {
    fail('El manifiesto debe definir name, start_url y scope.');
  }

  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    fail('El manifiesto debe declarar al menos un icono.');
  } else {
    for (const icon of manifest.icons) {
      if (!icon.src || !requireFile(icon.src.replace(/^\.\//, ''))) continue;
      if (!icon.sizes || !icon.type) {
        fail(`El icono ${icon.src} debe declarar sizes y type.`);
      }
    }
  }
}

if (!/<link\s+rel=["']manifest["']\s+href=["']manifest\.webmanifest["']/i.test(html)) {
  fail('index.html no enlaza manifest.webmanifest.');
}

if (!/serviceWorker\.register\(\s*['"](?:\.\/)?sw\.js['"]\s*\)/.test(html)) {
  fail('index.html no registra el service worker sw.js.');
}

const recurrenceTag = '<script src="./recurrence.js"></script>';
if (!html.includes(recurrenceTag) || html.indexOf(recurrenceTag) > html.indexOf('<script>')) {
  fail('index.html debe cargar recurrence.js antes del JavaScript principal.');
}

const savingsMethodsTag = '<script src="./savings-methods.js"></script>';
const coachDiagnosticsTag = '<script src="./coach-diagnostics.js"></script>';
const coachRecommendationsTag = '<script src="./coach-recommendations.js"></script>';
if (!html.includes(coachDiagnosticsTag) || html.indexOf(coachDiagnosticsTag) < html.indexOf(savingsMethodsTag) || html.indexOf(coachDiagnosticsTag) > html.indexOf('<script>')) {
  fail('index.html debe cargar coach-diagnostics.js después de savings-methods.js y antes del JavaScript principal.');
}
if (!html.includes(coachRecommendationsTag) || html.indexOf(coachRecommendationsTag) < html.indexOf(coachDiagnosticsTag) || html.indexOf(coachRecommendationsTag) > html.indexOf('<script>')) {
  fail('index.html debe cargar coach-recommendations.js después del diagnóstico y antes del JavaScript principal.');
}
if (!html.includes(savingsMethodsTag) || html.indexOf(savingsMethodsTag) > html.indexOf('<script>')) {
  fail('index.html debe cargar savings-methods.js antes del JavaScript principal.');
}

const scriptBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attributes, body]) => !/\bsrc\s*=/i.test(attributes) && body.trim());

if (scriptBlocks.length === 0) {
  fail('No se encontró ningún bloque JavaScript inline para validar.');
} else {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mis-finanzas-check-'));
  try {
    scriptBlocks.forEach(([, , body], index) => {
      const tempFile = path.join(tempDir, `inline-${index + 1}.js`);
      fs.writeFileSync(tempFile, body, 'utf8');
      const result = spawnSync(process.execPath, ['--check', tempFile], { encoding: 'utf8' });
      if (result.status !== 0) {
        fail(`Error de sintaxis en JavaScript inline (${index + 1}):\n${result.stderr || result.stdout}`);
      }
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const accessibilityRequirements = [
  [/Accesibilidad: texto más legible según la edad/, 'index.html debe incluir estilos de accesibilidad por edad.'],
  [/age-readable-50/, 'La app debe aumentar el texto desde los 50 años.'],
  [/age-readable-60/, 'La app debe aumentar más el texto desde los 60 años.'],
  [/age-readable-70/, 'La app debe aumentar más el texto desde los 70 años.'],
  [/function applyTextSize\(\)/, 'El tamaño debe actualizarse según la edad y preferencia del perfil activo.'],
  [/id=[\"']pfTextSize[\"']/, 'El perfil debe permitir elegir un tamaño de texto accesible.'],
  [/textSize/, 'La preferencia de tamaño debe guardarse en el perfil.'],
];
for (const [pattern, message] of accessibilityRequirements) {
  if (!pattern.test(html)) fail(message);
}


const fullThemeRequirements = [
  [/Aplicar la paleta elegida a TODA la interfaz/, 'Los temas deben incluir estilos globales para los componentes.'],
  [/body\[data-theme\] \.hero\{background:linear-gradient/, 'El cuadro de disponible debe respetar la paleta.'],
  [/body\[data-theme\] nav::before\{background:linear-gradient/, 'La barra de navegación inferior debe respetar la paleta.'],
  [/body\[data-theme\] \.bar\.ok i/, 'Las barras de progreso deben respetar la paleta.'],
  [/body\[data-theme\] \.hero \.trio>div:nth-child\(3\)/, 'Las tarjetas de ingresos, egresos y ahorro deben respetar la paleta.'],
  [/const CACHE_NAME\s*=\s*['"]mis-finanzas-v\d+['"]/, 'El service worker debe versionar la caché de Mis Finanzas.'],
  [/function autoCategoryFromMotif\(\)/, 'El motivo debe asignar categoría y subcategoría automáticamente.'],
  [/S\.tx\.slice\(\)\.reverse\(\)\.find\(x=>x\.type===tt&&x\.category&&nz\(x\.description\)===key\)/, 'La app debe reutilizar la categoría elegida para un motivo anterior idéntico.'],
  [/dispatchEvent\(new Event\('input'/, 'Los motivos sugeridos deben activar la asignación automática.'],

  [/Ajustes finales de paleta y burbuja inferior/, 'Los últimos ajustes de paleta y navegación deben estar presentes.'],
  [/body\[data-theme\] \.hero \.top select#per/, 'El selector Este mes debe respetar la paleta.'],
  [/body\[data-theme\] \.hl::before/, 'Las líneas decorativas bajo los títulos deben respetar la paleta.'],
  [/body\[data-theme\] nav \.bubble\{\s*background:transparent!important/, 'La burbuja de navegación debe conservar su forma circular.'],
];
for (const [pattern, message] of fullThemeRequirements) {
  if (!pattern.test(html + fs.readFileSync(swPath, 'utf8'))) fail(message);
}

const themeRequirements = [
  [/id=["']pfColorTheme["']/, 'El perfil debe permitir elegir una paleta de colores.'],
  [/function applyTheme\(\)/, 'La app debe aplicar una paleta según el perfil.'],
  [/colorTheme/, 'La preferencia de color debe guardarse por perfil.'],
  [/THEME_PALETTES/, 'Los gráficos y categorías deben respetar la paleta seleccionada.'],
  [/body\[data-theme="blue"\]/, 'Debe existir una paleta azul pastel.'],
  [/value="rose-millennial"/, 'Debe incluir la paleta rosa millennial.'],
  [/value="lavender"/, 'Debe incluir la paleta lavanda.'],
];
for (const [pattern, message] of themeRequirements) {
  if (!pattern.test(html)) fail(message);
}

const coachRequirements = [
  [/function coachData\(\)/, 'index.html debe calcular los datos base del coach en una sola función.'],
  [/MisFinanzasCoachDiagnostics\.analyze\(/, 'El Coach debe integrar el diagnóstico descriptivo y la evaluación de suficiencia.'],
  [/MisFinanzasCoachRecommendations\.evaluate\(/, 'El Coach debe usar el motor de recomendación de métodos de ahorro.'],
  [/id=["']coachSavingsRecommendation["']/, 'El Coach debe mostrar el bloque de recomendación personalizada.'],
  [/data-select-method/, 'El usuario debe poder elegir un método viable desde el Coach.'],
  [/selectedSavingsMethod/, 'La elección del método debe persistirse en el perfil sin crear un plan.'],
  [/function tips\(pl,i,o\)/, 'index.html debe incluir el evaluador de reglas del coach.'],
  [/id=["']obIf["']/, 'El alta inicial debe preguntar la frecuencia de ingreso.'],
  [/id=["']pfIf["']/, 'El perfil debe permitir editar la frecuencia de ingreso.'],
  [/incomeFrequency/, 'La frecuencia de ingreso debe guardarse en el perfil.'],
  [/id=["']coachIncome["']/, 'El Resumen debe mostrar por separado el ingreso previsto.'],
  [/poco=S\.tx\.length<5/, 'El coach debe basarse en el historial total antes de mostrar el saludo genérico.'],
  [/o4:v=>/, 'El coach debe explicar una opción de ahorro con importes concretos.'],
  [/safeSurplus>=1&&c\.gd!=null&&c\.dias!=null/, 'El coach solo debe sugerir ahorro cuando exista un margen estimado con datos suficientes.'],
  [/MisFinanzasRecurrence\.upcomingOccurrences/, 'El coach debe calcular ingresos y gastos futuros desde las reglas recurrentes.'],
  [/86400000/, 'El coach debe evitar repetir mensajes en menos de 24 horas.'],
  [/repeat:v=>/, 'Cada estilo debe tener una variante alternativa para mensajes recientes.'],
];
for (const [pattern, message] of coachRequirements) {
  if (!pattern.test(html)) fail(message);
}

const debtDeclarationRequirements = [
  [/id=["']debtStatusInput["']/, 'El formulario debe permitir declarar explícitamente el estado de las deudas.'],
  [/value=["']none["']>No tengo deudas/, 'La declaración debe distinguir explícitamente que no existen deudas.'],
  [/id=["']apDebtPayment["']/, 'Cada deuda debe permitir registrar su cuota mensual.'],
  [/id=["']apDebtRate["']/, 'Cada deuda debe permitir registrar su tasa de interés.'],
  [/id=["']apDebtDue["']/, 'Cada deuda debe permitir registrar su próximo vencimiento.'],
  [/id=["']apDebtPaymentStatus["']/, 'Cada deuda debe permitir declarar opcionalmente si está al día o atrasada.'],
  [/paymentStatus/, 'El estado de pago de la deuda debe quedar disponible para el motor de recomendación.'],
  [/data-edit-debt/, 'Las deudas existentes deben poder completarse sin eliminarlas ni volver a registrarlas.'],
  [/S\.profile\.debtStatus='known'/, 'Los pasivos registrados deben quedar vinculados al estado de deuda conocido.'],
  [/const validDebtDate=/, 'La interfaz debe validar fechas de vencimiento reales y no solo su formato.'],
  [/apDebtPayment'\)\.required=false/, 'La cuota mensual debe poder quedar pendiente al registrar una deuda.'],
  [/payment!==''&&\(!Number\.isFinite\(Number\(payment\)\)/, 'Los datos opcionales de deuda deben validarse solo cuando se proporcionan.'],
  [/delete item\.monthlyPayment/, 'La edición debe permitir dejar explícitamente pendiente un dato de deuda sin borrar la obligación.']
];
for (const [pattern, message] of debtDeclarationRequirements) {
  if (!pattern.test(html)) fail(message);
}

const goalLifecycleRequirements = [
  ['function savingsAvailable()', 'El resumen debe mostrar el ahorro realmente disponible, descontando los retiros de metas.'],
  ['function goalDone(g){return !!g.archived||!!g.pendingRenewal||(Number(g.target)>0&&goalBalance(g.id)>=Number(g.target))}', 'Una meta parcialmente utilizada debe volver a estar activa; una meta agotada debe esperar la decisión del usuario.'],
  ['function syncGoalStates()', 'Los estados de las metas deben sincronizarse con el saldo disponible.'],
  ['function openPendingGoalRenewal()', 'La app debe avisar cuando una meta cumplida llegue a saldo cero.'],
  ['goalRenewAgain', 'El usuario debe poder renovar una meta sin borrar su historial.'],
  ['goalRenewFinish', 'El usuario debe poder finalizar una meta y conservarla en el historial.'],
  ['Math.round(balance/Math.max(1,Number(g.target)||1)*100)', 'El progreso visual debe calcularse con el saldo disponible, no con aportaciones históricas.'],
];
for (const [snippet, message] of goalLifecycleRequirements) {
  if (!html.includes(snippet)) fail(message);
}

const sw = fs.readFileSync(swPath, 'utf8');
if (!sw.includes("'./coach-diagnostics.js'") && !sw.includes('"./coach-diagnostics.js"')) {
  fail('sw.js debe incluir coach-diagnostics.js en los recursos precargados de la PWA.');
}
if (!sw.includes("'./coach-recommendations.js'") && !sw.includes('"./coach-recommendations.js"')) {
  fail('sw.js debe incluir coach-recommendations.js en los recursos precargados de la PWA.');
}
if (!sw.includes("'./savings-methods.js'") && !sw.includes('"./savings-methods.js"')) {
  fail('sw.js debe incluir savings-methods.js en los recursos precargados de la PWA.');
}
if (!/key\.startsWith\(['"]mis-finanzas-['"]\)\s*&&\s*key\s*!==\s*CACHE_NAME/.test(sw)) {
  fail('El service worker debe eliminar únicamente las cachés antiguas de Mis Finanzas, no las de otras aplicaciones.');
}
if (!/caches\.open\(CACHE_NAME\)\.then\(cache\s*=>\s*cache\.match\(req\)/.test(sw)) {
  fail('El service worker debe consultar la caché propia de Mis Finanzas para los recursos.');
}
const cacheMatch = sw.match(/const\s+FILES_TO_CACHE\s*=\s*\[([\s\S]*?)\]/);
if (!cacheMatch) {
  fail('No se pudo identificar FILES_TO_CACHE en sw.js.');
} else {
  const cachedPaths = [...cacheMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
  for (const cachedPath of cachedPaths) {
    const normalized = cachedPath.replace(/^\.\//, '');
    if (normalized && !requireFile(normalized)) {
      fail(`sw.js intenta precargar un archivo inexistente: ${cachedPath}`);
    }
  }
}

const recurrenceCheck = spawnSync(process.execPath, ['--check', recurrencePath], { encoding: 'utf8' });
if (recurrenceCheck.status !== 0) {
  fail(`Error de sintaxis en recurrence.js:\n${recurrenceCheck.stderr || recurrenceCheck.stdout}`);
}

const savingsMethodsCheck = spawnSync(process.execPath, ['--check', savingsMethodsPath], { encoding: 'utf8' });
if (savingsMethodsCheck.status !== 0) {
  fail(`Error de sintaxis en savings-methods.js:\\n${savingsMethodsCheck.stderr || savingsMethodsCheck.stdout}`);
}

const savingsTests = spawnSync(process.execPath, [path.join(__dirname, 'savings-methods-tests.js')], { encoding: 'utf8' });
if (savingsTests.status !== 0) {
  fail(`Fallaron las pruebas de métodos de ahorro:\\n${savingsTests.stderr || savingsTests.stdout}`);
} else {
  console.log(savingsTests.stdout.trim());
}

const coachRecommendationsCheck = spawnSync(process.execPath, ['--check', coachRecommendationsPath], { encoding: 'utf8' });
if (coachRecommendationsCheck.status !== 0) {
  fail(`Error de sintaxis en coach-recommendations.js:\n${coachRecommendationsCheck.stderr || coachRecommendationsCheck.stdout}`);
}

const coachRecommendationsTests = spawnSync(process.execPath, [path.join(__dirname, 'coach-recommendations-tests.js')], { encoding: 'utf8' });
if (coachRecommendationsTests.status !== 0) {
  fail(`Fallaron las pruebas del motor de recomendación:\n${coachRecommendationsTests.stderr || coachRecommendationsTests.stdout}`);
} else {
  console.log(coachRecommendationsTests.stdout.trim());
}

const coachDiagnosticsCheck = spawnSync(process.execPath, ['--check', coachDiagnosticsPath], { encoding: 'utf8' });
if (coachDiagnosticsCheck.status !== 0) {
  fail(`Error de sintaxis en coach-diagnostics.js:\\n${coachDiagnosticsCheck.stderr || coachDiagnosticsCheck.stdout}`);
}

const coachDiagnosticsTests = spawnSync(process.execPath, [path.join(__dirname, 'coach-diagnostics-tests.js')], { encoding: 'utf8' });
if (coachDiagnosticsTests.status !== 0) {
  fail(`Fallaron las pruebas del diagnóstico del Coach:\\n${coachDiagnosticsTests.stderr || coachDiagnosticsTests.stdout}`);
} else {
  console.log(coachDiagnosticsTests.stdout.trim());
}

const questionnaireTests = spawnSync(process.execPath, [path.join(__dirname, 'coach-questionnaire-tests.js')], { encoding: 'utf8' });
if (questionnaireTests.status !== 0) {
  fail(`Fallaron las pruebas del cuestionario del Coach:\\n${questionnaireTests.stderr || questionnaireTests.stdout}`);
} else {
  console.log(questionnaireTests.stdout.trim());
}

const recurrenceTests = spawnSync(process.execPath, [path.join(__dirname, 'recurrence-tests.js')], { encoding: 'utf8' });
if (recurrenceTests.status !== 0) {
  fail(`Fallaron las pruebas de egresos programados:\\n${recurrenceTests.stderr || recurrenceTests.stdout}`);
} else {
  console.log(recurrenceTests.stdout.trim());
}

const swCheck = spawnSync(process.execPath, ['--check', swPath], { encoding: 'utf8' });
if (swCheck.status !== 0) {
  fail(`Error de sintaxis en sw.js:\n${swCheck.stderr || swCheck.stdout}`);
}

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log('Validación correcta: JavaScript inline, sw.js, manifiesto, iconos y archivos precargados.');
