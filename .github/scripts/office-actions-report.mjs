// Completion-time collector: trusted default-branch code only; never executes log content.
import {readFile} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {cleanDiagnostics,extractFailure} from './office-diagnostics.mjs';
const repositories=['3chLabs-dev/3ch-project','M-OWEN-10/woori-woonse'];
const failed=status=>['failure','timed_out','startup_failure'].includes(status);
const good=status=>status==='success'||failed(status);
export function reportPlans(repository,path){
 if(repository===repositories[0]&&path==='.github/workflows/deploy-api.yml')return [{job:'deploy',target:'api',phases:[{stage:'deploy',names:['Deploy to server']}]}];
 if(repository===repositories[0]&&path==='.github/workflows/deploy-web.yml')return [{job:'deploy',target:'web',phases:[{stage:'build',names:['Build']},{stage:'deploy',names:['Upload to server','Set permissions & reload nginx']}]}];
 if(repository===repositories[1]&&path==='.github/workflows/app-ci.yml')return [{job:'app',target:'app',whole:true,phases:[{stage:'check',names:[]}]}];
 if(repository===repositories[1]&&path==='.github/workflows/deploy.yml')return [{job:'api',target:'api',phases:[{stage:'build',names:['Install and test']},{stage:'deploy',names:['Update stack and check health']}]},{job:'web',target:'web',phases:[{stage:'deploy',names:['Deploy static pages','Check web pages']}]}];
 if(repository===repositories[1]&&path==='.github/workflows/manseryeok-version-check.yml')return [{job:'check',target:'ci',whole:true,phases:[{stage:'check',names:[]}]}];
 return [];
}
export function classifyJob(job,plans){
 const plan=plans.find(p=>p.job===job.name);if(!plan)return failed(job.conclusion)?[{job:'job-'+String(job.id).replace(/[^0-9]/g,'').slice(0,24),target:'ci',stage:'check',status:'failure'}]:[];
 const rows=[];for(const phase of plan.phases){const steps=(job.steps||[]).filter(s=>phase.names.includes(s.name));const status=plan.whole?(failed(job.conclusion)?'failure':job.conclusion):steps.some(s=>failed(s.conclusion))?'failure':steps.length===phase.names.length&&steps.every(s=>s.conclusion==='success')?'success':null;if(good(status))rows.push({job:plan.job,target:plan.target,stage:phase.stage,status});}
 // Setup/cleanup/notification failures must not be labelled as an actual deployment failure.
 if(failed(job.conclusion)&&!rows.some(r=>r.status==='failure'))rows.push({job:plan.job,target:plan.target+'-workflow',stage:'check',status:'failure'});
 return rows;
}
async function readLimited(response,limit){
 const reader=response.body?.getReader();if(!reader){const text=await response.text();return {text:text.slice(0,limit),truncated:text.length>limit};}
 const chunks=[];let size=0,truncated=false;try{while(true){const {done,value}=await reader.read();if(done)break;const keep=Math.min(value.length,limit-size);chunks.push(value.slice(0,keep));size+=keep;if(size>=limit){truncated=true;await reader.cancel();break;}}}finally{reader.releaseLock();}return {text:Buffer.concat(chunks).toString('utf8'),truncated};
}
export async function completeReport(event,env=process.env,fetchImpl=fetch){
 const repository=env.GITHUB_REPOSITORY,run=event.workflow_run;
 if(!repositories.includes(repository)||event.action!=='completed'||!run||run.head_repository?.full_name!==repository||run.head_branch!=='main'||!['push','workflow_dispatch','schedule'].includes(run.event)||!good(run.conclusion)||!/^\d+$/.test(String(run.id))||!/^\d+$/.test(String(run.run_attempt)))return {skipped:true};
 const path=String(run.path||'').split('@')[0],plans=reportPlans(repository,path);if(!plans.length)return {skipped:true};
 if(!env.OFFICE_INGEST_URL||!env.OFFICE_GITHUB_SECRET)return {skipped:true,reason:'OFFICE notification settings missing'};
 if(env.OFFICE_INGEST_URL!=='https://threech.com/office/api/ingest/github'||env.OFFICE_GITHUB_SECRET.length<32)throw Error('Invalid OFFICE notification configuration');
 const secrets=Object.entries(env).filter(([key])=>/token|secret|password|key|webhook/i.test(key)).map(([,value])=>value);
 const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+env.GITHUB_TOKEN,'X-GitHub-Api-Version':'2022-11-28'};
 const apiBase='https://api.github.com/repos/'+repository;
 const api=async path=>{if(!env.GITHUB_TOKEN)throw Error('GitHub token unavailable');const r=await fetchImpl(apiBase+path,{headers,redirect:'manual',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('GitHub metadata unavailable');return JSON.parse((await readLimited(r,1000000)).text);};
 let jobs=[],metadataUnavailable=false;
 try{for(let page=1;page<=3;page++){const data=await api(`/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=${page}`);jobs.push(...(data.jobs||[]));if(jobs.length>=data.total_count||!data.jobs?.length)break;}}catch{metadataUnavailable=true;}
 const sourceUrl=`https://github.com/${repository}/actions/runs/${run.id}`;
 let logJobs=0;const diagnostics=new Map();
 const evidence=async(job,stage)=>{
  if(!diagnostics.has(job.id)){diagnostics.set(job.id,(async()=>{let raw='',truncated=false;try{if(logJobs++>=3)throw Error('Log budget reached');const r=await fetchImpl(apiBase+`/actions/jobs/${job.id}/logs`,{headers,redirect:'manual',signal:AbortSignal.timeout(10000)});let download=r;
   if(r.status===302){const url=new URL(r.headers.get('location'));if(url.protocol!=='https:'||url.username||url.password||!/(?:\.blob\.core\.windows\.net|\.githubusercontent\.com|\.actions\.githubusercontent\.com)$/.test(url.hostname))throw Error('Unexpected log host');download=await fetchImpl(url.href,{redirect:'error',signal:AbortSignal.timeout(10000)});}
   if(!download.ok)throw Error('Logs unavailable');const read=await readLimited(download,1000000);raw=read.text;truncated=read.truncated;
  }catch{/* Send verifiable metadata even when logs are unavailable. */}
  return extractFailure(raw,job,{stage,workflow:run.name,secrets,truncated});})());}
  return {...await diagnostics.get(job.id),stage};
 };
 const results=[];
 for(const job of jobs){for(const row of classifyJob(job,plans)){if(results.length>=12)break;const kind=row.stage==='deploy'?'deploy':'build',label={check:'검사',build:'빌드',deploy:'배포'}[row.stage];let details;if(row.status==='failure'){try{details=await evidence(job,row.stage);}catch{details=cleanDiagnostics({stage:row.stage,workflow:run.name,job:job.name,steps:[],collection:'unavailable'},secrets);}}
  results.push({id:`${repository.replace('/','-')}:${run.id}:${run.run_attempt}:${row.job}:${row.target}:${kind}:${row.status}`,type:`github.${kind}.${row.status}`,priority:row.status==='failure'?'urgent':'normal',title:`${repository.split('/')[1]} ${row.target==='app'?'App':row.target} ${label} ${row.status==='success'?'성공':'실패'}`,message:`대표님, ${repository}의 ${row.target==='app'?'App ':''}${label}가 ${row.status==='success'?'성공':'실패'}했습니다.${row.stage!=='deploy'?' 검사·빌드 결과는 실제 앱·서비스 배포 완료와 구분됩니다.':''}`,occurredAt:run.updated_at||new Date().toISOString(),sourceUrl,...(details?{diagnostics:details}:{})});
 }}
 if(failed(run.conclusion)&&!results.some(row=>row.type.endsWith('.failure'))){if(results.length>=12)results.pop();results.push({id:`${repository.replace('/','-')}:${run.id}:${run.run_attempt}:workflow:ci:build:failure`,type:'github.build.failure',priority:'urgent',title:`${repository.split('/')[1]} 워크플로 실패`,message:'워크플로 실패를 확인했습니다. GitHub API에서 세부 작업과 로그를 수집하지 못했습니다. 실제 배포 실패 여부와 원인은 원본에서 확인해 주세요.',occurredAt:run.updated_at||new Date().toISOString(),sourceUrl,diagnostics:cleanDiagnostics({stage:'check',workflow:run.name,job:'',collection:'unavailable'},secrets)});}
 let sent=0,deliveryFailed=0;for(const event of results){const body=JSON.stringify(event);let delivered=false;for(let attempt=0;attempt<2;attempt++){try{const timestamp=String(Date.now()),signature='sha256='+createHmac('sha256',env.OFFICE_GITHUB_SECRET).update(timestamp+'.'+body).digest('hex');const response=await fetchImpl(env.OFFICE_INGEST_URL,{method:'POST',headers:{'Content-Type':'application/json','x-office-timestamp':timestamp,'x-office-signature':signature},body,signal:AbortSignal.timeout(10000)});if(response.ok){delivered=true;break;}if(response.status>=400&&response.status<500)break;}catch{} }
 if(delivered)sent++;else deliveryFailed++;}
 if(deliveryFailed)throw Error(`OFFICE report delivery failed (${deliveryFailed}); source workflow is unaffected`);return {sent,failed:deliveryFailed,metadataUnavailable};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{const event=JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));const result=await completeReport(event);console.log('OFFICE completion report: '+JSON.stringify(result));}catch{console.error('OFFICE completion reporting failed; source checks and Discord are unaffected.');process.exitCode=1;}}
