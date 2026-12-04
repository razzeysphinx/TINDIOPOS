import {checkoutSaleSchema,type CheckoutSaleValues} from '@tindio/contracts/checkout';
type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export const ACCOUNT_APPROVED_CHECKOUT_KEY='tindio:account-approved-checkout:v1';
export type AccountApprovedCheckout={version:1;scope:string;accountScope:string;organizationId:string;deviceId:string|null;checkout:CheckoutSaleValues};
export function readAccountApprovedCheckout(storage:StoragePort=localStorage):AccountApprovedCheckout|null{
 const raw=storage.getItem(ACCOUNT_APPROVED_CHECKOUT_KEY);if(raw===null)return null;
 const saved=JSON.parse(raw) as AccountApprovedCheckout;
 const parsed=checkoutSaleSchema.safeParse(saved.checkout);
 if(saved.version!==1||typeof saved.scope!=='string'||typeof saved.accountScope!=='string'||typeof saved.organizationId!=='string'||(saved.deviceId!==null&&typeof saved.deviceId!=='string')||!parsed.success||!parsed.data.discountApproval)throw Error('Saved checkout could not be read. Keep browser storage and recover the original sale.');
 return {...saved,checkout:parsed.data};
}
export function saveAccountApprovedCheckout(value:AccountApprovedCheckout,storage:StoragePort=localStorage){
 const existing=readAccountApprovedCheckout(storage);
 if(existing&&JSON.stringify(existing)!==JSON.stringify(value))throw Error('Resolve the original approved sale before another payment.');
 const raw=JSON.stringify(value);storage.setItem(ACCOUNT_APPROVED_CHECKOUT_KEY,raw);
 if(storage.getItem(ACCOUNT_APPROVED_CHECKOUT_KEY)!==raw)throw Error('The approved checkout could not be saved. Payment was not sent.');
}
export function releaseAccountApprovedCheckout(key:string,storage:StoragePort=localStorage){
 const current=readAccountApprovedCheckout(storage);if(current&&current.checkout.idempotencyKey!==key)throw Error('Another sale holds checkout custody.');
 storage.removeItem(ACCOUNT_APPROVED_CHECKOUT_KEY);
}

export async function withAccountApprovedCheckoutLock<T>(work:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw Error('This browser cannot protect approved checkout recovery. Use a supported browser.');
 return navigator.locks.request(ACCOUNT_APPROVED_CHECKOUT_KEY,{mode:'exclusive'},work);
}
