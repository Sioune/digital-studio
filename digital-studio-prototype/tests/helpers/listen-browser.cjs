'use strict';
const {randomInt}=require('node:crypto');
// Windows may assign a low ephemeral port that Chromium reserves for another
// protocol. Bind this owned test server to an ordinary high web port instead.
module.exports=async function listenBrowser(server){
 for(let i=0;i<12;i++){
  try{await new Promise((resolve,reject)=>{const failed=e=>{server.off('listening',ready);reject(e)},ready=()=>{server.off('error',failed);resolve()};server.once('error',failed);server.once('listening',ready);server.listen(randomInt(20000,60000),'127.0.0.1')});return}
  catch(error){if(error.code!=='EADDRINUSE')throw error}
 }
 throw Error('No free local browser test port');
};
