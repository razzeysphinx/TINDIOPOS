import type {StationOutageContext} from './station-outage-store';
import {acceptStationOutageCashSale} from './station-outage-store';
import {releaseWorkspaceForOutage,saveOutageWorkspaceDraft,type WorkspaceDraft,type WorkspaceScope} from './station-workspace-store';
import type {StationCatalogBrowse,PosStationCashCatalog} from '@tindio/contracts/station-cash-catalog';

export function outageDraftItems(context:StationOutageContext,draft:WorkspaceDraft){
 if(draft.customer||draft.ticket||draft.taxRateId||draft.discountId||draft.diningOptionId||draft.cart.length>100)throw Error('This cart needs a connection for its customer, ticket or pricing.');
 const seen=new Set<string>();
 return draft.cart.map(line=>{
  const key=line.productId+':'+line.variantId,item=context.workspace.items.find(i=>i.productId===line.productId&&i.variantId===line.variantId);
  if(!item||seen.has(key)||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>9999||line.priceMinor!==item.priceMinor
   ||line.productName!==item.name||line.unit!==item.unit||line.isVariablePrice||line.allowFractionalQuantity||line.manualPriceMinor!==null
   ||line.modifierOptionIds.length||(line.modifiers?.length??0)||line.itemNote?.trim()||item.isVariablePrice||item.allowFractionalQuantity||(item.modifierGroups?.length??0))throw Error('This cart needs a connection to review its items.');
  seen.add(key);return {productId:line.productId,variantId:line.variantId,quantity:line.quantity};
 });
}
export async function saveOutageCashierDraft(context:StationOutageContext,scope:WorkspaceScope,draft:WorkspaceDraft){
 outageDraftItems(context,draft);return saveOutageWorkspaceDraft(scope,draft,context.permit);
}
export async function acceptOutageCashierDraft(context:StationOutageContext,scope:WorkspaceScope,draft:WorkspaceDraft,
 candidate:{eventId:string;idempotencyKey:string;tenderedMinor:number}){
 const items=outageDraftItems(context,draft);
 if(!items.length)throw Error('Add an item before accepting cash.');
 return acceptStationOutageCashSale(context,{...candidate,items},async()=>{},tx=>releaseWorkspaceForOutage(tx,scope,draft));
}
export function browseOutageCatalog(context:StationOutageContext,query:StationCatalogBrowse,text:string):PosStationCashCatalog{
 const w=context.workspace,q=text.trim().toLocaleLowerCase();
 let items=w.items.filter(i=>(!query.categoryId||i.categoryId===query.categoryId)&&(!query.favoritesOnly||i.favoritePosition!==null)&&(!query.barcode||i.barcode===query.barcode)&&(!q||[i.name,i.sku,i.barcode].some(value=>value?.toLocaleLowerCase().includes(q))));
 if(query.favoritesOnly)items=items.toSorted((a,b)=>(a.favoritePosition??0)-(b.favoritePosition??0));
 const total=items.length,offset=Math.min(query.offset,Math.max(0,Math.floor((total-1)/12)*12));
 return {ok:true,organizationId:w.organizationId,storeId:w.storeId,registerId:w.registerId,operatorSessionId:w.operatorSessionId,currencyCode:w.currencyCode,
  items:items.slice(offset,offset+12),cashPaymentMethods:w.cashPaymentMethods,browse:{...query,offset,search:text.trim(),total,nextOffset:offset+12<total?offset+12:null,categories:w.categories,unsupportedCount:w.unsupportedCount}};
}
