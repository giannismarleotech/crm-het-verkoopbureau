import assert from 'node:assert/strict';
import {parseCSV,clientKeys} from '../app/import-utils.ts';
assert.deepEqual(parseCSV('\ufeffBedrijfsnaam;Notities\r\n"A; B";"Regel 1\nRegel 2"'),[['Bedrijfsnaam','Notities'],['A; B','Regel 1\nRegel 2']]);
assert.deepEqual(parseCSV('name,notes\nAcme,"Hij zei ""hallo""; ja"'),[['name','notes'],['Acme','Hij zei "hallo"; ja']]);
assert.throws(()=>parseCSV('name\n"niet gesloten'));
assert.deepEqual(clientKeys({name:' ACME  bv ',email:' INFO@ACME.BE ',phone:'+32 123'}),['name:acme bv','email:info@acme.be','phone:32123']);
console.log('PASS: CSV delimiters, BOM, quoted lines, escaped quotes, malformed input and client keys');
