import {randomUUID} from "node:crypto";
import {handleOwnedStationOfflineWorkspace} from "../../../../src/pos/station-offline-workspace-owned.js";
import {createStationDiscoveryDependencies} from "../../../../src/pos/station-discovery-runtime.js";
export async function POST(request:Request){
 try{return await handleOwnedStationOfflineWorkspace(request,{...createStationDiscoveryDependencies({connectionString:process.env.NEON_STATION_DATABASE_URL,createRequestId:randomUUID}),signingKeyHex:process.env.TINDIO_OPERATOR_GRANT_KEY_HEX,enabled:process.env.TINDIO_STATION_OFFLINE_WORKSPACE_ENABLED==="true"});}
 catch{return Response.json({ok:false,reason:"SERVICE_UNAVAILABLE"},{status:503,headers:{"cache-control":"private, no-store"}});}
}
