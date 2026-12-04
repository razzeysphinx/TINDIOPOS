/* eslint-disable @typescript-eslint/no-require-imports -- Expo loads dynamic app configuration through CommonJS. */
const {iosBuildConfiguration}=require("./ios-build-inputs.cjs");
const productionRelease = require("./production-release.json");
const {
  assertProductionReleaseInputs,
} = require("./release-inputs");

module.exports = ({
  config,
}) => {
  const iosConfiguration=iosBuildConfiguration(process.env);
  const upxPreview = process.env.TINDIO_UPX_PREVIEW === "true";
  if (upxPreview && process.env.EAS_BUILD_PROFILE !== "development" && !(iosConfiguration && process.env.EAS_BUILD_PROFILE === "ios-simulator")) {
    throw new Error("UPX sample preview requires the development profile.");
  }
  const allowsDevelopmentCleartext =
    process.env.EAS_BUILD_PROFILE
    === "development";

  const plugins = [
    ...(config.plugins ?? []),
    ...(upxPreview && process.platform === "win32" ? ["./plugins/with-upx-windows-preview.cjs"] : []),
    [
      "expo-build-properties",
      {
        android: {
          usesCleartextTraffic:
            allowsDevelopmentCleartext,
        },
      },
    ],
  ];

  const productionIdentity =
    process.env.EAS_BUILD_PROFILE === "production"
      ? assertProductionReleaseInputs(
        productionRelease,
        process.env,
      )
      : null;

  return {
    ...config,
    ...(iosConfiguration ? {ios:{...config.ios,...iosConfiguration}} : {}),
    ...(upxPreview ? {
      name: "TINDIO Preview",
      scheme: "tindio-upx-preview",
      android: { ...config.android, package: "com.tindio.pos.upxpreview", versionCode: 1 },
    } : {}),
    ...(productionIdentity ? {
      owner: productionIdentity.owner,
      extra: {
        ...(config.extra ?? {}),
        eas: {
          ...(config.extra?.eas ?? {}),
          projectId: productionIdentity.projectId,
        },
      },
    } : {}),
    plugins,
  };
};
