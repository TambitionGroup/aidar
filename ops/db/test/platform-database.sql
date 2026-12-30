-- TEST ONLY. Run inside the new database. pgvector is not a trusted extension outside the managed platform,
-- so the superuser installs it here. The bootstrap installs the other three.
create schema ext authorization aidar_owner;
create extension vector schema ext;
