// src/의 규칙과 연결을 js/sim.js, js/online.js로 묶는다: node tools/build.mjs <esbuild가 있는 node_modules>
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const root = path.resolve(import.meta.dirname, '..'), at = (...p) => path.join(root, ...p);
const { build } = await import(pathToFileURL(path.join(process.argv[2], 'esbuild/lib/main.js')).href).then((m) => m.default || m);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
// 규칙이나 포켓몬 계산이 다르면 두 사람의 경기가 어긋난다. 그 파일들의 지문이 같은 사람끼리만 만난다
const same = [...walk(at('src')), at('js/data.js'), at('js/skills.js')].sort();
const version = createHash('md5').update(same.map((f) => fs.readFileSync(f, 'utf8').replace(/\?v=\d+/g, '')).join('\n')).digest('hex').slice(0, 6);
const go = (from, to) => build({ entryPoints: [at(from)], bundle: true, minify: true, format: 'esm', charset: 'utf8', define: { SIMV: JSON.stringify(version) }, outfile: at(to), logLevel: 'warning', banner: { js: '// src/에서 만든 파일이다. 고칠 때는 src/를 고치고 tools/build.mjs를 돌린다' } });
await go('src/index.js', 'js/sim.js'); await go('src/online/index.js', 'js/online.js');
console.log('규칙 버전', version);
