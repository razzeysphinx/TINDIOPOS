// Sample UI data only. These identifiers and credentials have no live authority.
const id = (n: number) => `27000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
export const UPX_PREVIEW_FIXTURE = {
  organizationId: id(1), deviceId: id(2), storeId: id(3), registerId: id(4),
  employeeId: id(5), policyId: id(6), paymentId: id(7), shiftId: id(8), profileId: id(9),
  secret: "e".repeat(64),
  organizationName: "Sample Corner Store", storeName: "Sample Main Store", registerName: "Sample Register",
  ownerName: "Preview Owner",
  pricing:{canApplyDiscounts:true,discounts:[{id:id(22),name:'Sample 10% off',discountType:'percentage',percentageBps:1000,amountMinor:null},{id:id(23),name:'Sample PHP5 off',discountType:'fixed_amount',percentageBps:null,amountMinor:500}],taxRates:[{id:id(20),name:'Sample VAT12%',rateBps:1200,isInclusive:false,isDefault:false},{id:id(21),name:'Sample VAT included',rateBps:1200,isInclusive:true,isDefault:false}]},
  items: [
    {productId:id(10),variantId:null,name:"Sample bread",sku:"DEMO-BREAD",unit:"each",priceMinor:3500},
    {productId:id(11),variantId:null,name:"Sample coffee",sku:"DEMO-COFFEE",unit:"each",priceMinor:6500},
    {productId:id(12),variantId:null,name:"Sample water",sku:"DEMO-WATER",unit:"each",priceMinor:2000},
    {productId:id(14),variantId:null,name:"Sample custom coffee",sku:"DEMO-CUSTOM",unit:"each",priceMinor:0,isVariablePrice:true,allowFractionalQuantity:true,modifierGroups:[{id:id(15),name:"Milk",minSelections:1,maxSelections:1,options:[{id:id(16),name:"Oat milk",priceMinor:2500},{id:id(17),name:"Soy milk",priceMinor:1500}]}]},
    {productId:id(18),variantId:null,name:"Sample weighed rice",sku:"DEMO-WEIGHT",unit:"kg",priceMinor:5500,allowFractionalQuantity:true},
  ],
} as const;
