import { createRouter, sendPdf, orNotFound } from '../../../routes/http.js';
import { LENGUAJES_IMPRESION } from '../../../core/stateMachine.js';
import {
  listEtiquetaPlantillas,
  getEtiquetaPlantillaById,
  saveEtiquetaPlantilla,
  deleteEtiquetaPlantilla,
  generarEtiquetas,
  getDefaultBtwTemplate,
  getPresetLabelTemplates,
} from '../services/labelService.js';

const router = createRouter();

router.get('/api/etiquetas/plantillas', ({ query }) => {
  const entidad = query.get('entidad') || null;
  const incluir_inactivas = query.get('incluir_inactivas') === '1';
  return {
    plantillas: listEtiquetaPlantillas({ entidad, incluir_inactivas }),
    default_btw: getDefaultBtwTemplate(entidad || 'producto'),
    presets: getPresetLabelTemplates(),
  };
});
router.post('/api/etiquetas/plantillas', ({ body, user }) => saveEtiquetaPlantilla(body, user));
router.get('/api/etiquetas/plantillas/:id', ({ params }) => orNotFound(getEtiquetaPlantillaById(Number(params.id)), 'Plantilla no encontrada'));
router.put('/api/etiquetas/plantillas/:id', ({ params, body, user }) => saveEtiquetaPlantilla({ ...body, id: Number(params.id) }, user));
router.del('/api/etiquetas/plantillas/:id', ({ params, user }) => deleteEtiquetaPlantilla(Number(params.id), user));

router.post('/api/etiquetas/generar', ({ body, res }) => {
  const result = generarEtiquetas(body);
  if (result.lenguaje === LENGUAJES_IMPRESION.PDF) {
    sendPdf(res, result.output, 'etiquetas.pdf');
    return;
  }
  return result;
}, { status: 200 });

export const handleLabelRoutes = router.handler();
