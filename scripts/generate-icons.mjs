import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const packageRoot = new URL('node_modules/lucide-static/', root);
const nodes = JSON.parse(await readFile(new URL('icon-nodes.json', packageRoot), 'utf8'));
const { version } = JSON.parse(await readFile(new URL('package.json', packageRoot), 'utf8'));
const license = await readFile(new URL('LICENSE', packageRoot), 'utf8');
const selected = {
 grid:'layout-dashboard', layers:'layers', workflow:'workflow', activity:'activity',
 external:'external-link', settings:'settings', logout:'log-out', shield:'shield-check',
 menu:'menu', close:'x', arrow:'arrow-right', refresh:'refresh-cw', plus:'plus',
 search:'search', check:'check', warn:'triangle-exclamation-point', server:'server', star:'star',
 users:'users', download:'download', terminal:'square-terminal', globe:'globe',
 clock:'clock', lock:'lock-keyhole', heart:'heart', pulse:'heart-pulse',
 play:'play', stop:'square',
 smartphone:'smartphone', commit:'git-commit-horizontal', flask:'flask-conical', calendar:'calendar-days',
 trash:'trash', edit:'pencil', monitor:'monitor', sun:'sun', moon:'moon',
 sparkles:'sparkles', bug:'bug', gauge:'gauge', palette:'palette', languages:'languages', dollar:'badge-dollar-sign',
 tag:'tag', code:'code', testtube:'test-tube-diagonal', book:'book-open', megaphone:'megaphone', undo:'undo-2',
 rocket:'rocket', chevron:'chevron-down', branch:'git-branch', apple:'apple', package:'package', hammer:'hammer', trending:'trending-up', user:'user', apps:'layout-grid', dbbackup:'database-backup', circle:'circle', circlecheck:'circle-check', checks:'check-check', wrench:'wrench', plane:'plane', repo:'folder-git-2', bot:'bot', receipt:'receipt', userplus:'user-plus', hourglass:'hourglass', userminus:'user-minus', cancel:'circle-x',
};
const attribute = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const icons = Object.fromEntries(Object.entries(selected).map(([name, source]) => {
 if(!nodes[source])throw new Error(`Missing Lucide icon: ${source}`);
 return [name,nodes[source].map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>`${k}="${attribute(v)}"`).join(' ')}/>`).join('')];
}));
// The project paddle is an existing Smashy brand mark, separate from the UI icon set.
icons.paddle='<path d="M15.5 15.5c3-1.3 5.2-4.8 3-9s-6.6-5-10-3-5 6.8-2.7 10L3 18l3 3 4.5-3.8c1.8.6 3.5.1 5-1.7Z"/><path d="m6 9 10 7"/><circle cx="20" cy="20" r="2"/>';
const source = new URL('src/main/resources/web/app.js', root);
const script = await readFile(source, 'utf8');
const start = script.indexOf('// BEGIN GENERATED ICONS');
const end = script.indexOf('// END GENERATED ICONS');
if(start<0||end<start)throw new Error('Icon generation markers missing');
const output = `// BEGIN GENERATED ICONS — npm run icons; do not edit glyphs manually.\n/* Lucide ${version}: https://lucide.dev\n${license.trim()}\n*/\nconst icons = ${JSON.stringify(icons,null,1)};\nconst icon = name => {\n const key=Object.hasOwn(icons,name)?name:'layers';\n return \`<svg class="lucide lucide-\${key}" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">\${icons[key]}</svg>\`;\n};\n`;
await writeFile(source, script.slice(0,start)+output+script.slice(end));
console.log(`Generated ${Object.keys(icons).length} self-hosted icons from Lucide ${version}.`);
