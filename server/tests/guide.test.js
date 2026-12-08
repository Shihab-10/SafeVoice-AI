import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGuide, makeContents, getGuideConfig } from '../src/services/guide-service.js';
const env = { GEMINI_API_KEY: 'mock-secret', GEMINI_MODEL: 'gemini-3.8-flash' };
const request = { message: 'What next?', history: [{role:'user',text:'I need support.'},{role:'model',text:'Here are options.'}], language:'bn' };
test('authenticated provider header, bounded context and thought exclusion', async () => {
  const result = await generateGuide(request, {env, fetchImpl: async (url, options) => {
    assert(!url.includes(env.GEMINI_API_KEY)); assert.equal(options.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    const body=JSON.parse(options.body); assert.equal(body.contents.length,3); assert.equal(body.contents[1].role,'model'); assert.match(body.systemInstruction.parts[0].text,/বাংলায়/); assert.equal(body.generationConfig.thinkingConfig.thinkingLevel,'low'); assert.equal(body.generationConfig.maxOutputTokens,8192); assert.equal('temperature' in body.generationConfig,false);
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{thought:true,text:'private reasoning'},{text:'উত্তর'}]}}]})};
  }});
  assert.equal(result.answer,'উত্তর');
});
test('validates context and configuration',()=>{
  assert.throws(()=>makeContents('ok',[{role:'model',text:'bad'}]),{code:'HISTORY_INVALID'});
  assert.throws(()=>makeContents('x'.repeat(2501)),{code:'MESSAGE_INVALID'});
  assert.throws(()=>getGuideConfig({}),{code:'GUIDE_NOT_CONFIGURED'});
});
for (const [status,code] of [[401,'GUIDE_API_KEY_INVALID'],[404,'GUIDE_MODEL_UNAVAILABLE'],[429,'GUIDE_QUOTA'],[500,'GUIDE_PROVIDER_ERROR']]) test(`sanitized HTTP ${status}`,async()=>{
  await assert.rejects(generateGuide(request,{env,fetchImpl:async()=>({ok:false,status,json:async()=>({error:{message:'mock-secret'}})})}),e=>e.code===code&&!e.message.includes('mock-secret'));
});
test('network and empty response handled',async()=>{
  await assert.rejects(generateGuide(request,{env,fetchImpl:async()=>{throw Error('mock-secret')}}),{code:'GUIDE_NETWORK'});
  await assert.rejects(generateGuide(request,{env,fetchImpl:async()=>({ok:true,json:async()=>({})})}),{code:'GUIDE_EMPTY'});
});

test('falls back to Flash-Lite when the primary model is unavailable', async () => {
  const calls = [];
  const result = await generateGuide({message:'Say hello',history:[],language:'en'}, {env,fetchImpl:async (url) => {
    calls.push(url);
    if (url.includes('gemini-3.8-flash')) return {ok:false,status:404,json:async()=>({error:{message:'model unavailable'}})};
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'Hello from fallback.'}]}}]})};
  }});
  assert.equal(calls.length,2);
  assert.match(calls[1],/gemini-3\.5-flash-lite/);
  assert.equal(result.answer,'Hello from fallback.');
  assert.equal(result.model,'gemini-3.5-flash-lite');
  assert.equal(result.fallbackUsed,true);
});
