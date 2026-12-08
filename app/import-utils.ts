export function clientKeys(d:Record<string,any>){return [d.name?'name:'+String(d.name).trim().toLowerCase().replace(/\s+/g,' '):'',d.email?'email:'+String(d.email).trim().toLowerCase():'',d.phone&&String(d.phone).replace(/\D/g,'')?'phone:'+String(d.phone).replace(/\D/g,''):''].filter(Boolean)}
export function parseCSV(source:string){
 const text=source.replace(/^\uFEFF/,'');let quote=false,counts=[0,0,0];const delimiters=[',',';','\t'];
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){i++;continue}quote=!quote}if(!quote){if(c==='\n'||c==='\r')break;const n=delimiters.indexOf(c);if(n>=0)counts[n]++}}
 const delim=delimiters[counts.indexOf(Math.max(...counts))];const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===delim&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell=''}else cell+=c}
 if(quoted)throw Error('Een aanhalingsteken is niet afgesloten. Controleer je CSV-bestand.');row.push(cell);if(row.some(v=>v.trim()))rows.push(row);return rows;
}
