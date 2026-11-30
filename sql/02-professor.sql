/* =====================================================================
   SENKY - perfil PROFESSOR
   Cria: professores, treinos_professor, treinos_professor_itens

   Rode DEPOIS do 01-migracao-2.0.sql.
   Como usar: abra no SSMS, confira que o banco e o SENKY e execute (F5).
   Faca um backup antes. Pode ser executado mais de uma vez.
   ===================================================================== */
USE SENKY;
GO

/* 1) professores (separado de clientes: ser aluno nao da acesso de professor) */
IF OBJECT_ID('dbo.professores', 'U') IS NULL
    CREATE TABLE dbo.professores (
        ID        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_professores PRIMARY KEY,
        NOME      NVARCHAR(100) NOT NULL,
        EMAIL     VARCHAR(100)  NOT NULL CONSTRAINT UQ_professores_email UNIQUE,
        TELEFONE  VARCHAR(20)   NOT NULL,
        SENHA     VARCHAR(100)  NOT NULL,             -- hash bcrypt
        ATIVO     BIT           NOT NULL CONSTRAINT DF_professores_ativo DEFAULT 1,
        CRIADO_EM DATETIME2(0)  NOT NULL CONSTRAINT DF_professores_criado DEFAULT SYSUTCDATETIME()
    );
GO

/* 2) treinos montados pelo professor. TOKEN = parte final do link publico /t/<token> */
IF OBJECT_ID('dbo.treinos_professor', 'U') IS NULL
    CREATE TABLE dbo.treinos_professor (
        ID            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_treinos_professor PRIMARY KEY,
        PROFESSOR_ID  INT            NOT NULL CONSTRAINT FK_tp_professor REFERENCES dbo.professores (ID),
        TOKEN         VARCHAR(64)    NOT NULL CONSTRAINT UQ_tp_token UNIQUE,
        NOME          NVARCHAR(100)  NOT NULL,
        ALUNO_NOME    NVARCHAR(100)  NULL,
        OBSERVACOES   NVARCHAR(1000) NULL,
        ESQUEMA_BASE  VARCHAR(50)    NULL,              -- so para pre-preencher e para a cor da pagina
        ATIVO         BIT            NOT NULL CONSTRAINT DF_tp_ativo DEFAULT 1,
        CRIADO_EM     DATETIME2(0)   NOT NULL CONSTRAINT DF_tp_criado DEFAULT SYSUTCDATETIME(),
        ATUALIZADO_EM DATETIME2(0)   NOT NULL CONSTRAINT DF_tp_atualizado DEFAULT SYSUTCDATETIME()
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_tp_professor' AND object_id = OBJECT_ID('dbo.treinos_professor'))
    CREATE INDEX IX_tp_professor ON dbo.treinos_professor (PROFESSOR_ID, ATUALIZADO_EM DESC);
GO

/* 3) exercicios de cada treino, na ordem definida pelo professor.
      Sem cascade para exercicios: um exercicio usado em treino nao pode ser apagado. */
IF OBJECT_ID('dbo.treinos_professor_itens', 'U') IS NULL
    CREATE TABLE dbo.treinos_professor_itens (
        ID           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_tp_itens PRIMARY KEY,
        TREINO_ID    INT           NOT NULL CONSTRAINT FK_tpi_treino REFERENCES dbo.treinos_professor (ID) ON DELETE CASCADE,
        EXERCICIO_ID INT           NOT NULL CONSTRAINT FK_tpi_exercicio REFERENCES dbo.exercicios (ID),
        ORDEM        INT           NOT NULL,
        SERIES       NVARCHAR(20)  NOT NULL,
        REPETICOES   NVARCHAR(20)  NOT NULL,
        DESCANSO     NVARCHAR(20)  NOT NULL,
        OBSERVACAO   NVARCHAR(300) NULL
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_tpi_treino' AND object_id = OBJECT_ID('dbo.treinos_professor_itens'))
    CREATE INDEX IX_tpi_treino ON dbo.treinos_professor_itens (TREINO_ID, ORDEM);
GO

/* 4) permissoes do usuario de servico da aplicacao */
GRANT SELECT, INSERT, UPDATE         ON dbo.professores             TO svc_senky_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.treinos_professor       TO svc_senky_web;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.treinos_professor_itens TO svc_senky_web;
GO

/* 5) conferencia */
SELECT t.name AS TABELA, SUM(p.rows) AS LINHAS
FROM sys.tables t
JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
WHERE t.name IN ('professores', 'treinos_professor', 'treinos_professor_itens')
GROUP BY t.name;
GO
