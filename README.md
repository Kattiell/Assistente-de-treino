# SENKY 2.0

Gerador de treinos. Node 20+ e SQL Server (banco SENKY).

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
src/db.js                 conexão com o SQL Server (pool único)
src/util.js               validação e montagem segura de consultas
src/middleware/auth.js    login obrigatório e checagem de administrador
src/routes/auth.js        cadastro, login, logout e /api/me
src/routes/treino.js      esquemas, grupamentos, músculos e montagem do treino
src/routes/exercicios.js  cadastro de exercício (administrador)
src/routes/professor-auth.js     cadastro, login e logout do professor
src/routes/professor-treinos.js  biblioteca de exercícios e CRUD dos treinos do professor
src/routes/publico.js     treino aberto pelo link do aluno (sem login)
sql/01-migracao-2.0.sql   cria e ajusta as tabelas (pode rodar mais de uma vez)
sql/02-professor.sql      tabelas do professor e dos treinos com link (pode rodar mais de uma vez)
views/                    telas: objetivo, treino, exercicios, professor-*, treino-publico
public/                   login-cadastro.html, css/ e js/ (corpo.js e corpo.css: ilustração do corpo;
                          treino-player.js: animação de concluir exercício, usada pelo aluno e pelo link)
```

## Como colocar para rodar

1. **Banco:** faça backup e rode `sql/01-migracao-2.0.sql` no SSMS (banco SENKY). No fim ele lista os exercícios com músculo e esquemas, para conferência. Se aparecer erro em vermelho, pare e leia a mensagem.
2. **Administrador:** no SSMS, execute com o seu e-mail:
   `UPDATE dbo.clientes SET IS_ADMIN = 1 WHERE EMAIL = 'seu@email.com';`
3. **Configuração:** copie `.env.example` para `.env` e preencha (servidor, usuário `svc_senky_web`, senha e `SESSION_SECRET`).
4. **Instalar e subir:**
   ```
   npm install
   npm start
   ```
   Abra http://localhost:3000

## Perfil professor

1. **Banco:** rode `sql/02-professor.sql` no SSMS, depois do `01`.
2. **Convite:** no `.env`, defina `PROFESSOR_CONVITE` com um código e passe só para os professores que podem criar conta. Sem esse valor, o cadastro de professor fica fechado (o login continua funcionando).
3. **Endereços:**
   - `/professor/login`: entrar ou criar conta de professor (também há um link na tela de login do aluno)
   - `/professor`: painel com os treinos (copiar link, WhatsApp, editar, desativar, excluir)
   - `/professor/montar`: montar treino; `/professor/montar?id=N` edita
   - `/t/<token>`: o que o aluno abre
4. **Como funciona o link:**
   - O token tem 43 caracteres aleatórios (256 bits); não dá para adivinhar.
   - Editar o treino mantém o mesmo link. Desativar faz o link mostrar "Este treino não está disponível"; ativar de novo libera.
   - Link desativado e link inexistente mostram a mesma mensagem, para não revelar qual é o caso.
   - A página do aluno não é guardada em cache nem indexada, e não envia o link para outros sites (`Referrer-Policy: no-referrer`).
   - O progresso do aluno (exercícios concluídos) fica salvo só no celular dele por 12 horas; se o professor editar o treino, o progresso recomeça.
5. **Sessão:** professor e aluno usam a mesma sessão do navegador, com chaves separadas. Entrar como professor encerra a sessão de aluno naquele navegador, e vice-versa.
6. Séries, repetições e descanso do treino do professor são texto curto (até 20 caracteres), então valem "8-12", "60s", "até a falha" etc.

## Observações

- Contas já cadastradas continuam valendo se a senha foi guardada com bcrypt (a 1.0 usava `bcryptjs`). Se algum login antigo falhar, crie a conta de novo.
- O script SQL supõe que o ID de `exercicios` é auto-incremento e que os 19 exercícios originais existem com os mesmos nomes. Se não, ele para e explica o que verificar.
- Sessões ficam em memória: reiniciar o servidor desloga todo mundo (suficiente para desenvolvimento).
- Um exercício usado em treino de professor não pode ser apagado do banco (desativar com `ATIVO = 0` continua funcionando, e ele segue aparecendo nos treinos já montados).
- Trapézio e Lombar só aparecem no filtro depois que houver exercícios cadastrados para eles.
- A ilustração reconhece os músculos pelo nome cadastrado na tabela `musculos`. Um músculo novo com outro nome continua funcionando nos cartões, mas não acende nada no desenho até ganhar uma zona em `public/js/corpo.js`.
