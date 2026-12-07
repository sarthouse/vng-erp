import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import {
  ESTADOS_CONTRATO,
  TIPOS_CONTRATO_LCT,
  TIPOS_AUSENCIA,
  ESTADOS_AUSENCIA,
  TIPOS_ENTRADA_TRABAJO,
  ESTADOS_ENTRADA_TRABAJO,
  TIPOS_FERIADO,
} from '../src/core/stateMachine.js';
import * as nominaSvc from '../src/modules/rrhh/services/nominaService.js';

async function withIsolatedDb(fn) {
  const dbName = `test_rrhh_av_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  initDb(dbName);
  try {
    return await runWithDatabase(dbName, () => fn());
  } finally {
    closeConnection(dbName);
    const dbPath = getDbPath(dbName);
    for (const suf of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + suf)) fs.unlinkSync(dbPath + suf);
    }
  }
}

test('RRHH: contratos sincronizan legajo y finalizan contrato vigente anterior', async () => {
  await withIsolatedDb(() => {
    const empId = nominaSvc.createEmpleado({
      legajo: 'EMP-100',
      nombre: 'Laura',
      apellido: 'Gomez',
      fecha_ingreso: '2020-01-10',
      sueldo_basico: 500000,
    });

    const c1 = nominaSvc.createContrato({
      empleado_id: empId,
      tipo_contrato: TIPOS_CONTRATO_LCT.PLAZO_FIJO,
      puesto: 'Operario',
      sueldo_basico: 600000,
      fecha_inicio: '2026-01-01',
      estado: ESTADOS_CONTRATO.VIGENTE,
    });
    assert.equal(c1.estado, ESTADOS_CONTRATO.VIGENTE);

    const emp1 = nominaSvc.getEmpleadoDetalle(empId).empleado;
    assert.equal(Number(emp1.sueldo_basico), 600000);
    assert.equal(emp1.puesto, 'Operario');

    const c2 = nominaSvc.createContrato({
      empleado_id: empId,
      tipo_contrato: TIPOS_CONTRATO_LCT.INDETERMINADO,
      puesto: 'Encargado',
      sueldo_basico: 850000,
      fecha_inicio: '2026-06-01',
      estado: ESTADOS_CONTRATO.VIGENTE,
    });

    const contratos = nominaSvc.listContratos({ empleado_id: empId });
    const c1Updated = contratos.find((c) => c.id === c1.id);
    assert.equal(c1Updated.estado, ESTADOS_CONTRATO.FINALIZADO);
    assert.equal(c2.estado, ESTADOS_CONTRATO.VIGENTE);

    const emp2 = nominaSvc.getEmpleadoDetalle(empId).empleado;
    assert.equal(Number(emp2.sueldo_basico), 850000);
    assert.equal(emp2.puesto, 'Encargado');
  });
});

test('RRHH: feriados, saldos LCT, solapamiento de licencias y calendario mensual', async () => {
  await withIsolatedDb(() => {
    const empId = nominaSvc.createEmpleado({
      legajo: 'EMP-200',
      nombre: 'Carlos',
      apellido: 'Perez',
      fecha_ingreso: '2020-01-01', // >= 5 años en 2026 => 21 días LCT
      sueldo_basico: 700000,
    });

    nominaSvc.createFeriado({
      fecha: '2026-05-01',
      nombre: 'Día del Trabajador',
      tipo: TIPOS_FERIADO.NACIONAL,
    });

    const habiles = nominaSvc.defaultNominaService.contarDiasHabilesSinFeriados('2026-04-30', '2026-05-04');
    // Jue 30/04 (1), Vie 01/05 feriado (0), Sab/Dom (0), Lun 04/05 (1) => 2 días hábiles
    assert.equal(habiles, 2);

    const gen = nominaSvc.generarAsignacionesVacacionesAnuales(2026);
    assert.ok(gen.generadas >= 1);

    const asigs = nominaSvc.listAsignacionesLicencia({ empleado_id: empId, anio: 2026 });
    const vacAsig = asigs.find((a) => a.tipo === TIPOS_AUSENCIA.VACACIONES);
    assert.equal(vacAsig.dias_asignados, 21);
    assert.equal(vacAsig.saldo_disponible, 21);

    // Solicitud pendiente de 5 días
    const licId = nominaSvc.createLicencia({
      empleado_id: empId,
      tipo: TIPOS_AUSENCIA.VACACIONES,
      fecha_desde: '2026-05-11',
      fecha_hasta: '2026-05-15',
      dias: 5,
      estado: ESTADOS_AUSENCIA.PENDIENTE,
    });

    // Bloquea solapamiento
    assert.throws(() => nominaSvc.createLicencia({
      empleado_id: empId,
      tipo: TIPOS_AUSENCIA.LICENCIA_MEDICA,
      fecha_desde: '2026-05-13',
      fecha_hasta: '2026-05-14',
      dias: 2,
      estado: ESTADOS_AUSENCIA.APROBADA,
    }), /superpone/i);

    // Aprobar descuenta saldo disponible (21 - 5 = 16)
    nominaSvc.cambiarEstadoLicencia(licId, ESTADOS_AUSENCIA.APROBADA);
    const asigPost = nominaSvc.listAsignacionesLicencia({ empleado_id: empId, anio: 2026 })
      .find((a) => a.tipo === TIPOS_AUSENCIA.VACACIONES);
    assert.equal(asigPost.dias_tomados, 5);
    assert.equal(asigPost.saldo_disponible, 16);

    // Bloquea aprobar licencia mayor al saldo restante (16)
    const licExceso = nominaSvc.createLicencia({
      empleado_id: empId,
      tipo: TIPOS_AUSENCIA.VACACIONES,
      fecha_desde: '2026-08-01',
      fecha_hasta: '2026-08-20',
      dias: 20,
      estado: ESTADOS_AUSENCIA.PENDIENTE,
    });
    assert.throws(
      () => nominaSvc.cambiarEstadoLicencia(licExceso, ESTADOS_AUSENCIA.APROBADA),
      /Saldo insuficiente/i,
    );

    const cal = nominaSvc.getCalendarioAusencias({ mes: '2026-05' });
    assert.equal(cal.feriados.length, 1);
    assert.ok(cal.licencias.some((l) => l.id === licId));
  });
});

test('RRHH: entradas de trabajo (horas extras 50%) se liquidan automáticamente en recibo', async () => {
  await withIsolatedDb(() => {
    const empId = nominaSvc.createEmpleado({
      legajo: 'EMP-300',
      nombre: 'Martin',
      apellido: 'Rojas',
      sueldo_basico: 400000, // valor hora = 2000; 50% = 3000/h
    });

    nominaSvc.createEntradaTrabajo({
      empleado_id: empId,
      periodo: '2026-07',
      fecha: '2026-07-10',
      tipo: TIPOS_ENTRADA_TRABAJO.HORAS_EXTRA_50,
      cantidad: 4, // 4 * 3000 = 12000
      estado: ESTADOS_ENTRADA_TRABAJO.CONFIRMADA,
    });

    const liqId = nominaSvc.createLiquidacion({
      periodo: '2026-07',
      empleado_ids: [empId],
    });

    const det = nominaSvc.getLiquidacionById(liqId);
    const rec = det.recibos[0];
    const lineaExtra = rec.lineas.find((l) => String(l.descripcion).includes('Horas Extras 50%'));
    assert.ok(lineaExtra, 'Debe generar la línea de Horas Extras 50%');
    assert.equal(Number(lineaExtra.importe_haber), 12000);
  });
});
