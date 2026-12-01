# Hosting v9 — 1 December 2026

This release keeps the latest main-branch application and adds separate packages
for an existing-site update and a fresh host. Private setup files stay outside
public_html. No credentials, customer data or local private uploads are packaged.

Run `powershell -File scripts/package-hosting-v9.ps1` from a clean release checkout
with Node dependencies installed. Outputs and SHA-256 files are written under
production-package. The fresh-host manifest records file hashes and START-HERE.txt
records the source commit. Move previous output aside before rerunning.

Existing-site updates preserve the real database and all private files. A fresh
installation uses an empty database, the private schema and catalogue defaults.
Migration requires restoring the real database and private uploads from the old
host. Do not import the historical clean SQL over an existing database.

The service-worker cache version advances to v15. Two stale direct-sales test
expectations now match unified sales reports and the finance report's row layout.

Validation: production build and direct-sales, report, sales-directory and product
cost model checks. PHP lint, database integration and live-host behavior require
verification on a host with PHP/MySQL. The Apache config targets camymarket.com
and includes a cPanel PHP 8.4 handler; match that handler to the host configuration.
