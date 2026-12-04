export function stationPlatformEnabled(platform:string,stationEnabled:boolean,iosEnabled:boolean){
  return stationEnabled && (platform==="android" || (platform==="ios" && iosEnabled));
}
// iOS has no certified station offline verifier. Online pilot access does not
// imply offline authority, even if a stale pointer or build flag is present.
export function stationOfflinePlatformEnabled(platform:string){return platform==="android";}
