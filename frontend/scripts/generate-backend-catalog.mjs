/**
 * Generate read-only frontend API metadata from a Karthi backend checkout.
 * Usage: node scripts/generate-backend-catalog.mjs /path/to/lms-backend
 * No backend files or secrets are read/modified beyond route/schema/manifest/Prisma declarations.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const backend = path.resolve(process.argv[2] || '../../inspect/lms-backend');
const manifestFile = path.join(backend,'src/shared/rbac/route-permissions.ts');
const manifestText = fs.readFileSync(manifestFile,'utf8');
const manifest = [...manifestText.matchAll(/\{ method: '([^']+)', path: '([^']+)', allowed: '([^']*)', provingTest: '([^']*)' \}/g)].map(m=>({method:m[1],path:m[2].replace(/\/$/,'') || '/',allowed:m[3],test:m[4]}));
const sourceFiles = new Map();
function walk(dir) { for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else if(f.endsWith('.ts'))sourceFiles.set(f,ts.createSourceFile(f,fs.readFileSync(f,'utf8'),ts.ScriptTarget.Latest,true));} }
walk(path.join(backend,'src/modules'));
const sharedDir=path.join(backend,'src/shared');
walk(sharedDir);
const enums = Object.fromEntries([...fs.readFileSync(path.join(backend,'prisma/schema.prisma'),'utf8').matchAll(/enum\s+(\w+)\s*\{([^}]+)\}/g)].map(m=>[m[1],m[2].split(/\r?\n/).map(s=>s.trim()).filter(s=>/^[A-Z][A-Z0-9_]*(\s|$)/.test(s)).map(s=>s.split(/\s+/)[0])]));
function literal(e) {
 if(!e)return undefined;
 if(ts.isStringLiteralLike(e))return e.text;
 if(ts.isNumericLiteral(e))return Number(e.text);
 if(e.kind===ts.SyntaxKind.TrueKeyword)return true;
 if(e.kind===ts.SyntaxKind.FalseKeyword)return false;
 if(e.kind===ts.SyntaxKind.NullKeyword)return null;
 if(ts.isArrayLiteralExpression(e))return e.elements.map(literal);
 return undefined;
}
const decls=new Map(), imports=new Map();
for(const [file,sf] of sourceFiles){
 const vars=new Map(), im=new Map();
 sf.forEachChild(n=>{
  if(ts.isVariableStatement(n))for(const d of n.declarationList.declarations)if(ts.isIdentifier(d.name)&&d.initializer)vars.set(d.name.text,d.initializer);
  if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)&&n.importClause?.namedBindings&&ts.isNamedImports(n.importClause.namedBindings)){
   const target=path.resolve(path.dirname(file),n.moduleSpecifier.text.replace(/\.js$/,'.ts'));
   for(const el of n.importClause.namedBindings.elements)im.set(el.name.text,[target,(el.propertyName||el.name).text]);
  }
 });decls.set(file,vars);imports.set(file,im);
}
function field(e,file,seen=new Set()){
 if(!e)return {type:'unknown'};
 if(ts.isIdentifier(e)){
  const key=file+':'+e.text;if(seen.has(key))return {type:'unknown'};
  const next=new Set(seen).add(key);
  const local=decls.get(file)?.get(e.text);if(local)return field(local,file,next);
  const imp=imports.get(file)?.get(e.text);if(imp){const d=decls.get(imp[0])?.get(imp[1]);if(d)return field(d,imp[0],next);}
  return {type:'unknown',source:e.text};
 }
 if(!ts.isCallExpression(e)||!ts.isPropertyAccessExpression(e.expression))return {type:'unknown'};
 const method=e.expression.name.text, recv=e.expression.expression, args=e.arguments;
 const root=recv.getText() === 'z'||recv.getText() === 'z.coerce'||recv.getText()==='z.iso';
 if(root){
  if(method==='object'&&args[0]&&ts.isObjectLiteralExpression(args[0])){
   const fields={};for(const p of args[0].properties)if(ts.isPropertyAssignment(p))fields[p.name.getText().replace(/^['"]|['"]$/g,'')]=field(p.initializer,file,seen);
   return {type:'object',fields};
  }
  if(method==='array')return {type:'array',item:field(args[0],file,seen)};
  if(method==='enum'||method==='nativeEnum'){
   const vals=literal(args[0]) ?? enums[args[0]?.getText()];
   return vals?.length?{type:'enum',options:vals}:{type:'string',source:args[0]?.getText()};
  }
  if(method==='literal')return {type:'literal',value:literal(args[0])};
  if(method==='union')return {type:'unknown',source:'union'};
  if(method==='record')return {type:'unknown',source:'record'};
  if(['string','email','url','uuid','datetime','date','time','number','boolean','unknown','any','int'].includes(method)){
   return {type:method==='any'?'unknown':method==='int'?'number':method,...(method==='int'?{integer:true}:{})};
  }
  if(method==='preprocess')return field(args[1],file,seen);
  return {type:'unknown',source:method};
 }
 const f=field(recv,file,seen);
 if(method==='optional'||method==='nullish')return {...f,optional:true,...(method==='nullish'?{nullable:true}:{})};
 if(method==='nullable')return {...f,nullable:true};
 if(method==='default'||method==='prefault')return {...f,optional:true,default:literal(args[0])};
 if(method==='partial'&&f.type==='object')return {...f,fields:Object.fromEntries(Object.entries(f.fields||{}).map(([k,v])=>[k,{...v,optional:true}]))};
 if(method==='extend'&&args[0]&&ts.isObjectLiteralExpression(args[0])){const extra={};for(const p of args[0].properties)if(ts.isPropertyAssignment(p))extra[p.name.getText().replace(/^['"]|['"]$/g,'')]=field(p.initializer,file,seen);return {...f,type:'object',fields:{...f.fields,...extra}};}
 if((method==='omit'||method==='pick')&&f.type==='object'&&args[0]&&ts.isObjectLiteralExpression(args[0])){
  const keys=args[0].properties.map(p=>p.name?.getText().replace(/^['"]|['"]$/g,''));
  return {...f,fields:Object.fromEntries(Object.entries(f.fields||{}).filter(([k])=>method==='omit'?!keys.includes(k):keys.includes(k)))};
 }
 if(method==='merge'){const n=field(args[0],file,seen);return {...f,type:'object',fields:{...f.fields,...n.fields}};}
 if(method==='min'||method==='max'||method==='length')return {...f,[method]:literal(args[0])};
 if(method==='int')return {...f,integer:true};
 if(method==='email'||method==='uuid'||method==='url'||method==='datetime')return {...f,type:method};
 if(method==='positive')return {...f,min:0,exclusiveMin:true};
 if(method==='nonnegative')return {...f,min:0};
 return f;
}
const maps={
 identity:{authRouter:'auth',usersRouter:'users',guardianLinksRouter:'guardian-links'},
 workflows:{assignmentsRouter:'assignments',timetableRouter:'timetable',attendanceRouter:'attendance',notificationsRouter:'notifications'},
 analytics:{dashboardsRouter:'dashboards',analyticsRouter:'analytics',exportsRouter:'exports',interventionsRouter:'interventions',practicalsRouter:'practicals',portfoliosRouter:'portfolios'},
 platform:{platformRouter:'platform',dataRequestsRouter:'data-requests',supportRouter:'support'},
 mfa:{mfaRouter:'auth/mfa',adminMfaResetRouter:'platform/users'},
};
function traverse(n,cb){cb(n);n.forEachChild(c=>traverse(c,cb));}
const routes=new Map(), summaries=new Map();
for(const [file,sf] of sourceFiles){
 const basename=path.basename(file);
 if(basename.endsWith('.schema.ts'))traverse(sf,n=>{
  if(!ts.isCallExpression(n)||!ts.isPropertyAccessExpression(n.expression)||n.expression.name.text!=='registerPath')return;
  const argv=n.arguments[0];if(!argv||!ts.isObjectLiteralExpression(argv))return;
  const obj=Object.fromEntries(argv.properties.filter(ts.isPropertyAssignment).map(p=>[p.name.getText(),literal(p.initializer)]));
  if(obj.method&&obj.path&&obj.summary)summaries.set(obj.method.toUpperCase()+' '+obj.path.replace(/\{(\w+)\}/g,':$1').replace(/\/$/,''),obj.summary);
 });
 if(!basename.endsWith('.routes.ts'))continue;
 const module=basename.replace('.routes.ts','');
 traverse(sf,n=>{
  if(!ts.isCallExpression(n)||!ts.isPropertyAccessExpression(n.expression))return;
  const verb=n.expression.name.text.toUpperCase(), receiver=n.expression.expression.getText();
  if(!['GET','POST','PUT','PATCH','DELETE'].includes(verb)||receiver!=='router'&&!receiver.endsWith('Router'))return;
  const sub=literal(n.arguments[0]);if(typeof sub!=='string')return;
  const prefix=module==='health'?'/health':'/api/v1/'+(maps[module]?.[receiver]||(module==='tutor-assistant'?'ai/assistant':module));
  const full=(prefix+(sub==='/'?'':sub)).replace(/\/$/,'');
  const key=verb+' '+full;let body,query,stepUp=false;
  const txt=n.getText();let raw=/express\.raw\(/.test(txt);
  for(const a of n.arguments.slice(1)){
   if(a.getText()==='requireRecentReauth'||a.getText()==='requireReauth')stepUp=true;
   traverse(a,x=>{
    if(ts.isCallExpression(x)&&ts.isPropertyAccessExpression(x.expression)&&['parse','safeParse'].includes(x.expression.name.text)){
     const arg=x.arguments[0]?.getText()||'';
     if(arg.startsWith('req.body'))body=field(x.expression.expression,file);
     if(arg.startsWith('req.query'))query=field(x.expression.expression,file);
    }
   });
  }
  if(!query){
   const qs=new Set([...txt.matchAll(/req\.query(?:\[['"](\w+)['"]\]|\.(\w+))/g)].map(m=>m[1]||m[2]));
   if(qs.size)query={type:'object',fields:Object.fromEntries([...qs].map(k=>[k,{type:'string',optional:true}]))};
  }
  if(!body&&!raw&&verb!=='GET'&&/req\.body\b/.test(txt))body={type:'unknown',source:'body handled directly'};
  routes.set(key,{body,query,raw,stepUp,source:path.relative(backend,file).replaceAll('\\','/'),line:sf.getLineAndCharacterOfPosition(n.getStart()).line+1});
 });
}
const out=manifest.map(e=>({...e,...(routes.get(e.method+' '+e.path)||{}),summary:summaries.get(e.method+' '+e.path)}));
const diff=[...routes.keys()].filter(k=>!manifest.some(m=>m.method+' '+m.path===k));
for(const key of diff.filter(k=>k.includes('/ai/assistant/'))){const [method,path]=key.split(' ');out.push({method,path,allowed:'Authenticated school-scoped; student workspace',...routes.get(key)});}
const remaining=diff.filter(k=>!k.includes('/ai/assistant/'));if(remaining.length)console.warn('Unlisted source routes',remaining);
// Health and root docs are mounted in app.ts, not module files.
console.log('Manifest',manifest.length,'source matches',out.filter(r=>r.source).length,'typed bodies',out.filter(r=>r.body?.type==='object').length,'direct/raw',out.filter(r=>r.raw).length,'query definitions',out.filter(r=>r.query).length);
fs.writeFileSync(new URL('../src/modules/backend-catalog.generated.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
