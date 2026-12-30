import { AIMessage } from '@langchain/core/messages';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';

const urls = new Map([
  ['openrouter','https://openrouter.ai/api/v1/chat/completions'],
  ['nvidia','https://integrate.api.nvidia.com/v1/chat/completions']
]);

function message(m) {
  if (Array.isArray(m)) return {role:m[0]==='human'?'user':m[0], content:m[1]};
  const role = {ai:'assistant',human:'user',system:'system',tool:'tool'}[m.getType()];
  const row = {role,content:m.content};
  if (role==='tool') row.tool_call_id=m.tool_call_id;
  if (m.tool_calls?.length) row.tool_calls=m.tool_calls.map(({name,args,id})=>({
    type:'function',id,function:{name,arguments:JSON.stringify(args)}
  }));
  return row;
}

export function providerClient(provider,model,key,signal,request=fetch) {
  const url=urls.get(provider);
  if (!url) throw Error('Unsupported provider');
  const client = tools => ({
    bindTools: list => client(list.map(t=>convertToOpenAITool(t))),
    async invoke(messages,{format}={}) {
      const rows=messages.map(message);
      if (format) rows[0].content+=' Return only JSON matching this schema: '+JSON.stringify(format);
      const response=await request(url,{
        method:'POST',redirect:'error',signal,
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({model,messages:rows,tools,temperature:0,max_tokens:512})
      });
      if (!response.ok) throw Error('Provider refused request');
      const reply=(await response.json()).choices[0].message;
      return new AIMessage({content:reply.content??'',tool_calls:reply.tool_calls?.map(call=>({
        id:call.id,name:call.function.name,args:JSON.parse(call.function.arguments),type:'tool_call'
      }))??[]});
    }
  });
  return client();
}
