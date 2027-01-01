// Regenerate the frontend traceability matrix using the same catalog logic as the UI.
import ts from 'typescript';
import {readFileSync,writeFileSync} from 'node:fs';
const base=new URL('../',import.meta.url);
const json=readFileSync(new URL('src/modules/backend-catalog.generated.json',base),'utf8');
let source=readFileSync(new URL('src/modules/catalog.ts',base),'utf8')
  .replace('import rawCatalog from "./backend-catalog.generated.json";','const rawCatalog = '+json.trim()+';')
  .replace('import { ROLES, type Role } from "../api";','const ROLES = ["SUPER_ADMIN","SCHOOL_ADMIN","COORDINATOR","TEACHER","STUDENT","PARENT","CONTENT_REVIEWER","SUPPORT"] as const;');
const transpiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
export const catalog=await import('data:text/javascript;base64,'+Buffer.from(transpiled).toString('base64'));
if(process.argv[1]&&process.argv[1].endsWith('catalog-report.mjs')){
 const c=catalog, quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const lines=[['Method','Backend route','Module','Frontend status','Roles shown in frontend','Backend permission contract','Backend source','Source line','Request body','Query fields','Raw file upload','Recent reauthentication','Backend test reference']];
 for(const op of c.operations){
   const status=c.disposition(op);
   lines.push([op.method,op.path,c.groupOf(op),status,status==='workspace'?c.allowedRoles(op).join('; '):'',op.allowed,op.source,op.line,JSON.stringify(op.body??{}),JSON.stringify(op.query??{}),op.raw??false,op.stepUp??false,op.test]);
 }
 writeFileSync(new URL('API_COVERAGE.csv',base),lines.map(l=>l.map(quote).join(',')).join('\n')+'\n');
 const counts={};for(const op of c.operations){const s=c.disposition(op);counts[s]=(counts[s]??0)+1}
 console.log('Coverage counts:',counts);
 for(const r of ['STUDENT','PARENT','TEACHER','COORDINATOR','SCHOOL_ADMIN','CONTENT_REVIEWER','SUPER_ADMIN','SUPPORT'])console.log(r,c.available([r]).length);
}
