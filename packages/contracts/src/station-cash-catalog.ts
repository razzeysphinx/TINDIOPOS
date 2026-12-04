import { z } from "zod";
import {posItemKey,posLineTotalMinor,calculatePosTotals,isPosQuantity} from "@tindio/contracts/cart";

import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CATALOG_PATH = "/api/pos/v2/station/catalog/cash" as const;

export const STATION_CATALOG_PAGE_SIZE = 12 as const;
export const stationCatalogBrowseSchema = z.strictObject({
  categoryId: z.uuid().nullable(), favoritesOnly: z.boolean(),
  barcode: z.string().trim().min(1).max(80).nullable(),
  offset: z.number().int().min(0).max(2_000_000_000),
  pageSize: z.literal(STATION_CATALOG_PAGE_SIZE),
});
export type StationCatalogBrowse = z.infer<typeof stationCatalogBrowseSchema>;
export const initialStationCatalogBrowse = (): StationCatalogBrowse => ({
  categoryId: null, favoritesOnly: false, barcode: null, offset: 0,
  pageSize: STATION_CATALOG_PAGE_SIZE,
});

export const posStationCashCatalogRequestSchema = posOperatorGrantRequestSchema.extend({
  configurationVersion:z.union([z.literal(2),z.literal(3),z.literal(4)]).optional(),
  browse: stationCatalogBrowseSchema.optional(),
  search: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}).strict();

export const stationPricingSchema=z.strictObject({discountId:z.uuid().nullable(),taxRateId:z.uuid().nullable()});
export type StationPricing=z.infer<typeof stationPricingSchema>;
export const defaultStationPricing=():StationPricing=>({discountId:null,taxRateId:null});
const discountSchema=z.strictObject({id:z.uuid(),name:z.string().min(1),discountType:z.enum(['percentage','fixed_amount']),percentageBps:z.number().int().min(1).max(10000).nullable(),amountMinor:z.number().int().positive().safe().nullable()});
const taxSchema=z.strictObject({id:z.uuid(),name:z.string().min(1),rateBps:z.number().int().min(0).max(10000),isInclusive:z.boolean(),isDefault:z.boolean()});
export const posStationCashCatalogSuccessSchema = z.strictObject({
  ok: z.literal(true),
  organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  operatorSessionId: z.uuid(),
  items: z.array(z.strictObject({
    productId: z.uuid(), variantId: z.uuid().nullable(),
    name: z.string().min(1), sku: z.string().nullable(),
    unit: z.string().min(1), priceMinor: z.number().int().nonnegative().safe(),
    isVariablePrice:z.boolean().optional(),allowFractionalQuantity:z.boolean().optional(),
    modifierGroups:z.array(z.strictObject({id:z.uuid(),name:z.string().min(1),minSelections:z.number().int().min(0).max(50),maxSelections:z.number().int().min(0).max(50),options:z.array(z.strictObject({id:z.uuid(),name:z.string().min(1),priceMinor:z.number().int().nonnegative().safe()})).max(50)})).max(20).optional(),
  })).max(100),
  browse: stationCatalogBrowseSchema.extend({
    search: z.string().max(80), total: z.number().int().nonnegative().safe(),
    nextOffset: z.number().int().nonnegative().nullable(),
    categories: z.array(z.strictObject({ id: z.uuid(), name: z.string().min(1) })).max(5000),
    unsupportedCount: z.number().int().nonnegative().safe(),
  }).optional(),
  pricing:z.strictObject({discounts:z.array(discountSchema).max(500),taxRates:z.array(taxSchema).max(500),canApplyDiscounts:z.boolean()}).optional(),
  cashPaymentMethods: z.array(z.strictObject({
    id: z.uuid(), name: z.string().min(1),
  })).max(20),
});

export type PosStationCashCatalog = z.infer<typeof posStationCashCatalogSuccessSchema>;

export const stationQuantitySchema=z.number().min(0.001).max(10_000).refine(isPosQuantity,"Use at most three quantity decimals.");

