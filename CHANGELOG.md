# Historial de cambios

Los cambios se registran de forma resumida por versión. La versión inicial documentada es **0.1.0**; no implica que exista una publicación formal en GitHub Releases.

## 0.1.1 — 2026-12-21

- Corregir la estimación de ingresos mensuales: sumar todas las fuentes por mes antes de calcular el promedio entre meses observados.
- Exigir evidencia de al menos dos meses distintos para diagnosticar ingresos mensuales como suficientes.
- Ampliar la validación continua para ejecutar todas las suites de pruebas de recurrencias, métodos de ahorro, diagnóstico y cuestionario.
- Actualizar la caché de la PWA para entregar los módulos corregidos.

## 0.1.0 — 2026-10-21

- Documentación inicial de uso, privacidad, respaldos y validación.
- PWA con soporte de apertura sin conexión después de la primera carga correcta.
- Registro y análisis de ingresos, gastos y ahorros.
- Metas de ahorro, activos y pasivos, presupuestos mensuales por categoría y exportación de reportes.
- Reglas recurrentes semanales y mensuales, con edición y protección frente a ocurrencias duplicadas.
- Vista informativa de próximos pagos y cobros para los siguientes 30 días.
- Validación automatizada de archivos y pruebas de consistencia financiera y recurrencias.

### Convención de versiones

Se utilizará versionado semántico (`MAJOR.MINOR.PATCH`) para las futuras versiones documentadas:
- **MAJOR:** cambios incompatibles con datos o comportamiento existente.
- **MINOR:** nuevas funciones compatibles.
- **PATCH:** correcciones compatibles.

El número de caché del service worker se gestiona por separado.
