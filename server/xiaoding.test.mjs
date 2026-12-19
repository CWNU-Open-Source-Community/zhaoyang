import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDecipheriv } from 'node:crypto';
import { createXiaodingService as createService, xiaodingYuan } from './xiaoding-service.mjs';
import { createXiaodingHandler } from './xiaoding-bridge.mjs';
import { createXiaodingCrypto } from './xiaoding-crypto.mjs';

const TEST_CONFIG = Object.freeze({
  XIAODING_AES_KEY: '0123456789abcdef',
  XIAODING_AES_IV: 'fedcba9876543210',
  XIAODING_CLIENT_SECRET: 'fictional-client-secret',
});
const { encrypt: encryptXiaoding, decrypt: decryptXiaoding } = createXiaodingCrypto(TEST_CONFIG);
const createXiaodingService = options => createService({ config: TEST_CONFIG, ...options });

const PHONE = '13800138000';
const PASSWORD = 'Demo123';
const TOKEN = 'mock-account-private-token';
const ROTATED = 'mock-rotated-private-token';
const CAPTCHA_KEY = '0123456789abcdef';
const reply = (data, code = 1, message = '', headers) => Response.json({ code, data, message }, { headers });
function png(width, height) {
  const bytes = Buffer.alloc(24); Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes); bytes.write('IHDR',12); bytes.writeUInt32BE(width,16); bytes.writeUInt32BE(height,20); return bytes.toString('base64');
}
const captcha = () => ({ originalImageBase64: png(320,155), jigsawImageBase64: png(60,155), token: 'mock-captcha-platform-token', secretKey: CAPTCHA_KEY, point: { x: 123, y: 5 } });
const wallet = () => ({ guid: 'wallet-A', userGuid: 'user-A', money: 12.34, consumeEnterpriseGuid: 'merchant-A', consumeEnterpriseAlias: '校内热水', status: 1, payStatus: 1, privateExtra: TOKEN });
const bill = () => ({ guid: 'order-A', walletGuid: 'wallet-A', serviceEnterpriseGuid: 'merchant-A', orderNo: 'A001', productBody: '热水消费', serviceEnterpriseName: '校内热水', orderCountPrice: 1.23, orderStatusCode: '022006', orderStatus: '已完成', createTime: '2026-11-03 12:00:00', privateExtra: TOKEN });

function mockOfficial(calls, overrides = {}) {
  return async (url, options) => {
    const request = { url: new URL(url), options, body: options.body ? JSON.parse(options.body) : null };
    calls.push(request);
    if (overrides.handle) { const custom = await overrides.handle(request); if (custom) return custom; }
    const path = request.url.pathname;
    if (path.endsWith('/captcha/get')) return reply(captcha());
    if (path.endsWith('/captcha/check')) return reply({ result: true });
    if (path.endsWith('/sms/encrypt/send')) return reply(true);
    if (/\/login(?:\/captcha)?$/.test(path)) return reply(encryptXiaoding({ access_token: TOKEN, refresh_token: 'never-returned-refresh', user: { guid: 'user-A', phone: PHONE, alias: '测试校友' }, expires_in: 3600 }));
    if (path.includes('/wallet/outside/')) return reply(wallet(), 1, '', { Authorization: `Bearer ${ROTATED}` });
    if (path.endsWith('/order/fuzzy')) return Response.json({ code: 1, data: [bill()], total: 1 });
    if (path.endsWith('/water-state')) return reply(null);
    throw new Error('unexpected official route');
  };
}
async function manualMockCaptcha(service, id) {
  // A simulated human coordinate for mock-only images; never solves or submits a real challenge.
  const challenge = await service.captcha(id);
  await service.checkCaptcha(challenge.id, challenge.result.challengeId, 12.5);
  return challenge;
}
async function passwordLogin(service) {
  const challenge = await manualMockCaptcha(service);
  return service.login(challenge.id, { phone: PHONE, mode: 'password', password: PASSWORD, challengeId: challenge.result.challengeId });
}

