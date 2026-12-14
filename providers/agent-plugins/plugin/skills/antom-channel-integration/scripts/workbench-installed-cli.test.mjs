import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { channel } from 'node:diagnostics_channel';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { availableImplementationTools, implementationPrompt, launchImplementationDesktop } from './workbench-implementation.mjs';

const source = fileURLToPath(new URL('./aci-cli/', import.meta.url));
const scratch = fileURLToPath(new URL('../../../artifacts/', import.meta.url));
const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/java') : 'java';
const javaReady = spawnSync(java, ['-version'], { stdio:'ignore' }).status === 0;

test('a clean installed launcher generates an adapter with its bundled SDK and no Maven build directory', { skip:!javaReady }, async t => {
  await mkdir(scratch, { recursive:true });
  const root = await mkdtemp(path.join(scratch, 'aci-cli-install-'));
  t.after(() => rm(root, { recursive:true, force:true }));
  const install = path.join(root, "Developer's tools", 'aci-cli');
  await mkdir(install, { recursive:true });
  for (const entry of ['aci-cli.jar','bin','sdk']) {
    await cp(path.join(source,entry), path.join(install,entry), { recursive:true });
  }
  const directory = path.join(root,'adapter');
  const result = spawnSync('sh',[path.join(install,'bin/aci'),'init','--config',path.join(source,'examples/non-card.json'),
    '--output',directory,'--json'], { cwd:root, encoding:'utf8', timeout:60000 });
  assert.equal(result.status,0,result.stderr || result.stdout);
  const generated = JSON.parse(result.stdout);
  assert.equal(generated.status,'generated');
  const files = path.join(directory,'lib/repository/com/alipay/iacqintegrationhub/common-sdk',generated.sdkVersion);
  for (const extension of ['jar','pom']) {
    const name = 'common-sdk-' + generated.sdkVersion + '.' + extension;
    assert.deepEqual(await readFile(path.join(files,name)), await readFile(path.join(install,'sdk',name)));
  }
  await assert.rejects(stat(path.join(install,'target')), { code:'ENOENT' });
});

