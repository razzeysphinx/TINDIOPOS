import { z } from "zod";

import { businessTypes } from "@tindio/contracts/business";

export const onboardingSchema = z.strictObject({
  organizationName: z
    .string()
    .trim()
    .min(2, "Enter your business name.")
    .max(160, "Business name is too long."),
  businessType: z.enum(businessTypes),
  storeName: z
    .string()
    .trim()
    .min(2, "Enter your first store name.")
    .max(160, "Store name is too long."),
  registerName: z
    .string()
    .trim()
    .min(2, "Enter your first register name.")
    .max(160, "Register name is too long."),
});

export type OnboardingValues = z.infer<typeof onboardingSchema>;

export const ACCOUNT_ACCESS_PATH = "/api/account/access" as const;
export const ACCOUNT_ACCESS_UNAVAILABLE = "Account access could not be checked. Retry online. Saved work stays on this device.";
export const ACCOUNT_CREATION_DISABLED = "Public account creation is unavailable. Sign in with an existing account or ask your business administrator for access.";
export const accountAccessCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review") }),
  z.strictObject({ action: z.literal("accept-invitation"), invitationId: z.uuid() }),
  z.strictObject({ action: z.literal("create-business"), business: onboardingSchema }),
]);
export type AccountAccessCommand = z.infer<typeof accountAccessCommandSchema>;
export const accountAccessSchema = z.strictObject({
  ok: z.literal(true), subject: z.string().min(1).max(256),
  profileId: z.uuid().nullable(), email: z.email().nullable(),
  hasMembershipHistory: z.boolean(),
  memberships: z.array(z.strictObject({ organizationId: z.uuid(), name: z.string().min(1),
    status: z.enum(["active","suspended","archived"]), canUsePos: z.boolean(),
    canManageDevices: z.boolean() })).max(100),
  invitations: z.array(z.strictObject({ id: z.uuid(), organizationName: z.string().min(1),
    roleName: z.string().min(1), storeName: z.string().min(1), expiresAt: z.iso.datetime({offset:true}) })).max(100),
  canCreateBusiness: z.boolean(),
}).superRefine((value,ctx)=>{
  const inconsistent = (!value.profileId && (value.hasMembershipHistory || value.canCreateBusiness || value.memberships.length || value.invitations.length))
    || (value.canCreateBusiness && (value.hasMembershipHistory || value.invitations.length))
    || (value.memberships.length && !value.hasMembershipHistory)
    || (value.hasMembershipHistory && value.invitations.length)
    || new Set(value.memberships.map(x=>x.organizationId)).size !== value.memberships.length
    || new Set(value.invitations.map(x=>x.id)).size !== value.invitations.length;
  if(inconsistent)ctx.addIssue({code:"custom",message:"Inconsistent account access."});
});
export type AccountAccess = z.infer<typeof accountAccessSchema>;
export function accountAccessStage(access: AccountAccess) {
  if (!access.profileId) return "IDENTITY_REVIEW" as const;
  if (access.memberships.length) return "BUSINESS_SELECTION" as const;
  if (access.hasMembershipHistory) return "ACCESS_PAUSED" as const;
  if (access.invitations.length) return "INVITATION_REVIEW" as const;
  return "NO_BUSINESS" as const;
}
export function startupDestination(input: {
  station: "NONE" | "PRESENT" | "UNAVAILABLE"; stationSupported: boolean;
  accessMode: "online" | "offline" | "signed-out"; accountOnboarding: boolean;
}) {
  if (input.station === "UNAVAILABLE") return "RECOVERY" as const;
  if (input.station === "PRESENT" && input.stationSupported) return "STATION" as const;
  if (input.accessMode === "offline") return "WORKSPACE" as const;
  if (input.accessMode === "online") return input.accountOnboarding ? "ACCOUNT" as const : "WORKSPACE" as const;
  return "SIGN_IN" as const;
}