test('missing or malformed private configuration fails before any official request', async () => {
  for (const config of [{}, { ...TEST_CONFIG, XIAODING_AES_IV: 'too-short' }]) {
    let requests = 0;
    const service = createService({ config, fetchImpl: async () => { requests++; throw new Error('unexpected network'); } });
    assert.equal(service.session().account.state, 'not-connected');
    await assert.rejects(service.captcha(), error => {
      assert.equal(error.status, 503);
      assert.equal(error.reason, 'configuration-required');
      assert.match(error.message, /XIAODING_AES_(?:KEY|IV).*\.env\.local/);
      return true;
    });
    assert.equal(requests, 0);
  }
});

test('native encrypted password login follows manual captcha, verifies own wallet and keeps credentials out of the browser', async () => {
  const calls = [];
  const service = createXiaodingService({ fetchImpl: mockOfficial(calls), now: () => Date.UTC(2026,10,3) });
  const challenge = await service.captcha();
  assert.equal(challenge.result.width, 320); assert.equal(challenge.result.pieceWidth, 60); assert.equal(challenge.result.pieceHeight, 155);
  assert.equal(challenge.result.initialX, 0);
  assert.ok(!JSON.stringify(challenge.result).includes(CAPTCHA_KEY));
  assert.ok(!JSON.stringify(challenge.result).includes('mock-captcha-platform-token'));
  assert.equal(challenge.result.point, undefined);
  await assert.rejects(service.login(challenge.id, { phone: PHONE, mode: 'password', password: PASSWORD, challengeId: challenge.result.challengeId }), { reason: 'captcha-required' });
  await service.checkCaptcha(challenge.id, challenge.result.challengeId, 12.5);
  const check = calls.find(call => call.url.pathname.endsWith('/captcha/check'));
  const decipher = createDecipheriv('aes-128-ecb', Buffer.from(CAPTCHA_KEY), null);
  const coordinate = JSON.parse(Buffer.concat([decipher.update(Buffer.from(check.body.pointJson,'base64')),decipher.final()]).toString());
  assert.deepEqual(coordinate, { x: 12.5, y: 5 });
  const login = await service.login(challenge.id, { phone: PHONE, mode: 'password', password: PASSWORD, challengeId: challenge.result.challengeId });
  const upstream = calls.find(call => call.url.pathname.endsWith('/encrypt/login'));
  const payload = decryptXiaoding(upstream.body.encryptParam);
  assert.deepEqual(Object.keys(payload).sort(), ['clientID','clientSecret','password','username']);
  assert.equal(payload.username, PHONE); assert.equal(payload.password, PASSWORD);
  assert.equal(upstream.url.origin, 'https://xiaodingoo.com');
  assert.equal(upstream.url.pathname, '/gateway/authorization/oauth2/whole/encrypt/login');
  assert.deepEqual(Object.keys(upstream.body), ['encryptParam']);
  assert.equal(upstream.options.headers.Authorization, undefined);
  assert.ok(calls.every(call => call.options.redirect === 'manual' && call.options.credentials === 'omit'));
  const walletRead = calls.find(call => call.url.pathname.includes('/wallet/outside/'));
  assert.equal(walletRead.options.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(walletRead.options.headers['Tenant-User-Guid'], 'user-A');
  assert.equal(login.result.account.state, 'connected'); assert.equal(login.result.account.phoneMasked, '138****8000');
  assert.equal(service.session(challenge.id).account.state, 'not-connected');
  const result = await service.wallet(login.id);
  assert.equal(result.unit, 'CNY'); assert.equal(result.balanceYuan, '12.34'); assert.equal(result.scope, 'merchant');
  assert.equal(result.availableYuan, undefined); assert.equal(result.availability, 'project-required');
  assert.equal(result.merchantName, '校内热水');
  assert.equal(calls.at(-1).options.headers.Authorization, `Bearer ${ROTATED}`);
  for (const secret of [TOKEN, ROTATED, 'never-returned-refresh', PASSWORD, payload.clientSecret]) {
    assert.ok(!JSON.stringify([login.result,result,service.session(login.id)]).includes(secret));
  }
});

test('SMS send is explicit, encrypted, cooled down and tied to this browser phone', async () => {
  const calls = []; const service = createXiaodingService({ fetchImpl: mockOfficial(calls) });
  await assert.rejects(service.sendCode(undefined, 'invalid'), { status: 400 }); assert.equal(calls.length, 0);
  const sent = await service.sendCode(undefined, PHONE);
  assert.equal(sent.result.sent, true); assert.equal(sent.result.retryAfter, 60);
  assert.deepEqual(decryptXiaoding(calls[0].body.encryptParam), { phone: PHONE });
  assert.equal(calls[0].url.pathname, '/gateway/notice/api/sms/encrypt/send');
  await assert.rejects(service.sendCode(sent.id, PHONE), { status: 429, retryAfter: 60 });
  const challenge = await manualMockCaptcha(service, sent.id);
  const login = await service.login(sent.id, { phone: PHONE, mode: 'sms', code: '12345', challengeId: challenge.result.challengeId });
  assert.equal(login.result.account.state, 'connected');
  const request = calls.find(call => call.url.pathname.endsWith('/login/captcha'));
  const inner = decryptXiaoding(request.body.encryptParam);
  assert.equal(inner.captcha, '12345'); assert.equal(inner.password, undefined);
});

test('captcha check is one attempt, login consumes its result, invalid coordinates never reach the platform', async () => {
  const calls = []; const service = createXiaodingService({ fetchImpl: mockOfficial(calls) });
  const challenge = await service.captcha();
  for (const x of [-1,261,NaN,'12']) await assert.rejects(service.checkCaptcha(challenge.id,challenge.result.challengeId,x), { status: 400 });
  assert.equal(calls.length,1);
  await service.checkCaptcha(challenge.id,challenge.result.challengeId,12);
  await assert.rejects(service.checkCaptcha(challenge.id,challenge.result.challengeId,12), { status: 409 });
  await service.login(challenge.id,{ phone:PHONE,mode:'password',password:PASSWORD,challengeId:challenge.result.challengeId });
  await assert.rejects(service.login(challenge.id,{ phone:PHONE,mode:'password',password:PASSWORD,challengeId:challenge.result.challengeId }), { status:409 });
  const failed = createXiaodingService({ fetchImpl: mockOfficial([], { handle: request => request.url.pathname.endsWith('/captcha/check') ? reply({result:false}) : null }) });
  const other = await failed.captcha();
  await assert.rejects(failed.checkCaptcha(other.id,other.result.challengeId,20), { reason:'captcha-rejected' });
  await assert.rejects(failed.checkCaptcha(other.id,other.result.challengeId,20), { status:409 });
});

test('account expiry, logout and platform 401 affect only the selected Xiaoding session', async () => {
  let now = 0, rejectWallet = false;
  const calls = []; const service = createXiaodingService({ now:() => now, fetchImpl:mockOfficial(calls, { handle: request => rejectWallet && request.url.pathname.includes('/wallet/outside/') ? new Response(null,{status:401}) : null }) });
  const first = await passwordLogin(service), second = await passwordLogin(service);
  service.logout(first.id);
  assert.equal(service.session(first.id).account.state,'not-connected'); assert.equal(service.session(second.id).account.state,'connected');
  rejectWallet = true;
  await assert.rejects(service.wallet(second.id), { status:401 }); assert.equal(service.session(second.id).account.state,'not-connected');
  rejectWallet = false; const third = await passwordLogin(service);
  now += 3_600_001;
  assert.equal(service.session(third.id).account.state,'not-connected');
  await assert.rejects(service.wallet(third.id), { status:401 });
});

test('own-wallet bills retain yuan and official order states; ownership and unknown monetary formats are rejected', async () => {
  assert.equal(xiaodingYuan(123.45),'123.45'); assert.equal(xiaodingYuan('5'),'5.00'); assert.equal(xiaodingYuan('-0.50'),'-0.50');
  assert.equal(xiaodingYuan('1.234'),'1.234'); assert.equal(xiaodingYuan('1.230'),'1.23');
  for (const value of [undefined,NaN,Infinity,'1.2345','¥12','1e2']) assert.throws(() => xiaodingYuan(value), { status:502 });
  const calls=[]; const service=createXiaodingService({fetchImpl:mockOfficial(calls)}); const login=await passwordLogin(service);
  const result=await service.bills(login.id,1);
  assert.equal(result.items[0].amountYuan,'1.23'); assert.equal(result.items[0].state,'completed'); assert.equal(result.items[0].stateLabel,'已完成'); assert.equal(result.hasMore,false);
  assert.equal(result.items[0].privateExtra,undefined);
  const read=calls.find(call=>call.url.pathname.endsWith('/order/fuzzy'));
  assert.equal(read.url.searchParams.get('walletGuid'),'wallet-A'); assert.equal(read.url.searchParams.get('serviceEnterpriseGuid'),'merchant-A');
  await assert.rejects(service.bills(login.id,0),{status:400});
  const bad=createXiaodingService({fetchImpl:mockOfficial([], {handle:request=>request.url.pathname.endsWith('/order/fuzzy') ? reply([{...bill(),walletGuid:'wallet-B'}]) : null})});
  const another=await passwordLogin(bad); await assert.rejects(bad.bills(another.id),{reason:'identity-mismatch'});
});

test('water-state returns only the current account cloud record and makes no physical-device association',async()=>{
  let water=null, showerFails=false;
  const calls=[];
  const service=createXiaodingService({fetchImpl:mockOfficial(calls, {handle:request=>request.url.pathname.endsWith('/water-state') ? request.url.pathname.includes('/singleroom/') ? showerFails ? new Response(null,{status:503}) : reply(null) : reply(water) : null})});
  const login=await passwordLogin(service);
  assert.equal((await service.waterState(login.id)).state,'empty');
  water={guid:'water-A',userGuid:'wallet-A',status:3,terminalName:'热水设备',money:0.12,metadata:'never-return-metadata',passData:'never-return-authorization'};
  const result=await service.waterState(login.id);
  assert.equal(result.state,'read'); assert.equal(result.deviceAssociation,'unverified'); assert.equal(result.water.statusCode,3);
  assert.equal(result.water.kind,'drinking'); assert.equal(result.records.length,1);
  assert.ok(calls.filter(call=>call.url.pathname.endsWith('/water-state')).every(call=>call.url.searchParams.get('userGuid')==='wallet-A'));
  assert.equal(result.water.amountYuan,'0.12'); assert.equal(result.water.metadata,undefined); assert.equal(result.water.passData,undefined);
  showerFails=true; assert.equal((await service.waterState(login.id)).state,'partial');
  water.userGuid='user-B'; await assert.rejects(service.waterState(login.id),{reason:'identity-mismatch'});
});

test('live omitted-data success is empty while a missing shower project remains explicitly pending',async()=>{
  let showerNeedsProject=true;
  const service=createXiaodingService({fetchImpl:mockOfficial([], {handle:request=>request.url.pathname.endsWith('/water-state')
    ? Response.json(request.url.pathname.includes('/singleroom/') && showerNeedsProject
      ? {code:0,message:'请在Header中设置Tenant-Enterprise-No参数',total:0}
      : {code:1,message:'success',total:0}) : null})});
  const login=await passwordLogin(service);
  const partial=await service.waterState(login.id);
  assert.equal(partial.state,'partial'); assert.deepEqual(partial.records,[]);
  assert.equal(partial.sources[0].reason,'project-required');
  assert.match(partial.sources[0].message,/选择用水项目/);
  assert.equal(partial.sources[1].state,'empty');
  showerNeedsProject=false;
  assert.equal((await service.waterState(login.id)).state,'empty');
});

test('malformed water records do not become empty or an ownership mismatch',async()=>{
  let water={};
  const service=createXiaodingService({fetchImpl:mockOfficial([], {handle:request=>request.url.pathname.endsWith('/water-state') ? reply(water) : null})});
  const login=await passwordLogin(service);
  for (water of [{},false,'',[],{guid:'invalid id'}]) {
    await assert.rejects(service.waterState(login.id),{reason:'invalid-response'});
  }
  water={guid:'record-A',userGuid:'wallet-B'};
  await assert.rejects(service.waterState(login.id),{reason:'identity-mismatch'});
});

test('Vite service replacement preserves its own memory sessions and logout without leaking to independent services',async()=>{
  const state={contexts:new Map(),cooldowns:new Map()};
  const oldService=createXiaodingService({...state,fetchImpl:mockOfficial([])});
  const login=await passwordLogin(oldService);
  const replacement=createXiaodingService({...state,fetchImpl:mockOfficial([])});
  assert.equal(replacement.session(login.id).account.state,'connected');
  assert.equal((await replacement.wallet(login.id)).balanceYuan,'12.34');
  assert.equal(createXiaodingService({fetchImpl:mockOfficial([])}).session(login.id).account.state,'not-connected');
  replacement.logout(login.id);
  assert.equal(oldService.session(login.id).account.state,'not-connected');
});

test('authentication errors, unsafe response bodies and incorrect login identities never create a session',async()=>{
  for(const handle of [
    request=>request.url.pathname.endsWith('/login')?reply(null,0,'密码错误，请重试'):null,
    request=>request.url.pathname.endsWith('/login')?reply('not-encrypted-data'):null,
    request=>request.url.pathname.endsWith('/login')?reply(encryptXiaoding({access_token:TOKEN,user:{guid:'user-A',phone:'13900139000'}})):null,
    request=>request.url.pathname.includes('/wallet/outside/')?reply({...wallet(),userGuid:'user-B'}):null,
  ]){
    const service=createXiaodingService({fetchImpl:mockOfficial([],{handle})}); const challenge=await manualMockCaptcha(service);
    await assert.rejects(service.login(challenge.id,{phone:PHONE,mode:'password',password:PASSWORD,challengeId:challenge.result.challengeId}));
    assert.equal(service.session(challenge.id).account.state,'not-connected');
  }
  for(const response of [new Response(null,{status:302,headers:{Location:'http://127.0.0.1'}}),new Response('<html>error</html>'),new Response('x'.repeat(2*1024*1024+1))]){
    const service=createXiaodingService({fetchImpl:async()=>response}); await assert.rejects(service.captcha(),{status:502});
  }
});

test('Vite handler protects local Origin, Host, exact parameters and HttpOnly independent cookie',async t=>{
  const calls=[]; const service=createXiaodingService({fetchImpl:mockOfficial(calls)});
  let handler;const server=http.createServer((req,res)=>handler(req,res,()=>{res.writeHead(404);res.end();}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); const port=server.address().port;handler=createXiaodingHandler({service,port});
  t.after(()=>{server.closeAllConnections();server.close();});
  const base=`http://127.0.0.1:${port}/api/xiaoding`;const headers={Origin:`http://127.0.0.1:${port}`,'Content-Type':'application/json'};
  const post=(path,body,extra={})=>fetch(base+path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
  assert.equal((await post('/auth/code',{phone:PHONE},{Origin:''})).status,403);
  assert.equal((await post('/auth/code',{phone:PHONE},{Origin:'https://evil.test'})).status,403);
  assert.equal((await post('/auth/code',{phone:PHONE},{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post('/auth/code',{phone:PHONE,userGuid:'user-B'})).status,400);
  assert.equal((await fetch(base+'/auth/code?phone='+PHONE)).status,400);
  assert.equal((await fetch(base+'/wallet?userGuid=user-B')).status,400);
  const hostStatus=await new Promise((resolve,reject)=>{const req=http.get(base+'/wallet',{headers:{Host:'evil.test'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});
  assert.equal(hostStatus,403);
  assert.equal(calls.length,0);
  const got=await post('/auth/captcha',{});assert.equal(got.status,200);
  const challenge=await got.json();const cookie=got.headers.get('set-cookie');
  assert.match(cookie,/cwnu_xiaoding_session=[a-f0-9]{64}; Path=\/api\/xiaoding; HttpOnly; SameSite=Strict/);
  assert.ok(!cookie.includes('haile'));const cookieHeader=cookie.split(';')[0];
  assert.equal((await post('/auth/captcha/check',{challengeId:challenge.challengeId,x:12},{Cookie:cookieHeader})).status,200);
  const logged=await post('/auth/login',{phone:PHONE,mode:'password',password:PASSWORD,challengeId:challenge.challengeId},{Cookie:cookieHeader});
  assert.equal(logged.status,200);assert.equal((await logged.json()).account.state,'connected');
  const finalCookie=logged.headers.get('set-cookie').split(';')[0];assert.notEqual(finalCookie,cookieHeader);
  assert.equal((await (await fetch(base+'/wallet',{headers:{Cookie:finalCookie}})).json()).balanceYuan,'12.34');
  const out=await post('/auth/logout',{}, {Cookie:finalCookie});assert.equal((await out.json()).account.state,'not-connected');
  assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await (await fetch(base+'/session',{headers:{Cookie:finalCookie}})).json()).account.state,'not-connected');
});
