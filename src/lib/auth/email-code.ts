import "server-only";
import { emailCodeSignInEnabled } from "@tindio/contracts/auth-email-code";
import { isNeonWebCutoverEnabled } from "./neon-web-proof";

export function isEmailCodeSignInEnabled(environment: NodeJS.ProcessEnv = process.env) {
  return isNeonWebCutoverEnabled(environment)
    && emailCodeSignInEnabled(environment.TINDIO_AUTH_PROVIDER, environment.TINDIO_EMAIL_CODE_SIGN_IN_ENABLED);
}
