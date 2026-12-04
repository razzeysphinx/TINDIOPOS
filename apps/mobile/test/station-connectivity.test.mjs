import assert from "node:assert/strict";
import test from "node:test";
import {readStationResponse,StationRequestError,isStationAccessDenial,stationReplayDisposition,createStationConnectionMonitor} from "@tindio/contracts/station-connectivity";
test("request deadline aborts a stalled response without retrying a write",async()=>{
 let calls=0,signal;const fetcher=async(_url,init)=>{calls++;signal=init.signal;return new Promise(()=>{});};
 await assert.rejects(readStationResponse(fetcher,"https://sample.invalid",{method:"POST",body:"same-original-key"},20),error=>error instanceof StationRequestError&&error.reason==="NETWORK_UNAVAILABLE");
 assert.equal(calls,1);assert.equal(signal.aborted,true);
});
test("deadline includes response-body reading",async()=>{
 let signal;const fetcher=async(_url,init)=>{signal=init.signal;return {json:()=>new Promise(()=>{})};};
 await assert.rejects(readStationResponse(fetcher,"https://sample.invalid",{},20),StationRequestError);assert.equal(signal.aborted,true);
});
test("cancelled caller sends no request and later cancellation aborts once",async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await assert.rejects(readStationResponse(async()=>{calls++;},"https://sample.invalid",{signal:controller.signal},20),StationRequestError);assert.equal(calls,0);
 const second=new AbortController();const work=readStationResponse(async()=>new Promise(()=>{}),"https://sample.invalid",{signal:second.signal},1000);second.abort();await assert.rejects(work,StationRequestError);
});
test("business denial remains a response; malformed bodies fail without exposing request data",async()=>{
 const value={ok:false,reason:"PIN_INVALID"};const response=Response.json(value,{status:403});const r=await readStationResponse(async()=>response,"https://sample.invalid",{});assert.equal(r.response.status,403);assert.deepEqual(r.body,value);
 for(const body of [null,[],7])await assert.rejects(readStationResponse(async()=>Response.json(body),"https://sample.invalid",{}),e=>e.reason==="RESPONSE_INVALID");
});
test("access changes invalidate views while PIN errors and transient service errors do not",()=>{
 for(const code of ["STATION_REVOKED","STATION_BINDING_INVALID","POLICY_CHANGED","PERMISSION_CHANGED","OPERATOR_UNAUTHORIZED"])assert.equal(isStationAccessDenial(code),true);
 for(const code of ["PIN_INVALID","PIN_LOCKED","SERVICE_UNAVAILABLE","NETWORK_UNAVAILABLE",null])assert.equal(isStationAccessDenial(code),false);
});
test("permanent replay denials require review; uncertain results keep the original retry",()=>{
 for(const status of [400,401,403,404,409,422])assert.equal(stationReplayDisposition(status),"REVIEW");
 for(const status of [undefined,408,425,429,500,503])assert.equal(stationReplayDisposition(status),"RETRY");
});
test("connection notifications contain scope only and unsubscribe cleanly",()=>{
 const monitor=createStationConnectionMonitor(),received=[],event={organizationId:"org",deviceId:"device",kind:"CONNECTION_LOST"};
 monitor.subscribe(()=>{throw Error("view gone");});const end=monitor.subscribe(e=>received.push(e));monitor.report(event);end();monitor.report(event);
 assert.deepEqual(received,[event]);assert.equal(JSON.stringify(received).includes("pin"),false);
});
