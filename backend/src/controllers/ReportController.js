const Report = require('../models/Report');
const Orgao = require('../models/Orgao');
const AiAnalysisLog = require('../models/AiAnalysisLog');
const { uploadParaCloudinary, removerDoCloudinary } = require('../services/uploadService');
const { filtrarPorProximidade } = require('../services/mapService');
const { censurarImagem } = require('../services/imageCensor');
const { areasDoLog } = require('../services/ai/AnalysisResultMapper');
const { PRIORIDADES, ORGAOS } = require('../services/ai/analysisPrompt');
const {
  construirFiltroOcorrencias,
  podeVisualizarOcorrencia,
  podeAtualizarStatusOcorrencia,
} = require('../services/orgaoPermissionService');
const { imageAnalysisService } = require('./AnalysisController');
const { createError } = require('../middlewares/errorMiddleware');

const toPlain = (r) => r && r.toJSON ? r.toJSON() : r;

// POST /reports
const createReport = async (req, res, next) => {
  try {
    const { titulo, descricao, categoria, latitude, longitude, anonimo, prioridade, orgao, analise_id } = req.body;
    if (!titulo || !categoria || latitude === undefined || longitude === undefined) {
      throw createError('Título, categoria, latitude e longitude são obrigatórios', 400);
    }

    if (prioridade && !PRIORIDADES.includes(prioridade)) {
      throw createError(`Prioridade inválida. Aceitas: ${PRIORIDADES.join(', ')}`, 400);
    }

    if (orgao && !Object.hasOwn(ORGAOS, orgao)) {
      throw createError(`Órgão inválido. Aceitos: ${Object.keys(ORGAOS).join(', ')}`, 400);
    }

    const orgaoResponsavel = orgao ? await Orgao.findBySigla(ORGAOS[orgao]) : null;

    let imagem_url = null;
    let imagem_public_id = null;
    let mime_type = null;
    let analise = null;

    if (req.file) {
      analise = await imageAnalysisService.validarParaEnvio(analise_id, req.file, req.user.id);

      const censurada = await censurarImagem(req.file, areasDoLog(analise));
      const uploaded = await uploadParaCloudinary(censurada);
      imagem_url = uploaded.url;
      imagem_public_id = uploaded.public_id;
      mime_type = uploaded.mime_type;
    }

    const report = await Report.create({
      titulo,
      descricao,
      categoria,
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      imagem_url,
      imagem_public_id,
      mime_type,
      status: 'pendente',
      user_id: req.user.id,
      anonimo: anonimo === 'true' || anonimo === true,
      prioridade,
      orgao_id: orgaoResponsavel?.id,
    });

    if (analise) await AiAnalysisLog.vincularReport(analise.id, report.id);

    const full = await Report.findByPk(report.id, { include: true });
    return res.status(201).json({
      status: 'sucesso',
      mensagem: 'Denúncia criada',
      data: { report: toPlain(full) },
    });
  } catch (err) { next(err); }
};

// GET /reports
const getAllReports = async (req, res, next) => {
  try {
    const { status, categoria, page = 1, limit = 20 } = req.query;
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.max(1, parseInt(limit, 10) || 20);
    const offset = (safePage - 1) * safeLimit;

    const { vazio, where } = construirFiltroOcorrencias(req.user, { status, categoria });

    if (vazio) {
      return res.status(200).json({
        status: 'sucesso',
        data: {
          reports: [],
          paginacao: {
            total: 0,
            pagina: safePage,
            limite: safeLimit,
            paginas: 0,
          },
        },
      });
    }

    const { count, rows } = await Report.findAndCountAll({
      where,
      include: true,
      order: [['criado_em', 'DESC']],
      limit: safeLimit,
      offset,
    });

    return res.status(200).json({
      status: 'sucesso',
      data: {
        reports: rows.map(toPlain),
        paginacao: {
          total: count,
          pagina: safePage,
          limite: safeLimit,
          paginas: Math.ceil(count / safeLimit),
        },
      },
    });
  } catch (err) { next(err); }
};

// GET /reports/nearby
const getReportsByLocation = async (req, res, next) => {
  try {
    const { lat, lng, raio = 5, status, categoria } = req.query;
    if (!lat || !lng) throw createError('Parâmetros lat e lng são obrigatórios', 400);

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const raioKm = parseFloat(raio);

    const { vazio, where } = construirFiltroOcorrencias(req.user, { status, categoria });

    if (vazio) {
      return res.status(200).json({
        status: 'sucesso',
        data: {
          reports: [],
          total: 0,
          raio_km: raioKm,
          centro: { latitude, longitude },
        },
      });
    }

    const reports = await Report.findAll({ where, include: true });
    const filtrados = filtrarPorProximidade(reports.map(toPlain), latitude, longitude, raioKm);

    return res.status(200).json({
      status: 'sucesso',
      data: {
        reports: filtrados,
        total: filtrados.length,
        raio_km: raioKm,
        centro: { latitude, longitude },
      },
    });
  } catch (err) { next(err); }
};

// GET /reports/stats
const getReportStats = async (req, res, next) => {
  try {
    const { status, categoria } = req.query;
    const { vazio, where } = construirFiltroOcorrencias(req.user, { status, categoria });

    if (vazio) {
      return res.status(200).json({
        status: 'sucesso',
        data: {
          total: 0,
          por_status: {},
          por_categoria: {},
        },
      });
    }

    const stats = await Report.countGrouped({ where });
    return res.status(200).json({
      status: 'sucesso',
      data: stats,
    });
  } catch (err) { next(err); }
};

// GET /reports/:id
const getReportById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const reportRaw = await Report.findByPk(id);
    if (!reportRaw) throw createError('Denúncia não encontrada', 404);

    if (!podeVisualizarOcorrencia(req.user, reportRaw)) {
      throw createError('Sem permissão para visualizar esta denúncia', 403);
    }

    const full = await Report.findByPk(id, { include: true });
    return res.status(200).json({
      status: 'sucesso',
      data: { report: toPlain(full || reportRaw) },
    });
  } catch (err) { next(err); }
};

// PATCH /reports/:id/status
const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const validos = ['pendente', 'em_analise', 'em_andamento', 'resolvido', 'rejeitado'];

    if (!status || !validos.includes(status)) {
      throw createError(`Status inválido. Aceitos: ${validos.join(', ')}`, 400);
    }

    const report = await Report.findByPk(id);
    if (!report) throw createError('Denúncia não encontrada', 404);

    if (!podeAtualizarStatusOcorrencia(req.user, report)) {
      throw createError('Sem permissão para alterar o status desta denúncia', 403);
    }

    await report.update({ status });

    const full = await Report.findByPk(id, { include: true });
    return res.status(200).json({
      status: 'sucesso',
      mensagem: 'Status atualizado',
      data: { report: toPlain(full) },
    });
  } catch (err) { next(err); }
};

// DELETE /reports/:id
const deleteReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const report = await Report.findByPk(id);
    if (!report) throw createError('Denúncia não encontrada', 404);

    if (report.user_id !== req.user.id && req.user.role !== 'admin') {
      throw createError('Sem permissão para deletar esta denúncia', 403);
    }

    if (report.imagem_public_id) await removerDoCloudinary(report.imagem_public_id);
    await report.destroy();

    return res.status(200).json({ status: 'sucesso', mensagem: 'Denúncia removida' });
  } catch (err) { next(err); }
};

module.exports = {
  createReport,
  getAllReports,
  getReportsByLocation,
  getReportStats,
  getReportById,
  updateStatus,
  deleteReport,
};
