import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/app/api/pos/v2/station/[...path]/route.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {POST}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const url='http://localhost:3110/api/pos/v2/station/';
function request(path,body,origin='http://localhost:3110'){return new Request(url+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});}
test('workspace proxy forwards station body without account cookies or authorization and supports bounded full-cart payloads',async()=>{
 const prior={enabled:process.env.TINDIO_TSO_5_WEB_ENABLED,backend:process.env.TINDIO_STATION_BACKEND_URL,fetch:globalThis.fetch};
 process.env.TINDIO_TSO_5_WEB_ENABLED='true';process.env.TINDIO_STATION_BACKEND_URL='http://127.0.0.1:3106';let sent;
 globalThis.fetch=async(target,options)=>{sent={target:String(target),options};return Response.json({ok:true,kind:'REFERENCE',data:'x'.repeat(70000)});};
 try{const body={device:{secret:'synthetic-device-only'},operation:{action:'checkout',items:'x'.repeat(20000)}};
 const req=request('workspace',body);req.headers.set('authorization','Bearer must-not-forward');req.headers.set('cookie','account=must-not-forward');
 const response=await POST(req,{params:Promise.resolve({path:['workspace']})});assert.equal(response.status,200);assert.equal((await response.json()).data.length,70000);assert.equal(sent.target,'http://127.0.0.1:3106/api/pos/v2/station/workspace');assert.deepEqual(JSON.parse(sent.options.body),body);assert.equal(sent.options.headers.authorization,undefined);assert.equal(sent.options.headers.cookie,undefined);assert.equal(sent.options.cache,'no-store');assert.equal(response.headers.get('cache-control'),'private, no-store');
 const oversized=await POST(request('workspace',{data:'x'.repeat(262144)}),{params:Promise.resolve({path:['workspace']})});assert.equal(oversized.status,413);
 const foreign=await POST(request('workspace',{},'https://foreign.test'),{params:Promise.resolve({path:['workspace']})});assert.equal(foreign.status,403);
 const unknown=await POST(request('arbitrary',{}),{params:Promise.resolve({path:['arbitrary']})});assert.equal(unknown.status,404);
 const legacy=await POST(request('operations',{data:'x'.repeat(20000)}),{params:Promise.resolve({path:['operations']})});assert.equal(legacy.status,413);
 }finally{globalThis.fetch=prior.fetch;for(const [key,value]of [['TINDIO_TSO_5_WEB_ENABLED',prior.enabled],['TINDIO_STATION_BACKEND_URL',prior.backend]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
