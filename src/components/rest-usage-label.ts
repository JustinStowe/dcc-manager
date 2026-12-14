/** Identify a healer to the GM without exposing database identifiers in controls. */
export function restUsageLabel(key:string,label:string,entries:readonly {id:string;name:string}[]){
 if(!key.startsWith('first-aid:'))return label;
 return `${label} · healer ${entries.find(e=>e.id===key.slice(10))?.name??'Unavailable'}`;
}
