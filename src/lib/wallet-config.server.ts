const env = (k: string) => process.env[k]?.trim() || "";

/** Google Wallet needs its issuer id plus the service account that signs the save link. */
export function walletAvailability() {
  return { google: !!(env("GOOGLE_WALLET_SERVICE_ACCOUNT") && env("GOOGLE_WALLET_ISSUER_ID")) };
}
