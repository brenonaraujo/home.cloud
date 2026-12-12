-- HCS#73: papel próprio do n8n no Postgres compartilhado, sem superusuário.
--
-- NÃO roda sozinho. Executado em 2026-12-11 com n8n_user=n8n_app. Quem roda é o dono (ou um serviço one-off
-- revisado), conectado como um papel administrador do cluster, com psql >= 15
-- (usa \getenv). Idempotente: pode rodar de novo sem efeito colateral; a cada
-- rodada reafirma atributos, senha, posse e permissões.
--
-- Uso (a senha vem do ambiente; nunca em argumento, nunca no histórico):
--   export N8N_DB_PASSWORD=...          # mesmo valor que vai para a stack
--   psql -X -v ON_ERROR_STOP=1 \
--        -v n8n_user=n8n_app -v n8n_db=n8n_db \
--        -h <DB_HOST> -U <ADMIN_ROLE> -d postgres -f deploy/lab/n8n/create-role.sql
--
-- O que faz:
--   1. cria (ou ajusta) o papel :n8n_user com LOGIN e sem SUPERUSER, CREATEDB,
--      CREATEROLE, REPLICATION e BYPASSRLS; define a senha de N8N_DB_PASSWORD;
--   2. torna :n8n_user dono do banco :n8n_db, e só dele;
--   3. tira CONNECT/TEMP de PUBLIC nesse banco e dá CONNECT só ao n8n;
--   4. dentro de :n8n_db, passa ao n8n o schema public e todos os objetos dele
--      (tabelas, views, sequências soltas, funções e tipos).
-- O que NÃO faz (de propósito):
--   - não usa REASSIGN OWNED: ele moveria também bancos e objetos de outros
--     bancos que o papel antigo possua;
--   - não remove nem rebaixa o papel antigo. Isso é passo
--     separado, depois de o n8n subir com o papel novo e de confirmar que
--     nenhum outro serviço usa o papel antigo (tabela da leitura L1 da HCS#73).

\set ON_ERROR_STOP on

\if :{?n8n_user}
\else
  DO $$BEGIN RAISE EXCEPTION 'passe -v n8n_user=<papel do n8n>'; END$$;
\endif
\if :{?n8n_db}
\else
  \set n8n_db n8n_db
\endif

\getenv n8n_password N8N_DB_PASSWORD
\if :{?n8n_password}
\else
  DO $$BEGIN RAISE EXCEPTION 'exporte N8N_DB_PASSWORD antes de rodar'; END$$;
\endif

-- 1. Papel (cria se faltar, reafirma atributos sempre).
SELECT format('CREATE ROLE %I LOGIN', :'n8n_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'n8n_user')
\gexec

SELECT format(
  'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT PASSWORD %L',
  :'n8n_user', :'n8n_password')
\gexec

-- Recusa seguir se o papel ainda for superusuário (ex.: herdou de outro jeito).
SELECT NOT rolsuper AS papel_sem_superusuario FROM pg_roles WHERE rolname = :'n8n_user' \gset
\if :papel_sem_superusuario
\else
  DO $$BEGIN RAISE EXCEPTION 'o papel do n8n continua SUPERUSER; parei'; END$$;
\endif

-- 2. Banco: existe? dono = n8n.
SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'n8n_db') AS banco_existe \gset
\if :banco_existe
\else
  DO $$BEGIN RAISE EXCEPTION 'o banco do n8n nao existe; este script nao cria banco'; END$$;
\endif

SELECT format('ALTER DATABASE %I OWNER TO %I', :'n8n_db', :'n8n_user')
\gexec

-- 3. Só o n8n conecta nesse banco (o administrador, superusuário, continua entrando).
SELECT format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', :'n8n_db')
\gexec
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', :'n8n_db', :'n8n_user')
\gexec

-- 4. Objetos dentro do banco do n8n.
\connect :"n8n_db"

SELECT format('ALTER SCHEMA public OWNER TO %I', :'n8n_user')
\gexec

-- Tabelas, tabelas particionadas, views, views materializadas e tabelas externas
-- (as sequências de colunas serial/identity acompanham a tabela).
SELECT format('ALTER TABLE %I.%I OWNER TO %I', n.nspname, c.relname, :'n8n_user')
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND pg_get_userbyid(c.relowner) <> :'n8n_user'
\gexec

-- Sequências soltas (sem dono por coluna).
SELECT format('ALTER SEQUENCE %I.%I OWNER TO %I', n.nspname, c.relname, :'n8n_user')
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'S'
  AND pg_get_userbyid(c.relowner) <> :'n8n_user'
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d
    WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid
      AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i'))
\gexec

-- Funções e procedimentos.
SELECT format('ALTER ROUTINE %I.%I(%s) OWNER TO %I',
              n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), :'n8n_user')
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND pg_get_userbyid(p.proowner) <> :'n8n_user'
  AND NOT EXISTS (SELECT 1 FROM pg_depend d
                  WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
\gexec

-- Tipos próprios (enum, domínio, composto solto, range), fora os de extensão.
SELECT format('ALTER TYPE %I.%I OWNER TO %I', n.nspname, t.typname, :'n8n_user')
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
  AND t.typtype IN ('e', 'd', 'r', 'c')
  AND (t.typtype <> 'c' OR (SELECT c.relkind FROM pg_class c WHERE c.oid = t.typrelid) = 'c')
  AND pg_get_userbyid(t.typowner) <> :'n8n_user'
  AND NOT EXISTS (SELECT 1 FROM pg_depend d
                  WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e')
\gexec

-- Conferência: deve sair 0 objetos com outro dono e o papel sem superusuário.
SELECT
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
       AND pg_get_userbyid(c.relowner) <> :'n8n_user') AS objetos_com_outro_dono,
  (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) AS dono_do_banco,
  (SELECT rolsuper FROM pg_roles WHERE rolname = :'n8n_user') AS papel_super;
