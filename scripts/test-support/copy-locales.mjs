import fs from 'node:fs';
import path from 'node:path';
export function copyLocales(destination){
 fs.mkdirSync(destination,{recursive:true});
 fs.copyFileSync(new URL('../openclaw-runtime/a100-i18n.cjs',import.meta.url),path.join(destination,'a100-i18n.cjs'));
 fs.cpSync(new URL('../openclaw-runtime/locales/',import.meta.url),path.join(destination,'locales'),{recursive:true});
 fs.copyFileSync(new URL('../../a100-web/assets/a100-i18n.js',import.meta.url),path.join(destination,'a100-i18n.js'));
}
