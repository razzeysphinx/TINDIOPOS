// Presentation-only cash choices. Canonical checkout remains the financial writer.
const MAX_INPUT_MINOR=999_999_999_999;
export function stationCashTenderChoices(totalMinor:number,currencyCode:string){
 if(!Number.isSafeInteger(totalMinor)||totalMinor<=0||totalMinor>MAX_INPUT_MINOR)return [];
 const candidates=currencyCode==="PHP"?[2000,5000,10000,20000,50000,100000]:[];
 return [totalMinor,...candidates.filter(value=>value>totalMinor).slice(0,3)];
}
export function stationCashTenderInput(minor:number){
 if(!Number.isSafeInteger(minor)||minor<=0||minor>MAX_INPUT_MINOR)throw Error("Cash amount is outside the input range.");
 return Math.floor(minor/100)+"."+String(minor%100).padStart(2,"0");
}
export function stationCashTenderFeedback(totalMinor:number,tenderedMinor:number|null):{kind:"ENTER"|"SHORT"|"CHANGE";amountMinor:number|null}{
 if(!Number.isSafeInteger(totalMinor)||totalMinor<=0||totalMinor>MAX_INPUT_MINOR||tenderedMinor===null||!Number.isSafeInteger(tenderedMinor)||tenderedMinor<0||tenderedMinor>MAX_INPUT_MINOR)return {kind:"ENTER",amountMinor:null};
 return tenderedMinor<totalMinor?{kind:"SHORT",amountMinor:totalMinor-tenderedMinor}:{kind:"CHANGE",amountMinor:tenderedMinor-totalMinor};
}
