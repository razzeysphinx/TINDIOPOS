import assert from 'node:assert/strict';
import test from 'node:test';
import {configureStationItem,mergeStationConfiguredCart,stationCartLineKey,stationCheckoutLinesMatch,stationConfiguredLineTotalMinor,stationQuantitySchema,posStationCashDraftSchema} from '@tindio/contracts/station-cash-catalog';
import {posLineTotalMinor,togglePosModifierOption} from '@tindio/contracts/cart';
import {posStationCashCheckoutRequestSchema} from '@tindio/contracts/station-checkout';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const group={id:id(2),name:'Milk',minSelections:1,maxSelections:1,options:[{id:id(3),name:'Oat',priceMinor:25},{id:id(4),name:'Soy',priceMinor:10}]};
const item={productId:id(1),variantId:null,name:'Coffee',sku:null,unit:'each',priceMinor:0,isVariablePrice:true,allowFractionalQuantity:true,modifierGroups:[group]};
const draft=items=>({organizationId:id(10),deviceId:id(11),storeId:id(12),registerId:id(13),operatorKind:'INDIVIDUAL_OPERATOR',employeeId:id(14),items});
test('fractional totals match canonical half-up rounding exactly',()=>{
 assert.equal(posLineTotalMinor(101,.5),51);assert.equal(posLineTotalMinor(275,1.5),413);
 assert.equal(posLineTotalMinor(1005,.1),101);assert.equal(posLineTotalMinor(1,.001),0);
 for(const quantity of [.0001,10000.001,NaN,-1])assert.equal(stationQuantitySchema.safeParse(quantity).success,false);
 assert.equal(stationQuantitySchema.safeParse(10000).success,true);
 assert.throws(()=>posLineTotalMinor(100,.1234));
});
test('manual prices and required modifiers come from item capabilities',()=>{
 for(const [price,ids] of [[null,[id(3)]],[0,[id(3)]],[250,[]],[250,[id(9)]],[250,[id(3),id(3)]]])assert.throws(()=>configureStationItem(item,price,ids));
 assert.throws(()=>configureStationItem({...item,isVariablePrice:false},250,[id(3)]));
 const line=configureStationItem(item,250,[id(3)]);assert.deepEqual(line.modifiers,[group.options[0]]);
 assert.equal(stationConfiguredLineTotalMinor({...line,quantity:1.5}),413);
 assert.equal(posStationCashDraftSchema.safeParse(draft([line])).success,true);
 assert.equal(posStationCashDraftSchema.safeParse(draft([{...line,allowFractionalQuantity:false,quantity:.5}])).success,false);
 assert.equal(posStationCashDraftSchema.safeParse(draft([{...line,modifiers:[]}])).success,false);
});
test('configured lines merge only matching price and options and preserve edit quantities',()=>{
 const a=configureStationItem(item,250,[id(3)]),b=configureStationItem(item,300,[id(3)]),c=configureStationItem(item,250,[id(4)]);
 let cart=mergeStationConfiguredCart([a],b);cart=mergeStationConfiguredCart(cart,c);assert.equal(cart.length,3);
 cart=mergeStationConfiguredCart(cart,a);assert.equal(cart.find(i=>stationCartLineKey(i)===stationCartLineKey(a)).quantity,2);
 cart=mergeStationConfiguredCart(cart,b,stationCartLineKey(a));assert.equal(cart.length,2);assert.equal(cart.find(i=>i.unitPriceMinor===300).quantity,3);
 assert.throws(()=>mergeStationConfiguredCart(cart,a,'missing'));
 const fractional=mergeStationConfiguredCart([{...a,quantity:.1},{...b,quantity:.2}],b,stationCartLineKey(a));assert.equal(fractional[0].quantity,.3);
 assert.equal(posStationCashDraftSchema.safeParse(draft([{...a,quantity:10000}])).success,true);
 assert.equal(stationCheckoutLinesMatch([a],[b]),false);assert.equal(stationCheckoutLinesMatch([a],[c]),false);
 assert.equal(stationCheckoutLinesMatch([a,b],[b,a]),true);assert.equal(stationCheckoutLinesMatch([a],[{...a,quantity:2}]),false);
});
test('single choice replaces while multi choice refuses extra selections',()=>{
 assert.deepEqual(togglePosModifierOption([id(3)],group,id(4)),[id(4)]);
 assert.deepEqual(togglePosModifierOption([id(3)],group,id(3)),[]);
 assert.deepEqual(togglePosModifierOption([id(3)],{...group,maxSelections:0},id(4)),[id(3)]);
});
test('configured checkout needs expected total and legacy requests reject new fields',()=>{
 const input={protocolVersion:1,organizationId:id(10),device:{deviceId:id(11),secret:'e'.repeat(64),appVersion:'1.0'},grant:'grant',checkout:{idempotencyKey:id(15),items:[{productId:id(1),variantId:null,quantity:1}],cash:{paymentMethodId:id(16),tenderedMinor:500}}};
 assert.equal(posStationCashCheckoutRequestSchema.safeParse(input).success,true);
 const checkout={...input.checkout,configurationVersion:2,expectedTotalMinor:413,items:[{productId:id(1),variantId:null,quantity:1.5,unitPriceMinor:250,modifierOptionIds:[id(3)]}]};
 assert.equal(posStationCashCheckoutRequestSchema.safeParse({...input,checkout}).success,true);
 assert.equal(posStationCashCheckoutRequestSchema.safeParse({...input,checkout:{...checkout,expectedTotalMinor:undefined}}).success,false);
 assert.equal(posStationCashCheckoutRequestSchema.safeParse({...input,checkout:{...checkout,configurationVersion:undefined}}).success,false);
 assert.equal(posStationCashCheckoutRequestSchema.safeParse({...input,checkout:{...checkout,items:[checkout.items[0],checkout.items[0]]}}).success,false);
});
