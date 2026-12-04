import {POS_STATION_WORKSPACE_PATH,stationWorkspaceResultSchema,type StationWorkspaceOperation} from '@tindio/contracts/station-workspace';
import type {MobileDeviceIdentity} from '../device/device-store';
import {stationWorkspacePost,type StationGrant,type StationBootstrap} from './station-api';

export async function stationWorkspace(identity:MobileDeviceIdentity,grant:StationGrant,station:Pick<StationBootstrap,'storeId'|'registerId'>,operation:StationWorkspaceOperation){
  if(grant.operator.kind!=='INDIVIDUAL_OPERATOR'||!grant.operator.employeeId)throw Error('This action requires a named employee.');
  const result=stationWorkspaceResultSchema.parse(await stationWorkspacePost(POS_STATION_WORKSPACE_PATH,identity,{grant:grant.grant,operation}));
  if(result.organizationId!==identity.organizationId||result.deviceId!==identity.credential.deviceId||result.storeId!==station.storeId||result.registerId!==station.registerId||result.currentOperatorSessionId!==grant.sessionId||result.employeeId!==grant.operator.employeeId)throw Error('Station workspace scope changed. Keep the original saved work.');
  return result;
}
