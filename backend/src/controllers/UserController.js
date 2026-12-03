const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { randomUUID } = require('crypto');
const User = require('../models/User');
const Orgao = require('../models/Orgao');
const { normalizarEmail } = require('../services/orgaoPermissionService');
const { createError } = require('../middlewares/errorMiddleware');
const { getJwtSecret } = require('../config/jwt');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const gerarToken = (id) =>
  jwt.sign({ id }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

const contaInativa = (user) => Number(user.ativo) === 0;
const MSG_CONTA_INATIVA = 'Conta inativa. Procure a administração do VidEita.';

const register = async (req, res, next) => {
  try {
    const { nome, email, senha } = req.body;
    if (!nome || !email || !senha) throw createError('Nome, e-mail e senha são obrigatórios', 400);

    const emailNorm = normalizarEmail(email);
    const exists = await User.findOne({ where: { email: emailNorm } });
    if (exists) throw createError('Este e-mail já está cadastrado', 409);

    const user = await User.create({ nome, email: emailNorm, senha });
    const token = gerarToken(user.id);

    return res.status(201).json({
      status: 'sucesso',
      mensagem: 'Usuário cadastrado',
      data: { user: user.toJSON(), token },
    });
  } catch (err) { next(err); }
};

const login = async (req, res, next) => {
  try {
    const { email, senha } = req.body;
    if (!email || !senha) throw createError('E-mail e senha são obrigatórios', 400);

    const emailNorm = normalizarEmail(email);
    let user = await User.findOne({ where: { email: emailNorm } });
    if (!user && email !== emailNorm) {
      user = await User.findOne({ where: { email } });
    }
    if (!user) throw createError('E-mail ou senha incorretos', 401);

    const ok = await user.verificarSenha(senha);
    if (!ok) throw createError('E-mail ou senha incorretos', 401);
    if (contaInativa(user)) throw createError(MSG_CONTA_INATIVA, 403);

    const token = gerarToken(user.id);
    return res.status(200).json({
      status: 'sucesso',
      mensagem: 'Login realizado',
      data: { user: user.toJSON(), token },
    });
  } catch (err) { next(err); }
};


const loginGoogle = async (req, res, next) => {
  try {
    const { credential } = req.body;
    if (!credential) throw createError('Token do Google não fornecido', 400);
    if (!process.env.GOOGLE_CLIENT_ID) throw createError('GOOGLE_CLIENT_ID não configurado no backend', 500);

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload?.email || !payload?.sub) throw createError('Token do Google inválido', 401);
    if (payload.email_verified === false) throw createError('E-mail do Google não verificado', 401);

    const emailNorm = normalizarEmail(payload.email);
    let user = await User.findOne({ where: { google_id: payload.sub } });

    if (!user) {
      const byEmail = await User.findOne({ where: { email: emailNorm } });
      if (byEmail) {
        await User.linkGoogleAccount(byEmail.id, payload.sub, payload.name || byEmail.nome);
        user = await User.findByPk(byEmail.id);
      } else {
        user = await User.create({
          nome: payload.name || emailNorm.split('@')[0],
          email: emailNorm,
          google_id: payload.sub,
          senha: randomUUID(),
        });
      }
    }
    if (contaInativa(user)) throw createError(MSG_CONTA_INATIVA, 403);

    const token = gerarToken(user.id);
    return res.status(200).json({
      status: 'sucesso',
      mensagem: 'Login com Google realizado',
      data: { user: user.toJSON(), token },
    });
  } catch (err) { next(err); }
};

const getProfile = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id, { attributes: { exclude: ['senha'] } });
    return res.status(200).json({ status: 'sucesso', data: { user: user.toJSON ? user.toJSON() : user } });
  } catch (err) { next(err); }
};

const listarOrgaos = async (req, res, next) => {
  try {
    const orgaos = await Orgao.findAllActive();
    return res.status(200).json({ status: 'sucesso', data: { orgaos } });
  } catch (err) { next(err); }
};

const criarContaOrgao = async (req, res, next) => {
  try {
    const { nome, email, senha, orgao_id } = req.body;
    if (!nome || !email || !senha || !orgao_id) throw createError('Nome, e-mail, senha e órgão são obrigatórios', 400);
    if (String(senha).length < 6) throw createError('A senha deve ter pelo menos 6 caracteres', 400);

    const orgao = await Orgao.findById(orgao_id);
    if (!orgao) throw createError('Órgão não encontrado', 400);

    const emailNorm = normalizarEmail(email);
    const exists = await User.findOne({ where: { email: emailNorm } });
    if (exists) throw createError('Este e-mail já está cadastrado', 409);

    const user = await User.create({ nome, email: emailNorm, senha, role: 'orgao', orgao_id: Number(orgao.id) });
    return res.status(201).json({
      status: 'sucesso',
      mensagem: 'Conta de órgão criada',
      data: { user: user.toJSON() },
    });
  } catch (err) { next(err); }
};

const listarUsuarios = async (req, res, next) => {
  try {
    const usuarios = await User.listarParaAdmin();
    return res.status(200).json({ status: 'sucesso', data: { usuarios } });
  } catch (err) { next(err); }
};

const alterarStatusUsuario = async (req, res, next) => {
  try {
    const { ativo } = req.body;
    if (typeof ativo !== 'boolean') throw createError('Informe ativo como true ou false', 400);

    const alvo = await User.findByPk(req.params.id);
    if (!alvo) throw createError('Usuário não encontrado', 404);
    if (alvo.role === 'admin') throw createError('Contas de administrador não podem ser inativadas', 403);

    await User.definirAtivo(alvo.id, ativo);
    return res.status(200).json({
      status: 'sucesso',
      mensagem: ativo ? 'Usuário reativado' : 'Usuário inativado',
      data: { id: alvo.id, ativo },
    });
  } catch (err) { next(err); }
};

module.exports = {
  register, login, loginGoogle, getProfile, listarOrgaos, criarContaOrgao, listarUsuarios, alterarStatusUsuario,
};
