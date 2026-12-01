import fs from 'node:fs'
const dest='artifacts/release-v9/'
fs.copyFileSync('artifacts/hosting-review-2026-12-01/merged-source/scripts/test-direct-sales-model.mjs',dest+'scripts/test-direct-sales-model.mjs')
let s=fs.readFileSync('artifacts/hosting-review-2026-12-01/prepare-package.mjs','utf8')
s=s.replace("import crypto from 'node:crypto'","import crypto from 'node:crypto'\nimport {fileURLToPath} from 'node:url'\nimport {execFileSync} from 'node:child_process'")
const start=s.indexOf('const root='),end=s.indexOf('const copy=')
s=s.slice(0,start)+`const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'), base=path.join(source,'production-package'), release=path.join(base,'new-hosting-v9')
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim()
if(fs.existsSync(release)) throw Error('Output already exists: '+release)
`+s.slice(end)
s=s.replace('CAMY NEW HOSTING / MIGRATION PACKAGE - 2026-12-01','CAMY NEW HOSTING / MIGRATION PACKAGE - 2026-12-01 (V9)').replace('Commit: 25375e0974d3611422b4fa048714b40565dc9529','Commit: ${commit}').replace('one stale test expectation fixed','two stale test expectations fixed')
s=s.slice(0,s.indexOf("fs.writeFileSync(path.join(base,'REVIEW.txt')"))+"console.log(JSON.stringify({files:files.length,release,commit}))\n"
fs.writeFileSync(dest+'scripts/prepare-new-hosting.mjs',s)
for(const p of ['scripts/package-hosting-update.py','public/sw.js']){
 const q=dest+p
 fs.writeFileSync(q,fs.readFileSync(q,'utf8').replaceAll('v8','v9').replaceAll('(V8)','(V9)').replaceAll('camy-mobile-v14-simple-payment-status','camy-mobile-v15-hosting-release'))
}
