# SENKY 2.0

Gerador de treinos. Node 20+ e PostgreSQL (Supabase), publicado na Vercel.

## O que mudou em relação à 1.0

1. **Exercícios vêm do banco.** Nada mais fixo no código: exercícios, séries, repetições e descanso saem das tabelas `exercicios` e `esquemas`.
2. **Tela de cadastro de exercícios** (`/exercicios.html`, só administradores), com vínculo ao esquema (um ou mais) e ao grupamento e músculo.
3. **Filtro em dois níveis** no assistente de treino: objetivo, grupamento, músculo específico. Em cada grupamento, "Todos" ou músculos escolhidos; só aparecem músculos que têm exercício no objetivo escolhido.
4. **Ilustração animada do corpo** na etapa de músculos (frente e costas): ao passar o mouse, tocar ou marcar um músculo, ele acende no desenho e aparece uma explicação simples de onde fica e para que serve. Também dá para tocar direto no desenho para marcar o músculo.

5. **Perfil professor.** O professor monta o treino exercício por exercício e o sistema gera um link único (`/t/<token>`). O aluno abre o link no celular, sem cadastro, e faz o treino com a mesma tela de "concluir exercício".

O projeto também foi reorganizado: back-end em `src/` (conexão, middlewares e rotas separados), um CSS base compartilhado e um CSS próprio por tela.

## Estrutura

```
server.js                 servidor, sessão e páginas protegidas
src/db.js                 conexão com o Postgres (pool único) e transações
src/sessao-store.js       sessões de login guardadas no banco
src/limite.js             limite de tentativas com contador no banco
src/email.js              envio de e-mail por SMTP (recuperação de senha)
src/routes/recuperacao.js esqueci a senha: pede o link e redefine
src/cache.js              cache curto de esquemas e grupamentos
src/util.js               validação de campos
src/middleware/auth.js    login obrigatório e checagem de administrador
src/routes/auth.js        cadastro, login, logout e /api/me
src/routes/treino.js      esquemas, grupamentos, músculos e montagem do treino
src/routes/exercicios.js  cadastro de exercício (administrador)
src/routes/professor-auth.js     cadastro, login e logout do professor
src/routes/professor-treinos.js  biblioteca de exercícios e CRUD dos treinos do professor
src/routes/publico.js     treino aberto pelo link do aluno (sem login)
sql/supabase.sql          cria o banco inteiro com os dados base (pode rodar mais de uma vez)
api/index.js e vercel.json  entrada do app na Vercel
views/                    telas: login-cadastro, objetivo, treino, exercicios, professor-*, treino-publico
public/                   css/ e js/ (corpo.js e corpo.css: ilustração do corpo;
                          treino-player.js: animação de concluir exercício, usada pelo aluno e pelo link)
```

## Como colocar para rodar

1. **Banco:** no Supabase, abra *SQL Editor > New query*, cole `sql/supabase.sql` inteiro e clique em *Run*. Ele cria as tabelas no schema `senky`, os 6 grupamentos, os 18 músculos, os 19 exercícios e os 3 esquemas, e no fim lista os exercícios para conferência. **Confira séries, repetições e descanso dos esquemas** (estão marcados no script).
2. **Configuração:** copie `.env.example` para `.env` e preencha `SESSION_SECRET` e `DATABASE_URL` (Supabase > *Connect* > *Transaction pooler*).
3. **Instalar e subir:**
   ```
   npm install
   npm start
   ```
   Abra http://localhost:3000
4. **Administrador:** crie sua conta pelo site e rode no SQL Editor, com o seu e-mail:
   `update senky.clientes set is_admin = true where email = 'seu@email.com';`

## Perfil professor

1. **Convite individual:** o administrador abre `/convites.html` (link "Convites de professor" no topo), informa o e-mail do professor e a validade (1 a 30 dias) e envia o link gerado (copiar ou WhatsApp). O convite:
   - vale **só para aquele e-mail**: repassado, não serve para outra pessoa;
   - vale **uma vez**: depois do cadastro, deixa de existir;
   - **expira** na data escolhida e pode ser **revogado** enquanto estiver pendente; gerar outro para o mesmo e-mail anula o anterior;
   - fica no banco só como hash (`senky.convites_professor`): o código aparece uma única vez, na hora de gerar;
   - vai no link depois do `#`, então não chega ao servidor nem aos logs; a tela de cadastro preenche e apaga da barra de endereço.

   Sem convite válido não há cadastro de professor. Quem já tem conta entra normalmente com e-mail e senha.
2. **Endereços:**
   - `/professor/login`: entrar ou criar conta de professor (também há um link na tela de login do aluno)
   - `/professor`: painel com os treinos (copiar link, WhatsApp, editar, desativar, excluir)
   - `/professor/montar`: montar treino; `/professor/montar?id=N` edita
   - `/t/<token>`: um treino só
   - `/a/<token>`: **link do aluno**, com todos os treinos dele (A, B, C…) para escolher o do dia
