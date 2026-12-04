import { z } from "zod";
import { isPosQuantity } from "@tindio/contracts/cart";
import { moneyInputToMinor } from "@tindio/contracts/money";

export const POS_CHECKOUT_PATH = "/api/pos/v2/checkout" as const;
export const POS_CHECKOUT_RPC = "checkout_advanced_sale" as const;
export const POS_CHECKOUT_STOCK_WARNING_RPC = "get_checkout_stock_warning" as const;
export const POS_CHECKOUT_PERMISSIONS = [
  "pos.access",
  "sales.create",
  "payments.accept",
] as const;
export const POS_CHECKOUT_DISCOUNT_PERMISSION = "discounts.apply" as const;
export const POS_CHECKOUT_TICKET_PERMISSION = "tickets.manage" as const;

export const POS_CART_STOCK_VALIDATION_PATH = "/api/pos/v2/cart/validate-stock" as const;
export const POS_CART_STOCK_VALIDATION_RPC = "validate_pos_cart_stock" as const;
export const POS_CART_STOCK_VALIDATION_PERMISSIONS = POS_CHECKOUT_PERMISSIONS;
export const POS_CART_STOCK_PERMISSION_MESSAGE =
  "You do not have permission to start payment." as const;
export const POS_CART_STOCK_INPUT_MESSAGE =
  "Check the cart, then try Charge again." as const;
export const POS_CART_STOCK_STORE_MESSAGE =
  "You are not assigned to this store." as const;
export const POS_CART_STOCK_SAFEGUARD_MESSAGE =
  "TINDIO could not read this store's stock safeguard." as const;

export const POS_CHECKOUT_REQUEST_INVALID_MESSAGE =
  "The checkout data is invalid. Return to the cart and try again." as const;
export const POS_CHECKOUT_PERMISSION_MESSAGE =
  "You do not have permission to complete sales." as const;
export const POS_CHECKOUT_INPUT_MESSAGE =
  "Check the payments and cart, then try again." as const;
export const POS_CHECKOUT_STORE_MESSAGE =
  "You are not assigned to this store." as const;
export const POS_CHECKOUT_DISCOUNT_MESSAGE =
  "You do not have permission to apply discounts." as const;
export const POS_CHECKOUT_TICKET_MESSAGE =
  "You do not have permission to use open tickets." as const;
export const POS_CHECKOUT_UNCONFIRMED_MESSAGE =
  "TINDIO could not confirm this sale. Check Recent receipts before retrying." as const;

export type CheckoutSaleItemValues = {
  productId: string;
  variantId: string | null;
  quantity: number;
  unitPriceMinor?: number | null;
  modifierOptionIds: string[];
  itemNote?: string | null;
};

export type CheckoutSalePaymentValues = {
  paymentMethodId: string;
  amount?: string;
  tenderedAmount?: string;
  referenceNumber: string;
  note: string;
};

export type CheckoutSaleValues = {
  storeId: string;
  registerId: string;
  idempotencyKey: string;
  customerId: string | null;
  loyaltyRedemptionPoints: number;
  discountId: string | null;
  taxRateId: string | null;
  diningOptionId: string | null;
  openTicketId: string | null;
  offlineExpectedTotalMinor?: number;
  discountApproval?: {version:1;requestId:string|null;expectedTotalMinor:number};
  items: CheckoutSaleItemValues[];
  payments: CheckoutSalePaymentValues[];
};

export type CheckoutPaymentSummary = {
  paymentMethodId: string;
  name: string;
  code: string;
  type: "CASH" | "CARD" | "E_WALLET" | "BANK_TRANSFER" | "VOUCHER" | "OTHER";
  amountMinor: number;
  tenderedMinor: number | null;
  changeMinor: number | null;
  referenceNumber: string | null;
  note: string | null;
};

export type CheckoutSequenceInfo = {
  deviceSequence: number;
  serverCheckpoint: number;
  expectedSequence: number;
  status:
    | "ACCEPTED"
    | "REPLAY"
    | "GAP"
    | "DUPLICATE_SEQUENCE"
    | "OUT_OF_ORDER"
    | "IDEMPOTENCY_SEQUENCE_MISMATCH";
};

