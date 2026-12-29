import {createRequire} from 'module';const {chromium}=createRequire(import.meta.url)('playwright');
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
export const launch=()=>chromium.launch({executablePath:'/usr/bin/google-chrome',args}).catch(()=>chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}));
