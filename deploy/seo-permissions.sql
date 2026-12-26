-- Run as the database owner after migrations. Set the password separately via \password.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seo_agent') THEN
        CREATE ROLE seo_agent LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
END $$;
GRANT USAGE ON SCHEMA public TO seo_agent;
GRANT SELECT, INSERT, UPDATE ON seo_changes, seo_snapshots, seo_usage, seo_state TO seo_agent;
GRANT USAGE ON SEQUENCE seo_changes_id_seq, seo_usage_id_seq, articles_id_seq TO seo_agent;
GRANT SELECT (source, landing_path, landing_host, created_at) ON tutor_leads TO seo_agent;
GRANT SELECT ON subjects TO seo_agent;
GRANT SELECT, INSERT, UPDATE (is_published, published_on, updated_on, updated_at)
    ON articles TO seo_agent;
COMMIT;
