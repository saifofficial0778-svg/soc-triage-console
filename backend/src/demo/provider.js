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

function parseReply(reply) {
  const tool_calls=[], invalid_tool_calls=[];
  for (const call of reply.tool_calls ?? []) {
    const fn=call?.function;
    try {
      const args=typeof fn.arguments==='string' ? JSON.parse(fn.arguments) : fn.arguments;
      if (!fn.name || !args || typeof args!=='object' || Array.isArray(args)) throw Error();
      tool_calls.push({id:call.id,name:fn.name,args,type:'tool_call'});
    } catch {
      // Let the existing loop request a correction. Never execute guessed arguments.
      invalid_tool_calls.push({type:'invalid_tool_call',error:'Invalid tool arguments'});
    }
  }
  return new AIMessage({content:reply.content??'',tool_calls,invalid_tool_calls});
}

export function providerClient(provider,model,key,signal,request=fetch,onStatus=()=>{}) {
  const url=urls.get(provider);
  if (!url) throw Error('Unsupported provider');
  const client = tools => ({
    bindTools: list => client(list.map(t=>convertToOpenAITool(t))),
    async invoke(messages,{format}={}) {
      const rows=messages.map(message);
      const body={model,messages:rows,tools,temperature:0,max_tokens:2048};
      if (format) {
        rows[0].content+=' Return only JSON matching this schema: '+JSON.stringify(format);
        const schema={...format};
        delete schema.$schema;
        body.response_format={type:'json_schema',json_schema:{name:'verdict',strict:true,schema}};
      }
      const send=()=>request(url,{
        method:'POST',redirect:'error',signal,
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify(body)
      });
      try {
        let response=await send();
        // Some routes reject structured output or have no matching endpoint.
        if (format && [400,404,422].includes(response.status) && !signal?.aborted) {
          delete body.response_format;
          response=await send();
        }
        if (!response.ok) {
          if (Number.isInteger(response.status)) onStatus(response.status);
          throw Error();
        }
        const reply=(await response.json()).choices[0].message;
        return parseReply(reply);
      } catch {
        throw Error('Provider request failed');
      }
    }
  });
  return client();
}