3. **Como funciona o link:**
   - O token tem 43 caracteres aleatórios (256 bits); não dá para adivinhar.
   - Editar o treino mantém o mesmo link. Desativar faz o link mostrar "Este treino não está disponível"; ativar de novo libera.
   - Link desativado e link inexistente mostram a mesma mensagem, para não revelar qual é o caso.
   - A página do aluno não é guardada em cache nem indexada, e não envia o link para outros sites (`Referrer-Policy: no-referrer`).
   - O progresso do aluno (exercícios concluídos) fica salvo só no celular dele por 12 horas; se o professor editar o treino, o progresso recomeça.
4. **Link do aluno:** ao montar o treino, informe o aluno. Treinos do mesmo professor com o mesmo nome de aluno (sem diferenciar maiúsculas e espaços) ficam juntos num link único (`senky.alunos_professor`), que o professor envia uma vez só; treinos novos para esse aluno aparecem nele sozinhos. O painel agrupa os treinos por aluno, com "Copiar link do aluno", WhatsApp e "Desativar link do aluno" (os links de cada treino continuam valendo). Treino desativado some da lista do aluno. Treinos que já existiam com nome de aluno ganham o link ao rodar `sql/supabase.sql` de novo.
5. **Sessão:** professor e aluno usam a mesma sessão do navegador, com chaves separadas. Entrar como professor encerra a sessão de aluno naquele navegador, e vice-versa.
6. Séries, repetições e descanso do treino do professor são texto curto (até 20 caracteres), então valem "8-12", "60s", "até a falha" etc.

## Observações

- **Segurança no Supabase:** as tabelas ficam no schema `senky`, fora da API pública do Supabase, com RLS ligado e sem policy. Só o servidor do site, que conecta direto no banco, lê e grava. Não crie policies nem exponha o schema `senky` na Data API.
- Contas da 1.0 (SQL Server) não vêm junto. Para trazer, exporte `clientes` (nome, email, telefone, senha) e importe em `senky.clientes`; as senhas em bcrypt continuam valendo.
- Sessões ficam no banco (`senky.sessoes`): reiniciar o servidor não desloga ninguém. As vencidas são apagadas aos poucos, junto com novos logins.
- Ser administrador fica guardado na sessão por 5 minutos: tirar o `is_admin` no banco vale em até 5 minutos.
- Um exercício usado em treino de professor não pode ser apagado do banco (desativar com `ativo = false` continua funcionando, e ele segue aparecendo nos treinos já montados).
- Trapézio e Lombar só aparecem no filtro depois que houver exercícios cadastrados para eles.
- A ilustração reconhece os músculos pelo nome cadastrado na tabela `musculos`. Um músculo novo com outro nome continua funcionando nos cartões, mas não acende nada no desenho até ganhar uma zona em `public/js/corpo.js`.

## Esqueci minha senha

Aluno e professor têm "Esqueci minha senha" na tela de login. A pessoa informa o e-mail e recebe um link (`/recuperar-senha.html`) para criar uma senha nova. O link:

- vale **1 hora** e serve **uma vez**;
- o banco guarda só o hash do token (`senky.resets_senha`), nunca o link;
- o código vai depois do `#`, então não chega ao servidor nem aos logs;
- ao redefinir, as sessões abertas daquela conta são encerradas (quem estava logado com a senha antiga sai);
- a resposta é sempre a mesma, exista ou não a conta, para não revelar quais e-mails têm cadastro.

Para o e-mail sair, configure um SMTP (veja `.env.example`). O caminho gratuito é uma **senha de app do Gmail**: ative a verificação em 2 passos na conta Google, gere a senha em `myaccount.google.com/apppasswords` e preencha `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER` (o e-mail) e `SMTP_PASS` (a senha de app). Sem SMTP configurado, o pedido responde normalmente mas nenhum e-mail é enviado; `MAIL_TRANSPORT=console` mostra o link no log, só para teste.

## Publicar na Vercel

1. Rode `sql/supabase.sql` no projeto do Supabase (passo 1 acima).
2. Em *Settings > Environment Variables*, cadastre `SESSION_SECRET` e `DATABASE_URL` (e, para o "esqueci a senha" enviar e-mail, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `MAIL_FROM`) (a do *Transaction pooler*, porta 6543). Recomendado: `DB_CA_CERT` com o certificado do Supabase, para a conexão conferir o servidor do banco. Use segredos diferentes em Preview e Production, e não aponte o Preview para o banco de produção.
3. O `vercel.json` põe a função em Cleveland (`cle1`), ao lado do banco no Supabase (`us-east-2`, Ohio). Se o banco mudar de região, troque para a mais próxima dele: cada consulta paga a distância entre os dois (ex.: `sa-east-1` → `gru1`).
4. Depois do primeiro deploy, confira: `/` leva ao login, entrar funciona e continua logado ao recarregar algumas vezes, e `/t/<token>` abre o treino.

Como funciona: `api/index.js` importa o mesmo app do `npm start`; o `vercel.json` manda para ele toda rota que não for arquivo de `public/` (CSS e JS saem direto da CDN). As telas de `views/` vão junto com a função por causa do `includeFiles`.
