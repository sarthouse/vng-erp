import * as contactoSvc from '../services/contactoService.js';
import { getContactoCondiciones } from '../../comercial/services/condicionesComercialesService.js';
import { createRouter, mountCrud, orNotFound } from '../../../routes/http.js';

const router = createRouter();

router.get('/api/contactos/:id/condiciones', ({ params }) =>
  orNotFound(getContactoCondiciones(Number(params.id)), 'Contacto no encontrado'));

mountCrud(router, '/api/contactos', {
  list: (qs) => contactoSvc.listContactos({
    es_proveedor: qs.get('es_proveedor') || undefined,
    es_cliente: qs.get('es_cliente') || undefined,
    es_taller: qs.get('es_taller') || undefined,
    search: qs.get('search') || undefined,
  }),
  get: (id) => contactoSvc.getContactoById(id),
  create: (b) => contactoSvc.createContacto(b),
  update: (id, b) => contactoSvc.updateContacto(id, b),
  remove: (id) => contactoSvc.deleteContacto(id),
  notFoundMsg: 'Contacto no encontrado',
});

export const handleContactosRoutes = router.handler();
