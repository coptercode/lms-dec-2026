-- Runs automatically on first PostgreSQL container initialization.
-- Creates the dedicated automated test database alongside POSTGRES_DB (lms).
SELECT 'CREATE DATABASE lms_test OWNER lms'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_test')\gexec