export const posStationCashDraftSchema = z.object({
  organizationId: z.uuid(), deviceId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  operatorKind: z.enum(["INDIVIDUAL_OPERATOR", "SHARED_LOCATION_OPERATOR"]), employeeId: z.uuid().nullable(),
  pricing:stationPricingSchema.optional(),
  items: z.array(posStationCashCatalogSuccessSchema.shape.items.element.extend({
    quantity:stationQuantitySchema,
    unitPriceMinor:z.number().int().positive().max(9_999_999_999).nullable().optional(),
    modifierOptionIds:z.array(z.uuid()).max(50).optional(),
    modifiers:z.array(z.strictObject({id:z.uuid(),name:z.string(),priceMinor:z.number().int().nonnegative().safe()})).max(50).optional(),
  })).min(1).max(100),
}).superRefine((draft, context) => {
  if ((draft.operatorKind === "INDIVIDUAL_OPERATOR") !== (draft.employeeId !== null)) {
    context.addIssue({ code: "custom", message: "Saved cart operator attribution is invalid." });
  }
  let total=0;
  for(const item of draft.items){
    if(!item.allowFractionalQuantity&&!Number.isInteger(item.quantity))context.addIssue({code:"custom",message:"This item needs whole quantities."});
    if(item.isVariablePrice?!item.unitPriceMinor:item.unitPriceMinor!=null)context.addIssue({code:"custom",message:"Invalid configured price for this item."});
    const ids=[...(item.modifierOptionIds??[])].sort(),snapshots=(item.modifiers??[]).map(option=>option.id).sort();
    if(new Set(ids).size!==ids.length||JSON.stringify(ids)!==JSON.stringify(snapshots))context.addIssue({code:"custom",message:"Saved modifier selections changed."});
    try{total+=stationConfiguredLineTotalMinor(item);}catch{context.addIssue({code:"custom",message:"Invalid configured line total."});}
  }
  if(!Number.isSafeInteger(total)||total<=0||total>1_000_000_000_000)context.addIssue({code:"custom",message:"Cart total exceeds supported cash limits."});
  const keys = draft.items.map(stationCartLineKey);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: "custom", message: "Duplicate saved cart item." });
});
export type PosStationCashDraft = z.infer<typeof posStationCashDraftSchema>;

// Both renderers and the owned adapter reject a crossed or truncated page.
export function stationCatalogPageMatches(catalog: PosStationCashCatalog,
  query: StationCatalogBrowse, search: string): boolean {
  const page = catalog.browse;
  if (!page || page.search !== search.trim() || page.categoryId !== query.categoryId
    || page.favoritesOnly !== query.favoritesOnly || page.barcode !== query.barcode
    || page.offset !== query.offset || page.pageSize !== query.pageSize) return false;
  const count = Math.min(query.pageSize, Math.max(0, page.total - query.offset));
  const next = query.offset + count < page.total ? query.offset + count : null;
  return catalog.items.length === count && page.nextOffset === next
    && new Set(catalog.items.map(item => item.productId + ':' + item.variantId)).size === count
    && new Set(page.categories.map(item => item.id)).size === page.categories.length;
}

export function stationCatalogQuery(page?: StationCatalogBrowse): StationCatalogBrowse {
  if (!page) return initialStationCatalogBrowse();
  const { categoryId, favoritesOnly, barcode, offset, pageSize } = page;
  return { categoryId, favoritesOnly, barcode, offset, pageSize };
}

export type StationConfiguredLine=PosStationCashDraft["items"][number];
export function stationCartLineKey(item:{productId:string;variantId:string|null;unitPriceMinor?:number|null;modifierOptionIds?:string[]}){
 return posItemKey({...item,manualPriceMinor:item.unitPriceMinor??null});
}
export function stationCheckoutLinesMatch(left:Array<{productId:string;variantId:string|null;quantity:number;unitPriceMinor?:number|null;modifierOptionIds?:string[]}>,right:typeof left){
 const normalize=(items:typeof left)=>items.map(item=>stationCartLineKey(item)+":"+item.quantity).sort().join("|");
 return normalize(left)===normalize(right);
}
export function stationConfiguredLineTotalMinor(item:{quantity:number;priceMinor:number;unitPriceMinor?:number|null;modifiers?:Array<{priceMinor:number}>}){
 const quantity=stationQuantitySchema.parse(item.quantity);
 const unit=(item.unitPriceMinor??item.priceMinor)+(item.modifiers??[]).reduce((sum,option)=>sum+option.priceMinor,0);
 if(!Number.isSafeInteger(unit)||unit<0)throw Error("Invalid configured unit price.");
 const total=posLineTotalMinor(unit,quantity);
 if(total>1_000_000_000_000)throw Error("Cart line exceeds the supported cash amount.");
 return total;
}
export function stationCartItemToPosItem(item:PosStationCashCatalog["items"][number]){
 return {productId:item.productId,variantId:item.variantId,productName:item.name,variantName:null,categoryId:null,sku:item.sku,barcode:null,priceMinor:item.priceMinor,unit:item.unit,imageUrl:null,isVariablePrice:item.isVariablePrice??false,allowFractionalQuantity:item.allowFractionalQuantity??false,hasModifiers:!!item.modifierGroups?.length};
}

