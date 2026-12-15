import { createServerFn } from "@tanstack/react-start";

/** Which wallet buttons can be shown (each needs its credentials). */
export const getWalletAvailability = createServerFn({ method: "GET" }).handler(async () =>
  (await import("./wallet-config.server")).walletAvailability(),
);
