import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), base=path.join(source,'production-package'), release=path.join(base,'new-hosting-v9')
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim()
if(fs.existsSync(release)) throw Error('Output already exists: '+release)
const copy=(a,b)=>{fs.mkdirSync(path.dirname(b),{recursive:true});fs.cpSync(a,b,{recursive:true})}
copy(path.join(source,'dist'),path.join(release,'public_html'))
copy(path.join(source,'api'),path.join(release,'public_html/api'))
copy(path.join(source,'database/schema.sql'),path.join(release,'private/schema.sql'))
copy(path.join(source,'.env.production.example'),path.join(release,'private/camy.env.example'))
for(const name of ['demo_catalog.json','camy_price_list.json']) copy(path.join(source,'database',name),path.join(release,'private/catalogue',name))
for(const name of ['sessions','nic','receipts','product-media']) fs.mkdirSync(path.join(release,'private',name),{recursive:true})
const instructions=`CAMY NEW HOSTING / MIGRATION PACKAGE - 2026-12-01 (V9)
Source: anulmethnula/CAMY-Entrepreneurs-DIGITAL-PLATFORM main
Commit: ${commit}

This package targets camymarket.com on Apache/cPanel with PHP 8.1+,
pdo_mysql, mbstring, json, fileinfo, openssl, session and MySQL/MariaDB.
The root .htaccess contains a cPanel ea-php84 handler. Use cPanel's PHP
selector and its generated handler if your hosting uses another PHP version.
For another domain, update .htaccess, HTML metadata, robots.txt, sitemap.xml,
manifest and CAMY_PUBLIC_URL before deployment.

FRESH EMPTY INSTALLATION:
1. Create an EMPTY database and dedicated user with ALL PRIVILEGES.
2. Upload CONTENTS of public_html/ into the domain document root.
3. Upload private/ OUTSIDE the document root, as its sibling.
4. Copy private/camy.env.example to private/camy.env. Replace all placeholders,
   set absolute private/schema/catalogue paths, database credentials and a
   unique temporary CAMY_BOOTSTRAP_PASSWORD (at least 12 characters).
5. PHP must read the schema/catalogue and write private storage. Use 0600 for
   camy.env when supported. Set request/upload limits to at least 32 MB.
6. The API creates tables from private/schema.sql and additive API migrations.
   No database dump is imported. Fresh catalogue uses repository price-list
   defaults with zero stock; review prices, stock and credit tiers before use.
7. Check /api/health, sign in as admin@camy.lk using your bootstrap password,
   change the password, then remove CAMY_BOOTSTRAP_PASSWORD from camy.env.
8. Verify registration, permissions, orders, finance, uploads and image loading.

MIGRATING AN EXISTING INSTALLATION:
Back up and restore the REAL database and ALL private files, including
camy.env, catalogue data, product-media, NIC files and receipts. Update paths
and database credentials for the new host. Preserve private files and uploads;
do not overwrite them with this fresh-install template. Do not reset/import
clean SQL over an existing business database. Upload public_html contents and
test before changing DNS. Retain the old host until migration is verified.

Review status: React build succeeded and matches the submitted v8 build.
Four JavaScript model/report checks passed (two stale test expectations fixed).
PHP lint, MySQL integration and live-host checks could not be run here.
This is a prepared package, not a verified live deployment.
No production credentials or customer records are included.
`
fs.writeFileSync(path.join(release,'START-HERE.txt'),instructions)
const files=[]
function walk(dir,prefix=''){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const rel=prefix+entry.name,full=path.join(dir,entry.name);if(entry.isDirectory())walk(full,rel+'/');else files.push({file:rel,sha256:crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')})}}
walk(release)
for(const file of files){if(/(?:^|\/)(?:\.git|node_modules|src|camy\.env)(?:\/|$)/.test(file.file))throw Error('Unexpected private/development file: '+file.file)}
fs.writeFileSync(path.join(release,'MANIFEST.json'),JSON.stringify(files,null,2))
console.log(JSON.stringify({files:files.length,release,commit}))
