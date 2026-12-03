const express = require('express');
const router = express.Router();
const { listarOrgaos, criarContaOrgao } = require('../controllers/UserController');
const { authMiddleware, adminMiddleware } = require('../middlewares/authMiddleware');

router.use(authMiddleware, adminMiddleware);

/**
 * @swagger
 * /orgaos:
 *   get:
 *     summary: Listar órgãos públicos ativos (admin)
 *     tags: [Órgãos]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Órgãos com as categorias que atendem.
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         description: Acesso restrito a administradores.
 */
router.get('/', listarOrgaos);

/**
 * @swagger
 * /orgaos/contas:
 *   post:
 *     summary: Criar conta de acesso para um órgão público (admin)
 *     tags: [Órgãos]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [nome, email, senha, orgao_id]
 *             properties:
 *               nome:
 *                 type: string
 *                 example: Equipe CELESC
 *               email:
 *                 type: string
 *                 format: email
 *                 example: plantao@celesc.com.br
 *               senha:
 *                 type: string
 *                 minLength: 6
 *                 example: "123456"
 *               orgao_id:
 *                 type: integer
 *                 example: 6
 *     responses:
 *       201:
 *         description: Conta criada com papel orgao.
 *       400:
 *         description: Dados obrigatórios ausentes, senha curta ou órgão inexistente.
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         description: Acesso restrito a administradores.
 *       409:
 *         description: Este e-mail já está cadastrado.
 */
router.post('/contas', criarContaOrgao);

module.exports = router;
