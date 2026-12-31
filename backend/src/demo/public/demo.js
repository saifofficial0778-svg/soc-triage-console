const get = id => document.getElementById(id);
const form = document.querySelector('form');
const button = document.querySelector('button');
const result = get('result');
const picker = get('alert');
function add(parent,tag,text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

async function setup() {
  const alerts = await (await fetch('/demo/alerts')).json();
  for (const a of alerts) picker.add(new Option(a.title,a.id));
  picker.onchange = () => {
    const alert = alerts[picker.selectedIndex];
    const list = get('evidence');
    list.replaceChildren();
    add(list,'h3',alert.rule_id+' / '+alert.severity.toUpperCase());
    for (const e of alert.evidence) {
      const row=add(list,'article','#'+e.id+' / '+e.event_type.replaceAll('_',' ')+' / '+e.host);
      add(row,'div',e.source_file+' / line '+e.line_number);
    }
    result.textContent='Awaiting investigation';
  };
  picker.onchange();
  button.disabled=false;
}
const defaults={openrouter:'openai/gpt-4o-mini',nvidia:'meta/llama-3.3-70b-instruct'};
const model=get('model');
function fillModel() {
  if (!model.value.trim()) model.value=defaults[get('provider').value];
}
fillModel();
model.addEventListener('change',fillModel);
get('provider').onchange=()=>{
  get('key').value='';
  model.value=defaults[get('provider').value];
};
form.onsubmit=async event=>{
  event.preventDefault();
  if(!window.isSecureContext) {
    result.textContent='Use HTTPS or localhost before entering credentials.';
    return;
  }
  const body=JSON.stringify({provider:get('provider').value,model:get('model').value.trim(),
    key:get('key').value.trim(),id:Number(picker.value)});
  get('key').value='';
  for(const field of form.elements) field.disabled=true;
  result.textContent='Investigating synthetic evidence...';
  try {
    const response=await fetch('/demo/run',{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error'});
    const data=await response.json();
    if(!response.ok){result.textContent=data.error;return;}
    result.replaceChildren();
    add(result,'h3',data.verdict.replaceAll('_',' ')+' / '+Math.round(data.confidence*100)+'% confidence');
    add(result,'p',data.summary);
    add(result,'b','Verified citations');
    for(const e of data.evidence) add(result,'div','#'+e.id+' / '+e.file+' / line '+e.line);
    add(result,'b','Tool trace');
    for(const step of data.steps) add(result,'div',step.tool+' / '+step.ms+' ms');
  } catch {result.textContent='Review failed. Check your connection.';}
  finally {for(const field of form.elements) field.disabled=false;}
};
setup().catch(()=>{result.textContent='Could not load synthetic alerts.';});