test('one shared webhook generates the selected refund and cancellation SPIs without advertising payment', {skip:!javaReady}, async t => {
  await mkdir(scratch,{recursive:true});
  const root=await mkdtemp(path.join(scratch,'shared-webhook-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const spec=JSON.parse(await readFile(path.join(source,'examples/non-card.json'),'utf8'));
  spec.spi=['notifyRefund','notifyCancel'];
  spec.unifiedNotifications=[...spec.spi];
  const config=path.join(root,'input.json'),directory=path.join(root,'adapter');
  await writeFile(config,JSON.stringify(spec));
  const cli=spawnSync('sh',[path.join(source,'bin/aci'),'init','--spi-only','--config',config,'--output',directory,'--json'],
    {encoding:'utf8',timeout:60000});
  assert.equal(cli.status,0,cli.stderr||cli.stdout);
  const result=JSON.parse(cli.stdout);
  assert.deepEqual(result.methods,['notifyRefund','notifyCancel']);
  const javaFiles=result.files.filter(file=>file.startsWith('src/main/java/')&&file.endsWith('.java'));
  assert.deepEqual(javaFiles.map(file=>path.basename(file)).sort(),['ChannelNotificationService.java','ChannelUnifiedNotificationHandler.java']);
  const spi=await readFile(path.join(directory,javaFiles.find(file=>file.endsWith('NotificationService.java'))),'utf8');
  assert.match(spi,/notifyPayment is outside the selected scope/);
  const handler=await readFile(path.join(directory,javaFiles.find(file=>file.endsWith('Handler.java'))),'utf8');
  assert.match(handler,/void verify\(/);
  assert.match(handler,/NotifyType identifyNotifyType\(/);
});

test('a shared dispute-only webhook generates the typed dispute SPI and a single shared handler', {skip:!javaReady}, async t => {
  await mkdir(scratch, {recursive:true});
  const root = await mkdtemp(path.join(scratch, 'shared-dispute-'));
  t.after(() => rm(root, {recursive:true,force:true}));
  const spec = JSON.parse(await readFile(path.join(source,'examples/non-card.json'), 'utf8'));
  spec.spi = ['notifyDispute'];
  spec.unifiedNotifications = ['notifyDispute'];
  const config = path.join(root,'input.json'), directory = path.join(root,'adapter');
  await writeFile(config, JSON.stringify(spec));
  const result = spawnSync('sh',[path.join(source,'bin/aci'),'init','--spi-only','--config',config,'--output',directory,'--json'],
    {encoding:'utf8',timeout:60000});
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const generated = JSON.parse(result.stdout);
  const sources = generated.files.filter(file => file.startsWith('src/main/java/') && file.endsWith('.java'));
  assert.deepEqual(sources.map(file => path.basename(file)).sort(), ['ChannelDisputeNotificationService.java','ChannelUnifiedNotificationHandler.java']);
  const dispute = await readFile(path.join(directory,sources.find(file => file.endsWith('DisputeNotificationService.java'))), 'utf8');
  assert.match(dispute, /notifyDispute\(DisputeNotifyRequest request\)/);
});

test('desktop tasks implement the original adapter through verified packaging', () => {
  const direct = implementationPrompt({paymentType:'mixed'}, ['pay', 'authorize']);
  assert.match(direct, /implement --project \. --rules .*? --dry-run --json/);
  assert.match(direct, /PlatformChannelHttpService/);
  assert.match(direct, /PlatformChannelSecurityService/);
  assert.match(direct, /mvn test[\s\S]*package --project \. --json[\s\S]*artifact.*sha256/);
  assert.doesNotMatch(direct, /prepare --project|aci-reference|init --config|skipTests/);
  const incoming = implementationPrompt({
    notifications:['notifyOnlineBankPayment','notifyRefund'],
    unifiedNotifications:['notifyOnlineBankPayment'],
  }, ['notifyOnlineBankPayment','notifyRefund']);
  assert.doesNotMatch(incoming, /PlatformChannelHttpService|prepareRoute/);
  assert.match(incoming, /UnifiedNotificationHandler.*verifiedBody/);
  assert.match(incoming, /buildOnlineBankPaymentAck.*ONLINE_BANK_PAYMENT_RESULT/);
  assert.match(incoming, /package --project \. --json/);
});

test('desktop handoffs encode the generated folder as data and send the local note to Qoder', async t => {
  await mkdir(scratch, {recursive:true});
  const directory = await mkdtemp(path.join(scratch, "Desktop + & '#\u652f\u4ed8-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const note = path.join(directory, 'IMPLEMENTATION.md');
  await writeFile(note, 'Local handoff');
  const dispatched = [];
  const runtime = {platform:'darwin', env:{}, run:async (command, args) => {
    if (command === '/usr/bin/osascript') return {stdout:'true\n'};
    assert.equal(command, '/usr/bin/open');
    dispatched.push(args);
  }};
  const tools = await availableImplementationTools(runtime);
  assert.deepEqual(tools.map(({id, available}) => [id, available]), [['codex',true], ['claude',true], ['qoder',true]]);
  assert.equal(dispatched.length, 0);
  for (const id of ['codex', 'claude', 'qoder']) {
    const mode = id === 'qoder' ? 'app' : 'project';
    assert.deepEqual(await launchImplementationDesktop(id, directory, runtime), {mode});
  }
  const [codex, claude] = dispatched.slice(0, 2).map(([uri]) => new URL(uri));
  assert.equal(codex.protocol + '//' + codex.host + codex.pathname, 'codex://threads/new');
  assert.equal(claude.protocol + '//' + claude.host + claude.pathname, 'claude://code/new');
  assert.equal(codex.searchParams.get('path'), directory);
  assert.equal(claude.searchParams.get('folder'), directory);
  assert.match(codex.searchParams.get('prompt'), /IMPLEMENTATION\.md.*antom-channel-integration.*Adapter JAR/);
  assert.equal(claude.searchParams.get('q'), codex.searchParams.get('prompt'));
  assert.ok(!codex.search.includes('+') && !claude.search.includes('+'));
  assert.deepEqual(dispatched[2], ['-a', 'Qoder', note]);
  await assert.rejects(launchImplementationDesktop('other', directory, runtime), {status:422});
  assert.equal(dispatched.length, 3);
});

test('desktop launch requires a registered application and reports native dispatch failures', async () => {
  const unavailable = {platform:'linux', env:{}, run:async () => assert.fail('No graphical desktop')};
  assert.ok((await availableImplementationTools(unavailable)).every(tool => !tool.available));
  const commands = [];
  const runtime = {platform:'linux', env:{DISPLAY:':1'}, run:async (command, args) => {
    commands.push([command, args]);
    if (command === '/usr/bin/xdg-mime') return {stdout:'codex.desktop\n'};
    throw new Error('dispatch failed');
  }};
  await assert.rejects(launchImplementationDesktop('codex', '/project', runtime), {status:409});
  assert.deepEqual(commands.map(([command]) => command), ['/usr/bin/xdg-mime', '/usr/bin/gio']);
  // The system handler is checked again on launch in case the user uninstalled the app.
  runtime.run = async command => { assert.equal(command, '/usr/bin/xdg-mime'); return {stdout:''}; };
  await assert.rejects(launchImplementationDesktop('codex', '/project', runtime), {status:409});
});

test('Linux and Windows dispatch desktop registrations without relying on an agent CLI', async t => {
  await mkdir(scratch, {recursive:true});
  const directory = await mkdtemp(path.join(scratch, "Adapter's project-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const note = path.join(directory, 'IMPLEMENTATION.md');
  await writeFile(note, 'Implementation notes');
  const calls = [];
  const linux = {platform:'linux', env:{WAYLAND_DISPLAY:'wayland-1'}, run:async (command, args) => {
    if (command === '/usr/bin/gio' && args[0] === 'mime') return {stdout:'  qoder-ide.desktop\n  qoder.desktop\n'};
    if (command === '/usr/bin/xdg-mime') return {stdout:'claude-desktop.desktop\n'};
    calls.push([command, args]);
  }};
  await launchImplementationDesktop('qoder', directory, linux);
  await launchImplementationDesktop('claude', directory, linux);
  assert.deepEqual(calls[0], ['/usr/bin/gtk-launch', ['qoder.desktop', pathToFileURL(note).href]]);
  const [program, [operation, uri]] = calls[1];
  assert.equal(program, '/usr/bin/gio');
  assert.equal(operation, 'open');
  assert.equal(new URL(uri).searchParams.get('folder'), directory);
  const qoderExe = 'C:\\Program Files\\Qoder\\Qoder.exe';
  const windows = {platform:'win32', env:{SystemRoot:'C:\\Windows'}, run:async (command, args) => {
    if (command.endsWith('reg.exe')) {
      if (args[1].endsWith('App Paths\\Qoder.exe')) throw new Error('no App Paths registration');
      if (args[1].endsWith('shell\\open\\command')) return {stdout:' (Default)    REG_SZ    "' + qoderExe + '" "%1"\r\n'};
      return {stdout:'URL Protocol REG_SZ'};
    }
    calls.push([command, args]);
  }, start:async (command, args) => { calls.push([command, args]); }};
  await launchImplementationDesktop('qoder', directory, windows);
  await launchImplementationDesktop('codex', directory, windows);
  assert.deepEqual(calls[2], [qoderExe, [note]]);
  assert.equal(calls[3][0], 'C:\\Windows\\System32\\rundll32.exe');
  assert.equal(calls[3][1][0], 'url.dll,FileProtocolHandler');
  assert.equal(new URL(calls[3][1][1]).searchParams.get('path'), directory);
});

test('a clean installed workbench generates directly from scope and hands the selected project to desktop tools', {skip:!javaReady}, async () => {
  await mkdir(scratch,{recursive:true});
  const root=await mkdtemp(path.join(scratch,'aci-workbench-install-'));
  const install=path.join(root,'Installed Skill'), workspace=path.join(root,'workspace');
  let server;
  const children = [];
  const observe = ({process: child}) => children.push(child);
  const spawned = channel('child_process');
  spawned.subscribe(observe);
  try {
    const legacyCatalog = 'src/main/resources/mapping-sdk-fields.json';
    await cp(path.resolve(source,'../..'),install,{recursive:true,
      filter:file=>path.basename(file)!=='target' && file!==path.join(source,legacyCatalog)});
    const {createWorkbenchServer}=await import(pathToFileURL(path.join(install,'scripts/aci-workbench.mjs')));
    const launches=[];
    server=await createWorkbenchServer({workspace,runtime:{cliReady:true,javaReady:true,mavenReady:true},
      launchDesktop:async (id,directory)=>{ launches.push({id,directory}); return {mode:id==='qoder'?'app':'project'}; }});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+server.address().port;
    const call=async (route,body,status=200)=>{
      const response=await fetch(origin+route,body===undefined?{}:{method:'POST',
        headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json();
      assert.equal(response.status,status,JSON.stringify(result.error));
      return result;
    };
    const completed=async ()=>{
      const until=Date.now()+45_000;
      while(Date.now()<until){
        const {project}=await call('/api/state');
        if(project.generation.status==='ready')return project;
        assert.equal(project.generation.status,'running',project.generation.message);
        await new Promise(resolve=>setTimeout(resolve,60));
      }
      assert.fail('Source generation timed out');
    };
    const initial=(await call('/api/state')).project;
    const refundReference = 'event.kind = "REFUNDED"\nSample event: refund.updated';
    const {project:scoped}=await call('/api/scope',{scope:{...initial.scope,institutionCode:'First_Install',paymentType:'non-card',
      capabilities:['pay'],notifications:['notifyRefund','notifyCancel'],
      unifiedNotifications:['notifyRefund','notifyCancel'],unifiedEventRules:{notifyRefund:refundReference},
      securityFeatures:{signature:false,encryption:false},
      vaulting:{supported:false,capabilities:[],notifications:[]},dispute:{supported:false,capabilities:[]}}});
    const base={expectedRevision:scoped.revision,requestId:randomUUID()};
    assert.equal(Object.hasOwn(scoped, 'interfaceMapping'), false);
    await call('/api/generate',{...base,mode:'invalid'},422);
    await call('/api/generate',{...base,expectedRevision:scoped.revision-1},409);
    await call('/api/generate',base,202);
    await call('/api/generate',base,202);
    const during = {...scoped.scope, unifiedEventRules: {...scoped.scope.unifiedEventRules, notifyCancel:'CANCEL_DURING_BUILD'}};
    const inProgress = (await call('/api/scope', {scope:during, expectedRevision:scoped.scopeVersion})).project;
    assert.equal(inProgress.generation.requestId, base.requestId);
    const first=await completed();
    assert.equal(children.length, 2);
    assert.ok(children.every(child => child.spawnfile === java && child.spawnargs.includes('--spi-only')));
    assert.deepEqual(first.generation.files.map(file => file.kind), ['source', 'spec']);
    await call('/api/download/development-jar', undefined, 404);
    assert.equal(first.readiness.deliveryComplete,false);
    await call('/api/generate',base,200);
    const generated=path.join(workspace,'generated');
    assert.deepEqual(await readdir(generated), [first.generation.generationId]);
    const firstHandoff = await call('/api/implementation-handoff');
    const scopePath = path.join(firstHandoff.directory, 'integration-scope.json');
    assert.equal(JSON.parse(await readFile(scopePath,'utf8')).unifiedEventRules.notifyCancel, 'CANCEL_DURING_BUILD');
    await call('/api/scope',{scope:scoped.scope,expectedRevision:inProgress.scopeVersion});
    const originalSource = path.join(firstHandoff.directory, first.generation.implementationFile);
    await writeFile(originalSource, 'developer-owned source');
    const frozenZip = Buffer.from(await (await fetch(origin+'/api/download/source')).arrayBuffer());
    assert.ok(frozenZip.includes(Buffer.from('common-sdk-' + first.generation.sdkVersion + '.jar')));
    assert.ok(!frozenZip.includes(Buffer.from('development-artifacts/')));

    // Only the retired mapping editor reads the bundled field catalog during this workflow.
    await cp(path.join(source,legacyCatalog), path.join(install,'scripts/aci-cli',legacyCatalog));
    const legacy = {status:'draft',interfaces:[{method:'pay',name:'Old protocol',request:[
      {path:'legacy_order',type:'string',required:true,aisField:'paymentRequestId'},
    ],response:[]}]};
    const {project:legacySaved}=await call('/api/interface-mapping',{...legacy,expectedRevision:first.revision,expectedMappingRevision:0});
    assert.equal(legacySaved.generation.generationId, first.generation.generationId);
    assert.deepEqual(Buffer.from(await (await fetch(origin+'/api/download/source')).arrayBuffer()), frozenZip);

    await call('/api/generate',{...base,mode:'mapped',expectedMappingRevision:0,requestId:randomUUID()},202);
    const final=await completed();
    assert.deepEqual(final.interfaceMapping,legacySaved.interfaceMapping);
    assert.equal(await readFile(originalSource, 'utf8'), 'developer-owned source');
    const spec=await call('/api/download/spec');
    assert.equal(Object.hasOwn(spec,'fieldMappings'),false);
    const diskState=JSON.parse(await readFile(path.join(workspace,'project.json'),'utf8'));
    const output=path.dirname(diskState.generation.files.find(file=>file.kind==='source').storagePath);
    const files=await readdir(path.join(output,spec.artifactId),{recursive:true});
    const sources=files.filter(file=>file.startsWith('src/main/java/')&&file.endsWith('.java'));
    assert.deepEqual(sources.map(file=>path.basename(file)).sort(),['ChannelNotificationService.java','ChannelPaymentService.java','ChannelUnifiedNotificationHandler.java']);
    assert.deepEqual(spec.unifiedNotifications,['notifyRefund','notifyCancel']);
    assert.equal(Object.hasOwn(spec,'unifiedEventRules'),false);
    const handler = await readFile(path.join(output,spec.artifactId,sources.find(file=>file.endsWith('UnifiedNotificationHandler.java'))),'utf8');
    assert.doesNotMatch(handler, /REFUNDED|refund\.updated/);
    const paymentSource=await readFile(path.join(output,spec.artifactId,sources.find(file=>file.endsWith('ChannelPaymentService.java'))),'utf8');
    assert.match(paymentSource,/throw new UnsupportedOperationException/);
    assert.doesNotMatch(paymentSource,/legacy_order/);
    assert.ok(!files.includes('institution-interface-mapping.json'));
    const handoff=await call('/api/implementation-handoff');
    assert.equal(handoff.directory,path.join(output,spec.artifactId));
    assert.notEqual(handoff.directory,firstHandoff.directory);
    const portable=await readFile(path.join(handoff.directory,'IMPLEMENTATION.md'),'utf8');
    assert.ok(handoff.prompt.startsWith(portable+'\n'));
    assert.ok(handoff.prompt.includes(path.join(install,'SKILL.md')));
    assert.ok(!portable.includes(root));
    assert.match(portable, /ResultCodeApi\.INIT_PAYMENT/);
    assert.match(portable, /AIS SDK.*Java/);
    assert.match(portable, /implement --project \. --rules .* --dry-run --json/);
    assert.doesNotMatch(portable, /prepare --project|aci-reference/);
    assert.match(portable, /mvn -B -q compile jar:jar/);
    assert.match(portable, /aci" package --project \. --json/);
    assert.doesNotMatch(portable, /institution-interface-mapping|legacy_order|Old protocol/);
    assert.match(handoff.prompt,/notifyRefund、notifyCancel/);
    const rules=JSON.parse(await readFile(path.join(handoff.directory,'integration-scope.json'),'utf8')).unifiedEventRules;
    assert.equal(rules.notifyRefund, refundReference);
    assert.ok(!rules.notifyCancel);
    assert.match(portable, /integration-scope\.json[^\n]*unifiedEventRules/);
    assert.doesNotMatch(portable, /refund\.updated/);
    assert.ok(handoff.prompt.includes(spec.spi.join('、')));
    assert.equal(handoff.launchMode,'desktop');
    assert.deepEqual(handoff.tools.map(tool=>tool.id),['codex','claude','qoder']);
    assert.deepEqual(launches,[]);
    await call('/api/implementation-agent',{requestId:handoff.requestId,tool:'codex'},404);
    await call('/api/implementation-desktop',{requestId:base.requestId,tool:'codex'},409);
    await call('/api/implementation-desktop',{requestId:handoff.requestId,tool:'other'},422);
    for (const tool of ['codex','claude','qoder']) {
      const result=await call('/api/implementation-desktop',{requestId:handoff.requestId,tool,directory:'/ignored',prompt:'ignored'});
      assert.deepEqual(result,{launched:true,mode:tool==='qoder'?'app':'project'});
    }
    assert.deepEqual(launches,['codex','claude','qoder'].map(id=>({id,directory:handoff.directory})));
    await writeFile(path.join(handoff.directory,'IMPLEMENTATION.md'), Buffer.alloc(32769));
    await call('/api/implementation-desktop',{requestId:handoff.requestId,tool:'codex'},409);
    assert.equal(launches.length,3);
    assert.equal(final.readiness.delivery,false);
  } finally {
    spawned.unsubscribe(observe);
    if(server?.listening)await new Promise(resolve=>server.close(resolve));
    await rm(root,{recursive:true,force:true});
  }
});

test('prepare renders selected protocol rules in isolation and refuses drift or scope changes', {skip:!javaReady}, async t => {
  await mkdir(scratch,{recursive:true});
  const root=await mkdtemp(path.join(scratch,'aci-reference-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const project=path.join(root,'adapter');
  const cli=(...args)=> {
    const result=spawnSync(java,['-jar',path.join(source,'aci-cli.jar'),...args,'--json'],
      {encoding:'utf8',timeout:60000});
    const value=JSON.parse(result.stdout);
    assert.equal(result.status, value.exitCode || 0, result.stderr);
    return value;
  };
  const rules=path.join(source,'examples/pay-rules.json');
  const input=path.join(source,'examples/non-card.json');
  const initial=cli('init','--config',input,'--output',project,'--spi-only');
  assert.equal(initial.status,'generated');
  const saved=path.join(project,'adapter-spec.json');
  const before=await readFile(saved,'utf8');
  const spi=path.join(project,initial.files.find(file=>file.endsWith('/ChannelPaymentService.java')));
  await writeFile(spi,'// existing local work');
  const prepare=(file,...args)=>cli('prepare','--project',project,'--rules',file,...args);
  const plan=prepare(rules,'--dry-run');
  assert.equal(plan.status,'planned');
  await assert.rejects(stat(path.join(project,'target')),{code:'ENOENT'});
  const ref=prepare(rules);
  assert.equal(ref.referenceOnly,true);
  assert.equal(ref.sdkSha256,initial.sdkSha256);
  assert.deepEqual(ref.methods,initial.methods);
  assert.equal(path.relative(project,ref.output).split(path.sep).slice(0,2).join('/'),'target/aci-reference');
  const api=await readFile(path.join(ref.output,ref.files.find(f=>f.endsWith('/PayApiCustomization.java'))),'utf8');
  assert.match(api,/getPaymentRequestId\(\)/);
  assert.match(api,/getGoodsName\(\)/);
  const spec=JSON.parse(await readFile(path.join(ref.output,'adapter-spec.json'),'utf8'));
  assert.deepEqual(spec.security.pay.request.map(s=>s.operation),['encrypt','sign']);
  assert.deepEqual(spec.security.refund,JSON.parse(before).security.refund);
  const patch=path.join(root,'rules.json');
  for (const invalid of [{spi:['cancel']},{sdkJar:'unexpected'},{security:{pay:{request:[]}}},
    {fieldMappings:{notifyDispute:{response:[]}}}]) {
    await writeFile(patch,JSON.stringify(invalid));
    assert.equal(prepare(patch).status,'failed');
  }
  assert.equal(await readFile(saved,'utf8'),before);
  assert.equal(await readFile(spi,'utf8'),'// existing local work');
  await writeFile(path.join(project,JSON.parse(before).sdkJar),'old same-version SDK');
  assert.equal(prepare(rules).exitCode,3);
});

test('implement edits the original SPI-only adapter, keeps scope and refuses subsequent business-code replacement', {skip:!javaReady}, async t => {
  await mkdir(scratch,{recursive:true});
  const root=await mkdtemp(path.join(scratch,'aci-implement-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const project=path.join(root,'current adapter');
  const run=(expected,...args)=>{
    const result=spawnSync(java,['-jar',path.join(source,'aci-cli.jar'),...args,'--json'],{encoding:'utf8',timeout:60000});
    assert.equal(result.status,expected,result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  const initial=run(0,'init','--config',path.join(source,'examples/non-card.json'),'--output',project,'--spi-only');
  const command=['implement','--project',project,'--rules',path.join(source,'examples/pay-rules.json')];
  const files=['adapter-spec.json','generation-lock.json','pom.xml',...initial.files.filter(name=>name.endsWith('.xml') || name.endsWith('.jar'))];
  const read=name=>readFile(path.join(project,name));
  const baseline=await Promise.all(files.map(read));
  const spi=initial.files.find(name=>name.endsWith('ChannelPaymentService.java'));
  const stub=await read(spi);
  const plan=run(0,...command,'--dry-run');
  assert.equal(plan.status,'planned');
  assert.deepEqual(await read(spi),stub);
  const api=plan.created.find(name=>name.endsWith('PayApiCustomization.java'));
  const security=plan.created.find(name=>name.endsWith('ChannelSecurityCustomization.java'));
  await assert.rejects(read(api),{code:'ENOENT'});
  const result=run(0,...command);
  assert.equal(result.status,'sources-written');
  assert.equal(result.deliveryVerified,false);
  assert.deepEqual(result.created,plan.created);
  assert.deepEqual(result.methods,initial.methods);
  assert.ok(result.replacedStubs.includes(spi));
  assert.deepEqual(await Promise.all(files.map(read)),baseline);
  assert.match((await read(spi)).toString(),/template\.execute\(ChannelOperation.PAY/);
  assert.match((await read(api)).toString(),/getGoodsName\(\)/);
  const hooks=(await read(security)).toString();
  assert.match(hooks,/platform\.encrypt\([\s\S]*platform\.sign\(/);
  assert.match(hooks,/platform\.verify\([\s\S]*platform\.decrypt\(/);
  assert.equal(JSON.parse(await read('src/test/resources/scenarios/pay/success.json')).confirmed,false);
  await assert.rejects(stat(path.join(project,'target','aci-reference')),{code:'ENOENT'});
  await writeFile(path.join(project,api),'// local institution mapping');
  assert.match(run(4,...command).error,/Edit the existing implementation/);
  assert.equal((await read(api)).toString(),'// local institution mapping');
});

test('implement checks every original stub before writing any new source', {skip:!javaReady}, async t => {
  await mkdir(scratch,{recursive:true});
  const root=await mkdtemp(path.join(scratch,'aci-implement-conflict-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const project=path.join(root,'adapter');
  const cli=(...args)=>spawnSync(java,['-jar',path.join(source,'aci-cli.jar'),...args,'--json'],{encoding:'utf8',timeout:60000});
  const init=cli('init','--config',path.join(source,'examples/non-card.json'),'--output',project,'--spi-only');
  assert.equal(init.status,0,init.stderr);
  const files=JSON.parse(init.stdout).files;
  const file=suffix=>path.join(project,files.find(name=>name.endsWith(suffix)));
  const stub=await readFile(file('ChannelPaymentService.java'));
  const testFile=file('GeneratedStructureTest.java');
  await writeFile(testFile,'// local test changes');
  const result=cli('implement','--project',project);
  assert.equal(result.status,4,result.stderr);
  assert.match(JSON.parse(result.stdout).error,/GeneratedStructureTest/);
  assert.deepEqual(await readFile(file('ChannelPaymentService.java')),stub);
  assert.equal(await readFile(testFile,'utf8'),'// local test changes');
  await assert.rejects(stat(path.join(project,'src/main/java/com/example/channel/adapter/customize')),{code:'ENOENT'});
});
