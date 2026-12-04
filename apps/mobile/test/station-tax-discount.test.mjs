import test from 'node:test';import assert from 'node:assert/strict';
import {calculatePosTotals} from '@tindio/contracts/cart';
const discount={id:'d',name:'Ten percent',discountType:'percentage',percentageBps:1000,amountMinor:null};
const tax={id:'t',name:'VAT',rateBps:1200,isInclusive:false,isDefault:true};
test('percentage and fixed discounts apply before exclusive or inclusive tax',()=>{
 assert.deepEqual(calculatePosTotals(10000,discount,tax),{subtotalMinor:10000,discountMinor:1000,taxMinor:1080,taxInclusive:false,totalMinor:10080});
 assert.deepEqual(calculatePosTotals(10000,discount,{...tax,isInclusive:true}),{subtotalMinor:10000,discountMinor:1000,taxMinor:964,taxInclusive:true,totalMinor:9000});
 assert.equal(calculatePosTotals(100, {...discount,discountType:'fixed_amount',percentageBps:null,amountMinor:101},null).totalMinor,0);
});
test('rounding stays exact at supported cash magnitudes and rejects corrupt definitions',()=>{
 assert.equal(calculatePosTotals(101,{...discount,percentageBps:5000},null).discountMinor,51);
 assert.equal(calculatePosTotals(999999999999,{...discount,percentageBps:9999},null).discountMinor,999899999999);
 for(const invalid of [-1,NaN,1.5,1000000000001])assert.throws(()=>calculatePosTotals(invalid,null,null));
 assert.throws(()=>calculatePosTotals(100,{...discount,percentageBps:10001},null));
});

import {defaultStationPricing,stationCartTotals,reviewStationCartPricing,stationPricingMatches} from '@tindio/contracts/station-cash-catalog';
test('default tax and stale selections are explicit and custody includes both IDs',()=>{
 const line={priceMinor:10000,quantity:1};const catalog={pricing:{discounts:[discount],taxRates:[tax],canApplyDiscounts:true}};
 assert.equal(stationCartTotals([line],defaultStationPricing(),catalog).totalMinor,11200);
 assert.equal(stationCartTotals([line],{discountId:'d',taxRateId:null},catalog).totalMinor,10080);
 assert.equal(reviewStationCartPricing([line],{discountId:'old',taxRateId:null},catalog).totals.totalMinor,0);
 assert.ok(reviewStationCartPricing([line],{discountId:'old',taxRateId:null},catalog).error);
 assert.equal(stationPricingMatches(undefined,defaultStationPricing()),true);
 assert.equal(stationPricingMatches({discountId:'d',taxRateId:null},defaultStationPricing()),false);
 assert.equal(stationPricingMatches({discountId:null,taxRateId:'t'},defaultStationPricing()),false);
});
