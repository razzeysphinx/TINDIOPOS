import type { PosCatalogItem } from "./pos-data.js";

export function reviewLoyaltyRedemption(totalMinor:number,input:string,balance:number|null,program:import('./pos-data.js').PosLoyaltyProgram|null){
 const raw=input.trim();const points=raw===''?0:/^\d+$/.test(raw)?Number(raw):null;
 const usable=!!program?.isEnabled&&Number.isSafeInteger(program.redemptionValueMinor)&&program.redemptionValueMinor>0&&Number.isSafeInteger(balance)&&balance!==null&&balance>=0;
 const maximumPoints=usable?Math.min(balance!,Math.floor(totalMinor/program!.redemptionValueMinor),100_000_000):0;
 const valid=Number.isSafeInteger(totalMinor)&&totalMinor>=0&&points!==null&&Number.isSafeInteger(points)&&points>=0&&(points===0||usable&&points>=program!.minimumRedemptionPoints&&points<=maximumPoints);
 const redemptionMinor=valid&&points?points*program!.redemptionValueMinor:0;
 return {valid,points:points??0,maximumPoints,redemptionMinor,remainingMinor:totalMinor-redemptionMinor};
}

export type PosModifierOption = {
  id: string;
  name: string;
  priceMinor: number;
};

export type PosModifierGroup = {
  id: string;
  name: string;
  minSelections: number;
  maxSelections: number;
  options: PosModifierOption[];
};

export type PosModifierResponse = {
  groups: PosModifierGroup[];
};

export type PosModifiersV2Response = {
  ok: true;
  version: 2;
  requestId: string;
  organizationId: string;
  storeId: string;
  productId: string;
  groups: PosModifierGroup[];
};

export type PosCartLine = PosCatalogItem & {
  quantity: number;
  manualPriceMinor: number | null;
  modifierOptionIds: string[];
  /** Stable only after a line is saved to an open ticket. */
  ticketLineId?: string;
  /** A line-specific instruction, distinct from the ticket-wide order note. */
  itemNote?: string | null;
  modifiers?: PosModifierOption[];
};

export function posItemKey(
  item: Pick<PosCatalogItem, "productId" | "variantId"> & {
    modifierOptionIds?: string[];
    manualPriceMinor?: number | null;
    ticketLineId?: string;
    itemNote?: string | null;
  },
) {
  if (item.ticketLineId) return `ticket:${item.ticketLineId}`;

  return `${item.productId}:${item.variantId ?? "simple"}:${item.manualPriceMinor ?? "catalog"}:${[...(item.modifierOptionIds ?? [])].sort().join(",")}:${item.itemNote ?? ""}`;
}

export function isPosQuantity(value: number): boolean {
  return Number.isFinite(value) && value >= 0.001 && value <= 10_000
    && /^\d+(?:\.\d{1,3})?$/.test(String(value));
}

/** Matches PostgreSQL round for nonnegative prices and up to three quantity decimals. */
export function posLineTotalMinor(unitMinor:number,quantity:number){
 if(!Number.isSafeInteger(unitMinor)||unitMinor<0||!Number.isFinite(quantity)||quantity<0||!/^\d+(?:\.\d{1,3})?$/.test(String(quantity)))throw Error("Invalid item price or quantity.");
 const mills=BigInt(quantity.toFixed(3).replace(".",""));
 const total=(BigInt(unitMinor)*mills+BigInt(500))/BigInt(1000);
 if(total>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Item total is too large.");
 return Number(total);
}
export function togglePosModifierOption(selected:string[],group:PosModifierGroup,optionId:string){
 if(!group.options.some(option=>option.id===optionId))return selected;
 if(selected.includes(optionId))return selected.filter(id=>id!==optionId);
 const ids=new Set(group.options.map(option=>option.id));
 if(group.maxSelections===1)return [...selected.filter(id=>!ids.has(id)),optionId];
 if(selected.filter(id=>ids.has(id)).length>=group.maxSelections)return selected;
 return [...selected,optionId];
}

/** Percentage calculations match canonical PostgreSQL numeric half-up rounding. */
export function calculatePosTotals(subtotalMinor:number,discount:import('./pos-data.js').PosDiscount|null|undefined,tax:import('./pos-data.js').PosTaxRate|null|undefined){
 if(!Number.isSafeInteger(subtotalMinor)||subtotalMinor<0||subtotalMinor>1_000_000_000_000)throw Error('Invalid subtotal.');
 const roundRatio=(amount:number,numerator:number,denominator:number)=>Number((BigInt(amount)*BigInt(numerator)*BigInt(2)+BigInt(denominator))/(BigInt(denominator)*BigInt(2)));
 let discountMinor=0;
 if(discount){
  if(discount.discountType==='percentage'){
   if(!Number.isInteger(discount.percentageBps)||discount.percentageBps!<1||discount.percentageBps!>10000)throw Error('Invalid discount rate.');
   discountMinor=roundRatio(subtotalMinor,discount.percentageBps!,10000);
  }else if(discount.discountType==='fixed_amount'){
   if(!Number.isSafeInteger(discount.amountMinor)||discount.amountMinor!<1)throw Error('Invalid discount amount.');discountMinor=Math.min(subtotalMinor,discount.amountMinor!);
  }else throw Error('Invalid discount type.');
 }
 const discounted=subtotalMinor-discountMinor;
 if(tax&&(!Number.isInteger(tax.rateBps)||tax.rateBps<0||tax.rateBps>10000))throw Error('Invalid tax rate.');
 const taxMinor=tax?roundRatio(discounted,tax.rateBps,tax.isInclusive?10000+tax.rateBps:10000):0;
 const totalMinor=discounted+(tax?.isInclusive?0:taxMinor);
 if(totalMinor>1_000_000_000_000)throw Error('Total exceeds supported cash limits.');
 return {subtotalMinor,discountMinor,taxMinor,taxInclusive:tax?.isInclusive??false,totalMinor};
}
