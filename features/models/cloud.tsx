'use client';
import {appPath} from '@/lib/app-path';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {saveCloudModel} from '@/lib/save-cloud-model';
import {useCloudState} from '@/lib/cloud-sync-state';
import {stableJSON} from '@/lib/stable-json';
import {useModels} from '@/store/model-store';
import {mergeCloudModels} from '@/lib/merge-cloud-models';
export function CloudSettings({notify,returnTo='/'}:{notify:(s:string)=>void;returnTo?:string}){
 const [user,setUser]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const sb=supabase(),store=useModels();
 useEffect(()=>{if(!sb)return;void sb.auth.getUser().then(({data})=>setUser(data.user?.email||null));const {data}=sb.auth.onAuthStateChange((_,s)=>setUser(s?.user.email||null));return()=>data.subscription.unsubscribe()},[sb]);
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);try{await fn()}catch(e){notify(e&&typeof e==='object'&&'message' in e?String(e.message):String(e))}finally{setBusy(false)}};
 const load=async()=>{
  const {data:{user}}=await sb!.auth.getUser();if(!user)throw Error('Войдите в аккаунт.');
  const {data:rows,error}=await sb!.from('financial_models').select('id,data,revision,organization_id');if(error)throw error;
  const editable=[];
  for(const row of rows||[]){const {data:allowed,error}=await sb!.rpc('edits_model',{mid:row.id});if(error)throw error;if(allowed)editable.push(row);}
  const models=mergeCloudModels([],editable.map(r=>r.data)).models;
  store.loadCloud(models);
  for(const row of editable){const model=models.find(m=>m.id===row.id)!;useCloudState.getState().remember(row.id,{userId:user.id,revision:row.revision,org:row.organization_id,snapshot:stableJSON(model)});useCloudState.getState().status(row.id,'Сохранено в облаке');}
  window.dispatchEvent(new Event('model-cloud-saved'));notify(models.length?'Облачные версии загружены. Прежние локальные версии сохранены в истории.':'В облаке пока нет моделей для редактирования.');
 };
 return <section className="card"><h2>Облачный аккаунт</h2><p><a href={appPath('/privacy/')}>Конфиденциальность и хранение данных</a></p>{!sb?<p>Облако не настроено.</p>:user?<><p>Вы вошли как <strong>{user}</strong></p><PasswordForm key={user} email={user}/><p>Облачные модели загружаются при входе. Изменения синхронизируются автоматически. Модели, которые пока только на этом устройстве, нужно один раз сохранить в аккаунт.</p><div className="row" style={{marginTop:20,flexWrap:'wrap'}}>
 <button className="btn dark" disabled={busy} onClick={()=>run(async()=>{const errors:string[]=[];for(const model of useModels.getState().models){try{await saveCloudModel(structuredClone(model))}catch(e){errors.push(model.name+': '+(e&&typeof e==='object'&&'message' in e?String(e.message):String(e)))}}if(errors.length)throw Error(errors.join('\n'));notify('Все модели сохранены в облаке.');})}>Сохранить модели этого устройства в аккаунт</button>
 <button className="btn" disabled={busy} onClick={()=>run(load)}>Загрузить облачные версии</button><a className="btn" href={appPath('/invited/')}>Доступные мне модели</a><button className="btn" disabled={busy} onClick={()=>run(async()=>{const {error}=await sb.auth.signOut();if(error)throw error;notify('Вы вышли. Локальные копии остаются на этом устройстве.');})}>Выйти</button></div></>:<div className="stack"><p>Введите почту и пароль моделлера или войдите через Google.</p><PasswordForm/><button className="btn dark" disabled={busy} onClick={()=>run(async()=>{const {error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin+appPath(returnTo),queryParams:{prompt:'select_account'}}});if(error)throw error;})}>Войти через Google</button><p>Чтобы впервые задать пароль, войдите через Google и откройте «Пароль моделлера».</p></div>}</section>;
}

function PasswordForm({email}:{email?:string}){
 const [pending,setPending]=useState(false);
 const [message,setMessage]=useState('');
 const form=<form className="stack" onSubmit={async event=>{
  event.preventDefault();
  if(pending)return;
  const target=event.currentTarget;
  const data=new FormData(target);
  const password=String(data.get('password'));
  const auth=supabase()!.auth;
  setPending(true);
  setMessage('');
  try{
   if(email){
    if(password!==data.get('confirm'))return setMessage('Пароли не совпадают.');
    const {data:current,error}=await auth.getUser();
    if(error||current.user?.email!==email)return setMessage('Войдите заново через Google.');
    const result=await auth.updateUser({password});
    if(result.error)throw result.error;
    target.reset();
    setMessage('Пароль сохранён. Для входа используйте '+email+' и новый пароль.');
   }else{
    const {error}=await auth.signInWithPassword({email:String(data.get('email')).trim(),password});
    if(error)throw error;
   }
  }catch(error){
   const code=(error as {code?:string})?.code;
   setMessage(code==='invalid_credentials'?'Неверная почта или пароль.':code==='same_password'?'Этот пароль уже установлен.':code==='weak_password'?'Выберите более сложный пароль.':code==='reauthentication_needed'?'Войдите заново через Google и повторите попытку.':'Не удалось выполнить запрос. Проверьте соединение и попробуйте снова.');
  }finally{setPending(false)}
 }}>
  {email?<><p>Логин — {email}. Придумайте отдельный пароль от 12 символов. С ним доступны все облачные модели и настройки аккаунта.</p><input type="hidden" name="email" autoComplete="username" value={email}/></>:<label>Email<input required type="email" name="email" autoComplete="username"/></label>}
  <label>{email?'Новый пароль':'Пароль'}<input required name="password" type="password" autoComplete={email?'new-password':'current-password'} minLength={email?12:undefined}/></label>
  {email&&<label>Повторите пароль<input required type="password" name="confirm" autoComplete="new-password"/></label>}
  <button type="submit" className="btn dark" disabled={pending}>{pending?'Подождите…':email?'Сохранить пароль':'Войти по паролю'}</button>
  {message&&<p role="status">{message}</p>}
 </form>;
 return email?<details><summary style={{cursor:'pointer'}}>Пароль моделлера</summary>{form}</details>:form;
}
