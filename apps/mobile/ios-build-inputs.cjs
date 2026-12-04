// Build identity for local simulator proof; no Apple registration or release approval.
function iosBuildConfiguration(environment){
 const profile=environment.EAS_BUILD_PROFILE;
 if(environment.EAS_BUILD_PLATFORM!=="ios")return null;
 if(profile!=="ios-simulator")throw Error("iOS device/release builds require a reviewed Apple identity and build contract. Use ios-simulator for local implementation proof.");
 return {bundleIdentifier:"com.tindio.pos.upxpreview",supportsTablet:true};
}
module.exports={iosBuildConfiguration};