export type CheckoutSaleActionResult =
  | {
      ok: true;
      message: string;
      data: {
        saleId: string;
        receiptNumber: number;
        totalMinor: number;
        changeMinor: number;
        payments: CheckoutPaymentSummary[];
        wasReplayed: boolean;
        inventoryWarning: string | null;
      };
      sync?: CheckoutSequenceInfo;
    }
  | {
      ok: false;
      message: string;
      retryable: boolean;
      failureCode?:
        | "DUPLICATE_TRANSACTION"
        | "INVALID_SHIFT"
        | "CLOSED_SHIFT"
        | "PRODUCT_ARCHIVED"
        | "PRICE_CHANGED"
        | "TAX_CHANGED"
        | "CUSTOMER_INVALID"
        | "INVENTORY_CONFLICT"
        | "PERMISSION_CHANGED"
        | "REGISTER_REVOKED"
        | "DEVICE_REVOKED"
        | "SEQUENCE_GAP"
        | "SEQUENCE_CONFLICT"
        | "SEQUENCE_OUT_OF_ORDER";
      sync?: CheckoutSequenceInfo;
    };

export type ValidateCartStockValues = {
  storeId: string;
  registerId: string;
  items: Array<{
    productId: string;
    variantId: string | null;
    quantity: number;
  }>;
};

export type NegativeStockPolicy = "allow" | "warn" | "block";

export type NegativeStockItem = {
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  availableQuantity: number;
  cartQuantity: number;
  projectedQuantity: number;
};

export type ValidateCartStockActionResult =
  | {
      ok: true;
      policy: NegativeStockPolicy;
      items: NegativeStockItem[];
      checkedAt: string;
    }
  | { ok: false; message: string };

export type CheckoutDeviceCredential = {
  deviceId: string;
  secret: string;
  appVersion: string;
};

const checkoutDeviceCredentialSchema = z.object({
  deviceId: z.uuid(),
  secret: z.string().regex(/^[0-9a-fA-F]{64}$/),
  appVersion: z.string().trim().min(1).max(80),
});

const moneyAmountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter an amount with up to 2 decimal places.");

export const checkoutItemSchema = z.object({
  productId: z.uuid(),
  variantId: z.uuid().nullable(),
  quantity: z
    .number()
    .min(0.001)
    .max(10_000)
    .refine(isPosQuantity, "Use up to 3 decimal places."),
  unitPriceMinor: z.number().int().min(1).max(9_999_999_999).nullable().optional(),
  modifierOptionIds: z.array(z.uuid()).max(50).default([]),
  itemNote: z.string().trim().max(500).nullable().optional(),
});

export const validateCartStockSchema = z.object({
  storeId: z.uuid(),
  registerId: z.uuid(),
  items: z.array(checkoutItemSchema.pick({
    productId: true,
    variantId: true,
    quantity: true,
  })).min(1).max(100),
}) satisfies z.ZodType<ValidateCartStockValues>;

export const checkoutPaymentSchema = z
  .object({
    paymentMethodId: z.uuid(),
    amount: moneyAmountSchema.optional(),
    tenderedAmount: moneyAmountSchema.optional(),
    referenceNumber: z.string().trim().max(120),
    note: z.string().trim().max(500),
  })
  .superRefine((value, context) => {
    if (!value.amount && !value.tenderedAmount) {
      context.addIssue({
        code: "custom",
        path: ["amount"],
        message: "Enter a payment amount.",
      });
    }

    if (value.amount && value.tenderedAmount) {
      context.addIssue({
        code: "custom",
        path: ["amount"],
        message: "Use either an applied amount or cash tender, not both.",
      });
    }
  });

export const checkoutSaleSchema = z
  .object({
    storeId: z.uuid(),
    registerId: z.uuid(),
    idempotencyKey: z.uuid(),
    customerId: z.uuid().nullable(),
    loyaltyRedemptionPoints: z.number().int().min(0).max(100_000_000),
    discountId: z.uuid().nullable(),
    taxRateId: z.uuid().nullable(),
    diningOptionId: z.uuid().nullable(),
    openTicketId: z.uuid().nullable(),
    offlineExpectedTotalMinor: z.number().int().min(1).max(1_000_000_000_000).optional(),
    discountApproval: z.strictObject({version:z.literal(1),requestId:z.uuid().nullable(),expectedTotalMinor:z.number().int().positive().max(1_000_000_000_000)}).optional(),
    items: z.array(checkoutItemSchema).min(1).max(100),
    payments: z.array(checkoutPaymentSchema).max(10),
  })
  .superRefine((value, context) => {
    if((!value.payments.length&&!value.loyaltyRedemptionPoints)||(value.loyaltyRedemptionPoints>0&&!value.customerId))context.addIssue({code:'custom',message:'Assign a customer for loyalty and cover the sale with payment or loyalty points.'});
    const itemKeys = value.items.map(
      (item) => `${item.productId}:${item.variantId ?? "simple"}`,
    );

    if (new Set(itemKeys).size !== itemKeys.length) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "Each item can only appear once in a checkout.",
      });
    }
  }) satisfies z.ZodType<CheckoutSaleValues>;

