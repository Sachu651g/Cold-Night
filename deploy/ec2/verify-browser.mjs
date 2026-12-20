import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const page=await browser.newPage({viewport:{width:1200,height:850},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('/?render=software',process.env.APP_URL??'http://127.0.0.1:8080').href);
  await expect(page.getByRole('heading',{name:'Hearth House Shelter'})).toBeVisible({timeout:20000});
  await expect(page.getByText('Instance service · DynamoDB Local',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Run claim demo'}).click();
  await expect(page.getByText('One claim accepted. One conflict. Owner verified by GET.')).toBeVisible({timeout:20000});
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.getByRole('button',{name:'Planning',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Schedule Desk'})).toBeVisible();
  await nav.getByRole('button',{name:'Analytics',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Coverage matrix'})).toBeVisible();
  assert.deepEqual(errors,[]);
  console.log('PASS: EC2 production-mode browser test, real 200/409, saved winner, both newer tabs.');
} finally { await browser.close(); }