export function configureStationItem(item:PosStationCashCatalog["items"][number],unitPriceMinor:number|null,selectedIds:string[]):StationConfiguredLine{
 if(item.isVariablePrice){if(!Number.isInteger(unitPriceMinor)||unitPriceMinor!<=0||unitPriceMinor!>9_999_999_999)throw Error("Enter a valid item price.");}
 else if(unitPriceMinor!==null)throw Error("This item has a fixed price.");
 if(selectedIds.length>50||new Set(selectedIds).size!==selectedIds.length)throw Error("Choose each option once.");
 const groups=item.modifierGroups??[],options=groups.flatMap(group=>group.options);
 if(selectedIds.some(id=>!options.some(option=>option.id===id)))throw Error("An option is unavailable for this item.");
 for(const group of groups){const count=group.options.filter(option=>selectedIds.includes(option.id)).length;if(count<group.minSelections||count>group.maxSelections)throw Error("Choose the required options for "+group.name+".");}
 return {...item,quantity:1,unitPriceMinor,modifierOptionIds:[...selectedIds].sort(),modifiers:options.filter(option=>selectedIds.includes(option.id))};
}

export function mergeStationConfiguredCart(cart:StationConfiguredLine[],line:StationConfiguredLine,editingKey?:string){
 const original=editingKey?cart.find(item=>stationCartLineKey(item)===editingKey):null;
 if(editingKey&&!original)throw Error("This cart line changed. Review the saved cart.");
 const next=editingKey?cart.filter(item=>stationCartLineKey(item)!==editingKey):[...cart];
 const existing=next.find(item=>stationCartLineKey(item)===stationCartLineKey(line));
 const quantity=stationQuantitySchema.parse((Math.round((existing?.quantity??0)*1000)+Math.round((original?.quantity??line.quantity)*1000))/1000);
 if(existing)return next.map(item=>item===existing?{...line,quantity}:item);
 if(next.length>=100)throw Error("A cart supports at most 100 configured lines.");
 return [...next,{...line,quantity}];
}

export function stationPricingMatches(left?:StationPricing,right?:StationPricing){return (left?.discountId??null)===(right?.discountId??null)&&(left?.taxRateId??null)===(right?.taxRateId??null);}
export function stationCartTotals(items:StationConfiguredLine[],pricing:StationPricing,catalog:PosStationCashCatalog){
 const definitions=catalog.pricing;
 if(!definitions&&(pricing.discountId||pricing.taxRateId))throw Error('Saved pricing needs a current catalogue.');
 const discount=definitions?.discounts.find(row=>row.id===pricing.discountId);
 const tax=definitions?.taxRates.find(row=>pricing.taxRateId?row.id===pricing.taxRateId:row.isDefault);
 if(pricing.discountId&&(!discount||!definitions?.canApplyDiscounts))throw Error('Saved discount is unavailable. Remove it before checkout.');
 if(pricing.taxRateId&&!tax)throw Error('Saved tax is unavailable. Choose a current tax before checkout.');
 return calculatePosTotals(items.reduce((total,line)=>total+stationConfiguredLineTotalMinor(line),0),discount,tax);
}

export function reviewStationCartPricing(items:StationConfiguredLine[],pricing:StationPricing,catalog:PosStationCashCatalog|null){
 try{return {totals:catalog?stationCartTotals(items,pricing,catalog):calculatePosTotals(0,null,null),error:null};}
 catch(error){return {totals:calculatePosTotals(0,null,null),error:error instanceof Error?error.message:'Saved pricing needs review.'};}
}
