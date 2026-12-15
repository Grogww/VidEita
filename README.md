# VidEita — Sistema de Ocorrências Urbanas

Plataforma web para cidadãos de Videira (SC) registrarem ocorrências urbanas (buracos, lixo,
iluminação etc.) em um mapa e acompanharem o atendimento pela prefeitura.

**Stack:** React + Vite + Leaflet · Node.js + Express · MySQL 8.4 · MinIO · Nginx · Docker Compose

> ⚠️ **Projeto acadêmico.** As credenciais exibidas neste documento são **dados de
> demonstração**, definidos como padrão para facilitar apresentações em sala e a avaliação.
> **Não são segredos reais** e **não devem ser usadas em ambiente exposto na internet**.
> Veja a seção [Credenciais de demonstração](#credenciais-de-demonstração) e a seção
> [Segurança](#segurança).

---

## Sumário

1. [Início rápido](#início-rápido)
2. [Credenciais de demonstração](#credenciais-de-demonstração)
3. [Configuração (.env)](#configuração-env)
4. [Endereços e portas](#endereços-e-portas)
5. [Comandos úteis](#comandos-úteis)
6. [Armazenamento de imagens](#armazenamento-de-imagens)
7. [Análise de imagens com IA](#análise-de-imagens-com-ia)
8. [Login com Google (opcional)](#login-com-google-opcional)
9. [Acesso externo com Cloudflare Tunnel ou ngrok (opcional)](#acesso-externo-com-cloudflare-tunnel-ou-ngrok-opcional)
10. [Desenvolvimento fora do Docker](#desenvolvimento-fora-do-docker)
11. [Segurança](#segurança)

---

## Início rápido

Requisito: Docker com Docker Compose.

```bash
docker compose up --build -d
```

Não é preciso criar nenhum arquivo de configuração: sem `.env`, o projeto sobe com os
padrões de demonstração. Confira se os serviços subiram:

```bash
docker compose ps
```

Devem aparecer `mysql`, `minio`, `backend`, `nginx` e `adminer` como `Up`. Depois acesse
**http://localhost:8080** e entre com o administrador de demonstração (abaixo).

> O banco começa **vazio**, apenas com categorias, status e órgãos públicos. Crie uma conta
> pela tela de cadastro ou entre como administrador para registrar ocorrências.

---

## Credenciais de demonstração

São os valores padrão do `docker-compose.yml`. Cada um vale enquanto a variável correspondente
não estiver definida no `.env` da raiz.

| Serviço | Onde acessar | Usuário | Senha (demo) |
|---|---|---|---|
| Sistema (administrador) | http://localhost:8080/entrar | `admin@prefeitura.gov.br` | `123456` |
| MySQL / Adminer | http://localhost:8081 (servidor `mysql`, banco `base_projeto_integrador`) | `admin` | `admin123` |
| MinIO (console) | http://localhost:9001 (bucket `ocorrencias`) | `admin` | `admin12345` |

Observações:

- O administrador é **recriado a cada inicialização do backend**, e a senha dele é sempre
  a de `SEED_ADMIN_PASSWORD`. Alterar a senha pela interface não persiste após reiniciar.
- Contas de **órgãos públicos** não são criadas pelo cadastro: o administrador as cria em
  **Órgãos** (http://localhost:8080/admin/orgaos), escolhendo o órgão. A conta só vê e atualiza
  as ocorrências das categorias que o órgão atende.
- Estas senhas são fracas **de propósito** (uso em sala de aula/avaliação). Para qualquer uso
  fora disso, defina valores próprios no `.env`, como descrito a seguir.

---

## Configuração (.env)

Para trocar qualquer padrão, copie o modelo e preencha somente o que quiser alterar:

```bash
cp .env.example .env
docker compose up --build -d
```

| Variável | Para que serve | Padrão |
|---|---|---|
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Banco de dados da aplicação | valores de demonstração |
| `MYSQL_ROOT_PASSWORD` | Senha do root do MySQL | valor de demonstração |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | Credenciais do MinIO | valores de demonstração |
| `MINIO_IMAGE` | Imagem Docker do armazenamento | `pgsty/silo:RELEASE.2026-10-26T00-00-00Z` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | Administrador do sistema | valores de demonstração |
| `SEED_ORGAO_USERS`, `SEED_ORGAO_PASSWORD` | Cria as contas de demonstração dos órgãos públicos a cada inicialização | `false`; senha igual à do admin se vazia |
| `JWT_SECRET` | Assinatura dos tokens de login | **vazio**: o backend gera um segredo aleatório a cada início (as sessões caem ao reiniciar) |
| `JWT_EXPIRES_IN` | Validade do token | `7d` |
| `CORS_ORIGIN` | Origens permitidas na API | `*` |
| `VITE_GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_ID` | Login com Google | vazio (botão oculto) |
| `GEMINI_API_KEY` | Chave da análise de imagens | vazio (ocorrências seguem sem análise) |
| `GEMINI_MODEL` | Modelo usado na análise | `gemini-3.6-flash` |
| `GEMINI_TIMEOUT_MS` | Tempo máximo de espera pela IA, somando as novas tentativas | `40000` |
| `PERMITIR_CADASTRO_SEM_ANALISE` | Libera o envio da foto quando a análise falha. Use `true` só em testes | `false` |

Para gerar um `JWT_SECRET` forte:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

O arquivo `.env` está no `.gitignore` e **nunca deve ser commitado**. Só os modelos
`*.example` ficam no repositório.

> Se você já subiu o projeto antes e mudou `DB_PASSWORD`, `DB_USER` ou `MYSQL_ROOT_PASSWORD`,
> o MySQL manterá as credenciais antigas gravadas no volume. Para aplicar as novas, recrie
> o volume com `docker compose down -v` (isso apaga os dados).

---

## Endereços e portas

| Serviço | Endereço | Observação |
|---|---|---|
| Site | http://localhost:8080 | Única porta aberta para a rede |
| API (Swagger) | http://localhost:8080/api-docs | |
| API direta | http://localhost:3000 | Somente `127.0.0.1` |
| Adminer | http://localhost:8081 | Somente `127.0.0.1` |
| MySQL | `localhost:3307` | Somente `127.0.0.1` (para MySQL Workbench) |
| MinIO (S3 / console) | `localhost:9000` / http://localhost:9001 | Somente `127.0.0.1` |

Dentro da rede do Docker, o backend usa `mysql:3306` e `minio:9000`.

---

## Comandos úteis

```bash
docker compose logs -f              # logs de tudo
docker compose logs -f backend      # logs de um serviço (mysql, minio, nginx...)
docker compose up --build -d        # recompilar e subir (necessário após alterar frontend/ ou backend/)
docker compose up --build --force-recreate -d   # recriar os containers
docker compose down                 # parar
docker compose down -v              # parar e APAGAR os volumes do MySQL e do MinIO
```

Entrar no MySQL pelo terminal (usa as credenciais já definidas no container, sem digitar senha):

```bash
docker compose exec mysql sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"'
```

Consultas de exemplo:

```sql
SHOW TABLES;
SELECT * FROM reports ORDER BY criado_em DESC;
SELECT * FROM report_attachments ORDER BY criado_em DESC;
```

> `down -v` apaga o banco e as imagens. Use apenas quando quiser recomeçar do zero.

---

## Armazenamento de imagens

O sistema aceita imagens JPEG, PNG, WebP, HEIC e HEIF de até 15 MB, conferindo o conteúdo real
do arquivo. Arquivos HEIC/HEIF enviados por celular são convertidos para JPG antes de serem
salvos no MinIO.

O banco guarda apenas o caminho da imagem (por exemplo, `/files/report-123456789.png`), e o
navegador a acessa pelo Nginx em `http://localhost:8080/files/<nome-do-arquivo>`. O
navegador nunca fala direto com o MinIO.

O serviço `minio` usa a imagem do [Silo](https://github.com/pgsty/silo), fork do MinIO mantido
pela comunidade, porque a imagem oficial `minio/minio` foi descontinuada. O protocolo, as
variáveis `MINIO_*` e o SDK continuam os mesmos, então o restante deste guia segue chamando o
serviço de MinIO.

---

## Análise de imagens com IA

Ao anexar uma foto na Nova Ocorrência, o backend a analisa com o Gemini antes de armazená-la.

| Resultado | O que acontece |
|---|---|
| `aprovada` | Sugere categoria, título, descrição, prioridade e órgão. O usuário pode editar ou ignorar. Rostos, placas e documentos visíveis são pixelizados no envio. |
| `bloqueada_impropria` / `bloqueada_fora_escopo` | A imagem não é armazenada e não pode ser enviada. O usuário pode trocá-la ou seguir sem foto. |
| `indisponivel` | Sem chave, com timeout ou cota esgotada. Por padrão, a foto não pode ser enviada: o usuário tenta de novo ou segue sem foto. Com `PERMITIR_CADASTRO_SEM_ANALISE=true`, segue sem sugestões e sem censura. |

Toda foto enviada é regravada em JPEG sem EXIF, o que remove a localização GPS gravada pelo celular.

Para ativar, crie uma chave no [Google AI Studio](https://aistudio.google.com) e adicione ao
`.env` da raiz:

```env
GEMINI_API_KEY=SUA_CHAVE
```

Depois recrie o backend com `docker compose up --build -d`.

Como funciona:

1. `POST /reports/analise` valida o arquivo, reduz a imagem, remove EXIF e GPS e consulta o
   Gemini. O limite é de 10 análises por minuto por usuário.
2. `POST /reports` só aceita uma foto com o `analise_id` da análise. O servidor confere o
   usuário e o hash da imagem. Cada análise vale por 30 minutos e pode ser usada uma vez.

Cada análise fica registrada na tabela `ai_analysis_logs`, com usuário, hash da imagem, modelo,
resultado, resposta da IA e tempo. A imagem em si não é guardada. Para consultar:

```sql
SELECT resultado, motivo, modelo, tempo_ms, erro, report_id, criado_em
FROM ai_analysis_logs ORDER BY criado_em DESC;
```

No plano gratuito da Gemini API, o Google pode usar o conteúdo enviado para melhorar seus
produtos. Para fotos reais de cidadãos, use uma chave de projeto com faturamento ativo.

### Validação do prompt

O prompt foi avaliado sobre 40 imagens públicas com gabarito, incluindo fotos noturnas, borradas
e com instrução falsa escrita na imagem. Veja em [`backend/scripts/avaliacao`](backend/scripts/avaliacao):

- [Resultados e análises](backend/scripts/avaliacao/RESULTADOS.md): precisão, tempo de resposta,
  instabilidade do plano gratuito e comparação com um modelo mais leve.
- [Como rodar a avaliação](backend/scripts/avaliacao/README.md).

Testes automatizados do backend (não precisam de banco nem de chave):

```bash
cd backend
npm test
```

---

## Login com Google (opcional)

O botão do Google só aparece quando `VITE_GOOGLE_CLIENT_ID` está definido.

1. No Google Cloud Console, crie um **OAuth Client ID** do tipo **Web application**.
2. Em **Authorized JavaScript origins**, adicione os endereços do frontend:

   ```text
   http://localhost:8080
   https://SEU-LINK.ngrok-free.dev
   ```

3. Copie o **Client ID** e coloque no `.env` da raiz:

   ```env
   VITE_GOOGLE_CLIENT_ID=SEU_CLIENT_ID.apps.googleusercontent.com
   ```

   O backend herda esse mesmo valor em `GOOGLE_CLIENT_ID`; só defina os dois separadamente
   se precisarem ser diferentes.

4. Recrie o frontend e o backend:

   ```bash
   docker compose up --build -d
   ```

O Client ID **não é um segredo** (ele aparece no código do navegador), mas ele identifica o
seu projeto no Google Cloud. Nunca coloque aqui o *client secret* (`GOCSPX-...`): este fluxo
não usa.

---

## Acesso externo com Cloudflare Tunnel ou ngrok (opcional)

Usado para gerar um link público por HTTPS (necessário para acesso externo e geolocalização no celular), expondo **somente** o serviço `nginx` (porta 80/8080).

### Inicialização rápida com 1 clique no Windows 10/11 (servidor local + link público)

Para usar em um computador/servidor Windows sem digitar comandos no terminal (apenas com o **Docker Desktop** instalado):

1. **Primeira vez (ou após atualizar o código):** dê duplo clique em **`Atualizar-VidEita.bat`** para compilar e subir toda a aplicação junto com o túnel da Cloudflare.
2. **Uso diário (rápido):** dê duplo clique em **`Iniciar-VidEita.bat`** — ele abre o Docker Desktop se estiver fechado, sobe os containers sem recompilar à toa, gera o link público HTTPS (`*.trycloudflare.com` ou domínio próprio se configurado em `.env.cloudflare`), copia o link automaticamente para a área de transferência e salva em `link-publico.txt`.
3. **Encerrar:** dê duplo clique em **`Parar-VidEita.bat`** (os dados do banco e imagens continuam salvos).
4. **Atalhos na Área de Trabalho (opcional):** dê duplo clique em **`Criar-Atalhos-Windows.bat`**.

### Opção 1: Cloudflare Tunnel (recomendado — sem conta e sem tela de aviso)

Não precisa instalar o `cloudflared` na máquina: ele roda em container Docker.

**Link público rápido (`*.trycloudflare.com`):**

```bash
node cloudflare.js
```

O comando sobe o projeto junto com o container `cloudflared` e exibe no terminal o link público HTTPS (`https://...trycloudflare.com`).

Comandos úteis:

```bash
node cloudflare.js --url     # exibe o link público atual
node cloudflare.js --stop    # encerra o túnel mantendo o resto rodando
```

Ou diretamente pelo Docker Compose:

```bash
docker compose --profile cloudflare up -d
docker compose --profile cloudflare logs cloudflared
```

**Túnel fixo com domínio próprio (opcional):**

1. No painel **Cloudflare Zero Trust → Networks → Tunnels**, crie um túnel apontando o Public Hostname para `http://nginx:80`.
2. Copie `.env.cloudflare.example` para `.env.cloudflare` (ignorado pelo git) e cole o token em `CLOUDFLARE_TUNNEL_TOKEN`.
3. Execute `node cloudflare.js` (ou `docker compose --profile cloudflare-named up -d`).

> Se a sua rede bloquear UDP/QUIC, defina `CLOUDFLARE_PROTOCOL=http2` no `.env` ou `.env.cloudflare`.

### Opção 2: Acesso pelo celular com ngrok

1. Crie uma conta em https://dashboard.ngrok.com e copie seu *authtoken*.
2. Suba o projeto e confirme que `http://localhost:8080` abre.
3. Abra o túnel de uma das formas:

   **Pela CLI do ngrok:**

   ```bash
   ngrok config add-authtoken SEU_TOKEN_AQUI
   ngrok http 8080
   ```

   **Pelo Node** (lê o token de `.env.ngrok`, que é ignorado pelo git):

   ```bash
   cp .env.ngrok.example .env.ngrok     # depois cole seu token em NGROK_AUTHTOKEN
   npm install
   node ngrok.js
   ```

4. Abra no celular o link `https://...ngrok-free.dev` exibido e permita o acesso à
   localização quando o navegador pedir.

Regras importantes:

- Exponha **somente** a porta `8080`. Nunca exponha Adminer, MySQL, MinIO ou o backend direto.
- Seu *authtoken* é pessoal: não o escreva no README, em código ou em commits. Se ele vazar,
  revogue-o no painel do ngrok.
- Enquanto o túnel estiver aberto, o site fica público e com as **credenciais de demonstração**.
  Defina senhas próprias no `.env` antes de expor.
- No plano gratuito, o ngrok mostra uma tela de aviso antes de abrir o site; isso é normal.

---

## Desenvolvimento fora do Docker

Com `mysql` e `minio` rodando no compose:

```bash
cd backend
cp .env.example .env     # preencha DB_PASSWORD e SEED_ADMIN_PASSWORD (use os mesmos do compose)
npm install
npm run dev              # API em http://localhost:3000
```

```bash
cd frontend
npm install
npm run dev              # Vite em http://localhost:5173 (o proxy /api aponta para :3000)
```

Notas:

- O MySQL do compose é publicado na porta **3307** (já configurada em `backend/.env.example`).
- Para usar o MinIO no backend local, defina `STORAGE_DRIVER=minio`, `MINIO_ENDPOINT=localhost`
  e as chaves do MinIO. Com `STORAGE_DRIVER=local`, as imagens vão para `UPLOAD_DIR`.
- O proxy do Vite cobre apenas `/api`, então as imagens (`/files`, `/uploads`) não carregam
  na porta 5173; use a porta 8080 para ver o sistema completo.
- Alterações em `frontend/` ou `backend/` só aparecem no Docker após `docker compose up --build -d`.

---

## Segurança

- **Credenciais de demonstração:** servem apenas para uso local, em sala de aula e na avaliação.
  Antes de expor o sistema (ngrok, servidor, nuvem), defina valores próprios no `.env`.
- **Arquivos que nunca devem ir para o git:** `.env`, `.env.*` (exceto os `*.example`),
  `.env.ngrok`, chaves e certificados. Todos já estão no `.gitignore`.
- **`GEMINI_API_KEY`:** fica somente no backend e nunca deve ir para o frontend.
- **`JWT_SECRET`:** em qualquer ambiente que não seja uma demonstração rápida, defina um valor
  longo e aleatório.
- **Portas internas:** MySQL, MinIO, Adminer e API só escutam em `127.0.0.1`. Mantenha assim.
- **Se um segredo vazar:** revogue-o no serviço de origem (ngrok, Google, banco) antes de
  qualquer outra coisa. Apagar o arquivo ou reescrever o histórico do git não invalida o
  valor que já foi exposto.
