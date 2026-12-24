import {readFileSync,writeFileSync,mkdirSync,cpSync} from "node:fs";
import {join,dirname} from "node:path";
const root="src-tauri/gen/android";
const pkg="io.github.farzadtaherzade.margivo";
for(const path of ["app/build.gradle.kts","app/src/main/AndroidManifest.xml","app/src/main/java/com/bilingify/readest/MainActivity.kt"]){
 const out=join(root,path.replace("com/bilingify/readest",pkg.replaceAll(".","/")));
 mkdirSync(dirname(out),{recursive:true});
 let s=readFileSync(join("android-template",path),"utf8").replaceAll("com.bilingify.readest",pkg);
 if(path.endsWith(".xml"))s=s.replace(/<intent-filter\b[^>]*>[\s\S]*?<\/intent-filter>/g,x=>/readest-onedrive|com\.googleusercontent|web\.readest\.com/.test(x)?"":x).replaceAll('android:scheme="readest"','android:scheme="margivo"');
 writeFileSync(out,s);
}
for(const dir of ["values","xml","drawable"])cpSync("android-template/app/src/main/res/"+dir,root+"/app/src/main/res/"+dir,{recursive:true});
const rust="src-tauri/src/android/eink.rs";
writeFileSync(rust,readFileSync(rust,"utf8").replaceAll("Java_com_bilingify_readest_", "Java_"+pkg.replaceAll(".","_")+"_"));
