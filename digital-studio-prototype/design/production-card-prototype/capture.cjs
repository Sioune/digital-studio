'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});
  await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
  await page.locator('.pc-card').last().waitFor();await page.locator('.pc-card').first().hover();
  await page.screenshot({path:path.join(__dirname,'desktop-candidate.png')});
  await page.setViewportSize({width:390,height:844});await page.mouse.move(0,0);await page.locator('.pc-card').first().locator('summary').click();
  await page.screenshot({path:path.join(__dirname,'mobile-candidate.png'),fullPage:true});
  const result={cards:await page.locator('.pc-card').count(),unknownFacts:await page.locator('[data-work-id="unknown-case"] .pc-fact.unknown').count(),actualSourceLinks:await page.locator('.pc-hero[href]').count(),imagesLoaded:await page.locator('.pc-image').evaluateAll(images=>images.every(i=>i.complete&&i.naturalWidth>0))};
  if(result.cards!==3||result.unknownFacts!==3||result.actualSourceLinks!==2||!result.imagesLoaded)throw Error('Candidate layout did not load expected source image or unknown fact');
  console.log(JSON.stringify(result));
 }finally{await browser.close()}
})().catch(error=>{console.error(error.message);process.exitCode=1});
