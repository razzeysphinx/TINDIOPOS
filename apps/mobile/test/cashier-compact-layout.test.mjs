import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {normalizeQuantity} from '../src/features/cashier/cashier-validation.ts';
import {localCartLineTotalMinor} from '../src/features/local-first/local-cart.ts';
const theme=new Proxy(()=>{},{get:()=>theme});
function component(file,name){
 const slots=[];let index=0;
 const jsx=(type,props)=>typeof type==='function'?type(props):({type,props});
 const modules={react:{useState:initial=>{const n=index++;if(!(n in slots))slots[n]=typeof initial==='function'?initial():initial;return[slots[n],value=>{slots[n]=typeof value==='function'?value(slots[n]):value;}];}},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'react-native':{Text:'Text',TextInput:'TextInput',View:'View',Pressable:'Pressable',StyleSheet:{create:value=>value}},'../../ui/tindio-button':{TindioButton:props=>({type:'Button',props})},'../../ui/tindio-input':{TindioInput:props=>({type:'Field',props})},'../../ui/theme':{tindioTheme:theme},'../../ui/tindio-responsive':{useTindioResponsiveLayout:()=>({isLargeText:false})},'../local-first/local-cart':{localCartLineTotalMinor},'./cashier-format':{formatMoney:(value,currency)=>currency+' '+(value/100).toFixed(2)},'./cashier-validation':{normalizeQuantity}};
 const exports={};new Function('exports','require',ts.transpileModule(readFileSync(new URL('../src/features/cashier/'+file,import.meta.url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText)(exports,specifier=>{assert.ok(specifier in modules,specifier);return modules[specifier];});
 return props=>{index=0;return exports[name](props);};
}
function nodes(tree,check){if(Array.isArray(tree))return tree.flatMap(n=>nodes(n,check));if(!tree?.props)return[];return[...(check(tree)?[tree]:[]),...nodes(tree.props.children,check)];}
const find=(tree,type,label)=>nodes(tree,n=>n.type===type&&(n.props.accessibilityLabel===label||n.props.children===label))[0]?.props;
test('cart summary separates review from guarded payment and exposes a return to products',()=>{
 const render=component('cashier-pos-frame.tsx','CashierCartSummary'),calls=[];
 const props={quantity:1,total:'PHP 35.00',cartOpen:false,canCharge:false,onViewCart:()=>calls.push('view'),onCharge:()=>calls.push('charge')};
 let tree=render(props);assert.equal(find(tree,'Button','View cart').disabled,false);assert.equal(find(tree,'Button','Charge').disabled,true);find(tree,'Button','View cart').onPress();assert.deepEqual(calls,['view']);
 tree=render({...props,cartOpen:true,canCharge:true});find(tree,'Button','Back to products');assert.equal(find(tree,'Button','Charge').disabled,false);find(tree,'Button','Charge').onPress();assert.deepEqual(calls,['view','charge']);
 tree=render({...props,disabled:true,canCharge:true});assert.equal(find(tree,'Button','View cart').disabled,true);assert.equal(find(tree,'Button','Charge').disabled,true);
});
test('compact quantity editor retains whole/fractional validation and the configured maximum',()=>{
 const render=component('cashier-cart-line.tsx','CashierCartLine'),calls=[];
 const props={line:{productName:'Bread',priceMinor:3500,manualPriceMinor:null,quantity:1,unit:'each',allowFractionalQuantity:false},currencyCode:'PHP',maxQuantity:10,canEditQuantity:true,canRemove:true,onQuantity:value=>calls.push(value),onNote:()=>{},onReconfigure:()=>{},onRemove:()=>{}};
 let tree=render(props);find(tree,'TextInput','Bread quantity').onChangeText('1.5');tree=render(props);find(tree,'TextInput','Bread quantity').onEndEditing();assert.deepEqual(calls,[]);
 tree=render(props);find(tree,'TextInput','Bread quantity').onChangeText('11');tree=render(props);find(tree,'TextInput','Bread quantity').onEndEditing();assert.deepEqual(calls,[]);
 tree=render({...props,line:{...props.line,allowFractionalQuantity:true}});find(tree,'Button','Increase Bread quantity').onPress();assert.deepEqual(calls,[1.1]);
 tree=render({...props,canRemove:false,canEditQuantity:false});assert.equal(find(tree,'Pressable','Remove Bread').disabled,true);assert.equal(find(tree,'TextInput','Bread quantity').editable,false);
});
test('note entry opens on request and retained notes are visible without being cleared',()=>{
 const props={line:{productName:'Bread',priceMinor:3500,quantity:1,unit:'each',allowFractionalQuantity:false,itemNote:null},currencyCode:'PHP',canEditQuantity:true,canRemove:true,onQuantity:()=>{},onNote:()=>{},onReconfigure:()=>{},onRemove:()=>{}};
 const render=component('cashier-cart-line.tsx','CashierCartLine');let tree=render(props);assert.equal(nodes(tree,n=>n.type==='Field').length,0);find(tree,'Button','Add note to Bread').onPress();tree=render(props);assert.ok(find(tree,'Field','Bread line note'));
 const restored=component('cashier-cart-line.tsx','CashierCartLine');tree=restored({...props,line:{...props.line,itemNote:'No bag'}});assert.equal(find(tree,'Field','Bread line note').value,'No bag');
});