export const offlineCheckoutMetadataSchema = z.object({
  localReceiptReference: z.string().trim().regex(/^OFF-[A-Z0-9]{6,32}$/),
  createdAt: z.iso.datetime(),
  shiftId: z.uuid(),
  deviceId: z.uuid().nullable(),
  deviceSequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const checkoutSubmissionSchema = z.object({
  checkout: checkoutSaleSchema,
  device: checkoutDeviceCredentialSchema.nullable(),
  offline: offlineCheckoutMetadataSchema.optional(),
});

export type CheckoutSubmission = z.infer<typeof checkoutSubmissionSchema>;

export function toAccountCheckoutRpcArguments(
  organizationId: string,
  input: CheckoutSaleValues,
) {
  return {
    target_organization_id: organizationId,
    target_store_id: input.storeId,
    target_register_id: input.registerId,
    target_idempotency_key: input.idempotencyKey,
    target_customer_id: input.customerId ?? null,
    target_loyalty_redemption_points: input.loyaltyRedemptionPoints,
    target_discount_id: input.discountId ?? null,
    target_tax_rate_id: input.taxRateId ?? null,
    target_dining_option_id: input.diningOptionId ?? null,
    target_open_ticket_id: input.openTicketId ?? null,
    target_items: input.items.map((item) => {
      const note = item.itemNote?.trim();
      return {
        product_id: item.productId,
        variant_id: item.variantId,
        quantity: item.quantity,
        unit_price_minor: item.unitPriceMinor ?? null,
        modifier_option_ids: item.modifierOptionIds,
        ...(note ? { item_note: note } : {}),
      };
    }),
    target_payments: input.payments.map((payment) => ({
      payment_method_id: payment.paymentMethodId,
      ...(payment.amount ? { amount_minor: moneyInputToMinor(payment.amount) } : {}),
      ...(payment.tenderedAmount
        ? { amount_tendered_minor: moneyInputToMinor(payment.tenderedAmount) }
        : {}),
      ...(payment.referenceNumber ? { reference_number: payment.referenceNumber } : {}),
      ...(payment.note ? { note: payment.note } : {}),
    })),
  };
}

export const confirmedAccountCheckoutSchema=z.object({ok:z.literal(true),message:z.string(),data:z.object({saleId:z.uuid(),receiptNumber:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),totalMinor:z.number().int().positive().max(1_000_000_000_000),changeMinor:z.number().int().nonnegative().max(1_000_000_000_000),wasReplayed:z.boolean(),inventoryWarning:z.string().nullable(),payments:z.array(z.object({paymentMethodId:z.uuid(),name:z.string(),code:z.string(),type:z.enum(['CASH','CARD','E_WALLET','BANK_TRANSFER','VOUCHER','OTHER']),amountMinor:z.number().int().positive(),tenderedMinor:z.number().int().nonnegative().nullable(),changeMinor:z.number().int().nonnegative().nullable(),referenceNumber:z.string().nullable(),note:z.string().nullable()})).min(1).max(10)})});
export function isConfirmedAccountCheckout(value:unknown,checkout:CheckoutSaleValues):value is Extract<CheckoutSaleActionResult,{ok:true}>{
 const result=confirmedAccountCheckoutSchema.safeParse(value);if(!result.success||!checkout.discountApproval)return false;
 const data=result.data.data;
 return checkout.payments.every(input=>data.payments.some(p=>p.paymentMethodId===input.paymentMethodId&&(!input.tenderedAmount||p.tenderedMinor===moneyInputToMinor(input.tenderedAmount))&&(!input.amount||p.amountMinor===moneyInputToMinor(input.amount))))&&(!checkout.loyaltyRedemptionPoints?data.payments.length===checkout.payments.length:true)&&data.totalMinor===checkout.discountApproval.expectedTotalMinor&&data.payments.reduce((sum,p)=>sum+p.amountMinor,0)===data.totalMinor&&data.payments.reduce((sum,p)=>sum+(p.changeMinor??0),0)===data.changeMinor&&data.payments.every(p=>p.type!=='CASH'||p.tenderedMinor!==null&&p.tenderedMinor-p.amountMinor===(p.changeMinor??0));
}
