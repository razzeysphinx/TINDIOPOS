import * as SecureStore from "expo-secure-store";

// Keep the legacy key/count layout; chunk capacity is measured in UTF-8 bytes.
const CHUNK_BYTES = 1800;
const MAX_CHUNKS = 16384;
const metadataKey = (key:string) => key+".__chunks";
const chunkKey = (key:string,index:number) => key+".__"+index;
const operations = new Map<string,Promise<void>>();

async function withKey<T>(key:string,operation:()=>Promise<T>):Promise<T>{
  const previous=operations.get(key)??Promise.resolve();
  let release!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  operations.set(key,held);
  await previous;
  try{return await operation();}
  finally{release();if(operations.get(key)===held)operations.delete(key);}
}

async function chunkCount(key:string){
  const raw=await SecureStore.getItemAsync(metadataKey(key));
  if(raw===null){
    if(await SecureStore.getItemAsync(chunkKey(key,0))!==null)throw Error("Secure storage contains an unfinished value. Retry recovery; saved work has not been cleared.");
    return 0;
  }
  const count=Number(raw);
  if(!/^[1-9][0-9]*$/.test(raw)||!Number.isSafeInteger(count)||count>MAX_CHUNKS)throw Error("Secure storage metadata needs recovery. Saved work has not been cleared.");
  return count;
}

function splitValue(value:string){
  const chunks:string[]=[];let chunk="",bytes=0;
  for(const character of value){
    const point=character.codePointAt(0)!;
    if(point>=0xd800&&point<=0xdfff)throw Error("Secure storage value contains invalid Unicode.");
    const size=point<=0x7f?1:point<=0x7ff?2:point<=0xffff?3:4;
    if(bytes+size>CHUNK_BYTES){chunks.push(chunk);chunk="";bytes=0;}
    chunk+=character;bytes+=size;
    if(chunks.length>=MAX_CHUNKS)throw Error("Secure storage value is too large.");
  }
  chunks.push(chunk);return chunks;
}

export const secureStorage={
  getItem(key:string):Promise<string|null>{return withKey(key,async()=>{
    const count=await chunkCount(key);if(!count)return null;
    const chunks=await Promise.all(Array.from({length:count},(_,index)=>SecureStore.getItemAsync(chunkKey(key,index))));
    if(chunks.some(chunk=>chunk===null))throw Error("Secure storage is incomplete. Retry recovery; saved work has not been cleared.");
    return chunks.join("");
  });},
  setItem(key:string,value:string):Promise<void>{return withKey(key,async()=>{
    const chunks=splitValue(value),previousCount=await chunkCount(key);
    for(let index=0;index<chunks.length;index++)await SecureStore.setItemAsync(chunkKey(key,index),chunks[index]);
    await SecureStore.setItemAsync(metadataKey(key),String(chunks.length));
    for(let index=chunks.length;index<previousCount;index++)await SecureStore.deleteItemAsync(chunkKey(key,index));
  });},
  removeItem(key:string):Promise<void>{return withKey(key,async()=>{
    const count=await chunkCount(key);
    for(let index=0;index<count;index++)await SecureStore.deleteItemAsync(chunkKey(key,index));
    await SecureStore.deleteItemAsync(metadataKey(key));
  });},
};
