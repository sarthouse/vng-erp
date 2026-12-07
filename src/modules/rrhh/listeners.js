import { generarAsientoNomina } from '../../services/rrhh/nominaService.js';
import { defaultAsientoService } from '../../services/finanzas/asientoService.js';

export function registerRrhhListeners(domainBus) {
  domainBus.on('nomina.confirmada', ({ liquidacion, recibos, user }) => {
    generarAsientoNomina({ liquidacion, recibos }, user);
  }, { id: 'nomina.confirmada:asiento', priority: 10 });

  domainBus.on('nomina.anulada', ({ liquidacion }) => {
    if (!liquidacion?.asiento_id) return;
    try {
      defaultAsientoService.revertirAsiento(liquidacion.asiento_id, { motivo: 'Anulación de liquidación de sueldos' });
    } catch { /* si ya fue revertido, continuar */ }
  }, { id: 'nomina.anulada:reversion', priority: 10 });
}
