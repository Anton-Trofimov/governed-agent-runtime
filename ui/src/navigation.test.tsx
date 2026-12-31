import { StrictMode } from 'react';
import { prepareEntry, readEntry } from './live';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from './App';
import success from '../public/runs/success.json';
const time='2026-10-22T12:00:00Z';
const confirmation={confirmation_id:'c1',created_at:time,expires_at:'2026-10-22T12:05:00Z',action_summary:'Увеличить число реплик',target_summary:'payment-api',rationale:'capacity',expected_effect:'capacity',evidence_summary:'observed',parameters:[]};
const run={kind:'snapshot',version:'live.v1',run_id:'r1',phase:'awaiting_confirmation',runtime_state:null,goal:'Восстанови сервис',model_status:'ready',service_view:null,pending_confirmation:confirmation,stop_requested:false,terminal:null,cursor:0,server_time:time};
const session={kind:'session',provider:{kind:'simulator',model_name:null},version:'live.v1',session_id:'s1',server_time:time,reservation:null,current_run_id:'r1',model_status:'ready',preparation_error:null};
beforeEach(()=>{window.history.replaceState({garScreen:'home'},'','#home');localStorage.clear();});
afterEach(()=>vi.unstubAllGlobals());
function mockBackend({visitor=false,terminal=false,reservation=false,busyOnPrepare=false,reservationPhase='ready',absoluteExpiry=null as string|null}={}){
 let reserved=reservation;let admitted=false;
 const fetcher=vi.fn(async(path:string,options?:RequestInit)=>({ok:!(busyOnPrepare&&path==='/api/sessions'),json:async()=>{
  if(busyOnPrepare&&path==='/api/sessions')return {code:'LIVE_BUSY'};
  if(path.includes('/runs/success.json'))return success;
  if(path==='/api/status')return {kind:'status',version:'live.v1',availability:terminal?'available':'busy',model_status:'ready',server_time:time};
  if(path==='/api/sessions'){admitted=true;reserved=true;return {};}
  if(path==='/api/session/release'){reserved=false;return {};}
  if(path==='/api/session')return {...session,dialogue:reserved?{reservation_id:'res1',state:reservationPhase==='dialogue'?'thinking':reservationPhase,calls:0,reason:null,absolute_expires_at:absoluteExpiry,run_id:null,messages:[]}:null,current_run_id:visitor||reservation||admitted?null:'r1',reservation:reserved?{reservation_id:'res1',phase:reservationPhase,expires_at:reservationPhase==='preparing'?null:confirmation.expires_at,service_view:success.replay.events.find(e=>e.observation)!.observation}:null};
  if(path.includes('/events?'))return {kind:'events',version:'live.v1',run_id:'r1',events:[],next_cursor:0,has_more:false};
  if(path==='/api/runs/r1')return terminal?{...run,phase:'terminal',pending_confirmation:null,terminal:{origin:'platform',reason_code:'CONFIRMATION_EXPIRED',explanation:'Время истекло',runtime_outcome:null}}:run;
  throw new Error(`Unexpected ${options?.method} ${path}`);
 }}));
 vi.stubGlobal('fetch',fetcher);return fetcher;
}
const mutations=(fetcher:ReturnType<typeof mockBackend>)=>fetcher.mock.calls.filter(([,options])=>options?.method==='POST');
it('lets the owner view a demo and return with the same deadline, without any new command',async()=>{
 const fetcher=mockBackend();render(<App mode="live-enabled"/>);
 const banner=await screen.findByLabelText('Ваш запуск');
 expect(banner).toHaveTextContent('На решение: 300 сек.');
 expect(screen.queryByText('Живой режим занят. Пока можно посмотреть демонстрационный пример.')).toBeNull();
 fireEvent.click(await screen.findByRole('button',{name:'Посмотреть пример'}));
 expect(screen.getByRole('complementary',{name:'Ваш запуск'})).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Вернуться к запуску'}));
 await screen.findByText('Ожидается решение оператора');
 fireEvent.click(screen.getByRole('link',{name:/Governed Agent/}));
 await screen.findByRole('button',{name:'Посмотреть пример'});
 expect(mutations(fetcher)).toEqual([]);
});
it('keeps a visitor in recorded mode without offering another sessions run',async()=>{
 mockBackend({visitor:true});render(<App mode="live-enabled"/>);
 await screen.findByText('Живой режим занят. Пока можно посмотреть демонстрационный пример.');
 expect(screen.getByRole('button',{name:'Начать живой сценарий'})).toBeDisabled();
 expect(screen.queryByRole('complementary',{name:'Ваш запуск'})).toBeNull();
 expect(screen.getByRole('button',{name:'Посмотреть пример'})).toBeEnabled();
});
it('opens a terminal result read-only and history transitions never start a run',async()=>{
 const fetcher=mockBackend({terminal:true});render(<App mode="live-enabled"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Посмотреть результат'}));
 await screen.findByText('Время истекло',{selector:'.outcome > p'});
 window.history.replaceState({garScreen:'demo'},'','#demo');fireEvent.popState(window);
 await screen.findByRole('button',{name:'Далее'});
 window.history.replaceState({garScreen:'live'},'','#live');fireEvent.popState(window);
 await screen.findByText('Время истекло',{selector:'.outcome > p'});
 expect(mutations(fetcher)).toEqual([]);
});
it.each(['preparing','ready','dialogue'])('preserves a %s reservation across home, demo and history without another admission',async(reservationPhase)=>{
 window.history.replaceState({garScreen:'live'},'','#live');
 const fetcher=mockBackend({reservation:true,reservationPhase});render(<App mode="live-enabled"/>);
 if(reservationPhase==='dialogue')await screen.findByText('Агент отвечает');
 else await screen.findByRole('textbox',{name:'Запрос агенту'});
 window.history.replaceState({garScreen:'home'},'','#home');fireEvent.popState(window);
 await screen.findByRole('button',{name:'Посмотреть пример'});
 expect(mutations(fetcher)).toHaveLength(0);
 expect(screen.getByRole('button',{name:'Вернуться к запуску'})).toBeVisible();
 expect(screen.queryByText('Живой режим занят. Пока можно посмотреть демонстрационный пример.')).toBeNull();
 if(reservationPhase==='preparing')expect(screen.getByLabelText('Ваш запуск')).toHaveTextContent('Подготовка имитатора');
 if(reservationPhase==='dialogue')expect(screen.getByLabelText('Ваш запуск')).toHaveTextContent('Агент обрабатывает запрос');
 if(reservationPhase==='ready')expect(screen.getByLabelText('Ваш запуск')).toHaveTextContent('На обращение: 300 сек.');
 fireEvent.click(screen.getByRole('button',{name:'Посмотреть пример'}));
 fireEvent.click(screen.getByRole('button',{name:'Вернуться к запуску'}));
 await screen.findByRole('region',{name:'Интерактивный диалог'});
 expect(mutations(fetcher)).toHaveLength(0);
});

it('starts again directly from the central chooser after a terminal run',async()=>{
 vi.stubGlobal('navigator',{locks:{request:async(_name:string,callback:()=>unknown)=>callback()}});
 const fetcher=mockBackend({terminal:true});render(<App mode="live-enabled"/>);
 const button=await screen.findByRole('button',{name:'Начать заново'});
 expect(button.closest('.welcome')).not.toBeNull();
 expect(screen.getByRole('button',{name:'Посмотреть результат'}).closest('.welcome')).not.toBeNull();
 fireEvent.click(button);
 await screen.findByRole('textbox',{name:'Запрос агенту'});
 expect(mutations(fetcher)).toHaveLength(1);
 expect(JSON.parse(String(mutations(fetcher)[0][1]?.body)).command).toBe('prepare');
});

it('preserves result access when another session wins admission before restart',async()=>{
 vi.stubGlobal('navigator',{locks:{request:async(_name:string,callback:()=>unknown)=>callback()}});
 const fetcher=mockBackend({terminal:true,busyOnPrepare:true});render(<App mode="live-enabled"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Начать заново'}));
 await screen.findByText('Живой режим занят. Пока можно посмотреть демонстрационный пример.');
 expect(screen.getByRole('button',{name:'Посмотреть результат'})).toBeVisible();
 expect(screen.queryByRole('textbox',{name:'Запрос агенту'})).toBeNull();
 expect(mutations(fetcher)).toHaveLength(1);
});

it.each([[390,false],[390,true],[1280,false],[1280,true]])('keeps owner access beside navigation at width %s (terminal=%s)',async(width,terminal)=>{
 vi.stubGlobal('innerWidth',width);
 const fetcher=mockBackend({terminal});render(<App mode="live-enabled"/>);
 fireEvent.click(await screen.findByRole('button',{name:'Посмотреть пример'}));
 const button=await screen.findByRole('button',{name:terminal?(width===390?'Результат живого запуска':'Результат запуска'):(width===390?/Вернуться к запуску · 5:00/:'Вернуться к запуску')});
 expect(button.closest('.demo-navigation')).not.toBeNull();
 expect(button.classList.contains('action')).toBe(true);
 expect(document.querySelector('.chat .owner-access')).toBeNull();
 fireEvent.click(button);
 await screen.findByRole('region',{name:'Интерактивный диалог'});
 expect(mutations(fetcher)).toHaveLength(0);
});

it('shows the earlier absolute dialogue deadline without renewing it on navigation',async()=>{
 const fetcher=mockBackend({reservation:true,absoluteExpiry:'2026-10-22T12:01:00Z'});render(<App mode="live-enabled"/>);
 expect(await screen.findByLabelText('Ваш запуск')).toHaveTextContent('На обращение: 60 сек.');
 fireEvent.click(screen.getByRole('button',{name:'Вернуться к запуску'}));
 await screen.findByRole('textbox',{name:'Запрос агенту'});
 fireEvent.click(screen.getByRole('button',{name:'К началу'}));
 expect(await screen.findByLabelText('Ваш запуск')).toHaveTextContent('На обращение: 60 сек.');
 expect(mutations(fetcher)).toHaveLength(0);
});

it('opens a fresh #live workspace without a session and admits only on explicit start', async () => {
  window.history.replaceState(null, '', '/#live');
  vi.stubGlobal('navigator', {locks: {request: async (_: string, fn: () => unknown) => fn()}});
  const commands: string[] = [];
  let hasSession = false;
  const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      commands.push(JSON.parse(String(options.body)).command);
      if (path === '/api/session/bootstrap') hasSession = true;
      return Response.json({});
    }
    if (path.includes('/runs/success.json')) return Response.json(success);
    if (path === '/api/status') return Response.json({
      kind: 'status', version: 'live.v1', provider: session.provider,
      availability: 'available', model_status: 'ready', server_time: time,
    });
    if (path === '/api/session') return hasSession
      ? Response.json({...session, current_run_id: null})
      : Response.json({code: 'SESSION_REQUIRED'}, {status: 401});
    throw Error('Unexpected request');
  });
  vi.stubGlobal('fetch', fetcher);
  const first = render(<App mode="live-enabled"/>);
  const dialog = screen.getByRole('region', {name: 'Интерактивный диалог'});
  expect(screen.queryByText('Выберите режим')).toBeNull();
  await screen.findByText('Тестовый сценарий · имитатор модели');
  expect(dialog).toHaveTextContent('имитатор модели');
  expect(window.history.state.garScreen).toBe('live');
  expect(commands).toEqual([]);
  first.unmount();
  render(<App mode="live-enabled"/>);
  await screen.findByText('Тестовый сценарий · имитатор модели');
  await screen.findByText(/затем выберите запрос/);
  expect(commands).toEqual([]);
  fireEvent.click(screen.getByRole('button', {name: 'Начать живой сценарий'}));
  await waitFor(() => expect(commands).toEqual(['bootstrap', 'prepare']));
});

it('does not request admission if the link went stale and the slot is busy', async () => {
  window.history.replaceState(null, '', '/#live');
  const fetcher = mockBackend({visitor: true});
  render(<App mode="live-enabled"/>);
  expect(screen.getByRole('region', {name: 'Интерактивный диалог'})).toBeVisible();
  await screen.findByRole('alert');
  expect(screen.getByRole('button', {name: 'Начать живой сценарий'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button', {name: 'К началу'}));
  await screen.findByRole('button', {name: 'Посмотреть пример'});
  expect(window.location.hash).toBe('#home');
  expect(mutations(fetcher)).toEqual([]);
});

it('restores an owned confirmation from #live without new commands', async () => {
  window.history.replaceState(null, '', '/#live');
  const fetcher = mockBackend();
  render(<App mode="live-enabled"/>);
  await screen.findByText('Ожидается решение оператора');
  expect(mutations(fetcher)).toEqual([]);
});

it('uses one entry under StrictMode, then restores on remount and history without writes', async()=>{
  const entry=takeEntry();
  const commands:string[]=[];
  let created=false;
  const fetcher=vi.fn(async(path:string,options?:RequestInit)=>{
    if(path.includes('/runs/success.json'))return Response.json(success);
    if(path==='/api/status')return Response.json({kind:'status',version:'live.v1',provider:session.provider,
      availability:'available',model_status:'ready',server_time:time});
    if(path==='/api/session')return created?Response.json({...session,current_run_id:null,
      input_policy:{profile:'preset-only',choices:[]}}):Response.json({code:'SESSION_REQUIRED'},{status:401});
    commands.push(JSON.parse(String(options?.body)).command);
    if(path==='/api/session/bootstrap')created=true;
    if(path==='/api/sessions')throw Error('response lost');
    return Response.json({});
  });
  vi.stubGlobal('fetch',fetcher);
  const first=render(<StrictMode><App mode="live-enabled" entry={entry}/></StrictMode>);
  expect(screen.queryByText('Начать живой сценарий')).toBeNull();
  await waitFor(()=>expect(commands).toEqual(['bootstrap','prepare']));
  await screen.findByText(/Состояние команды пока неизвестно/);
  first.unmount();
  render(<App mode="live-enabled" entry={entry}/>);
  await screen.findByText(/затем выберите запрос/);
  expect(commands).toEqual(['bootstrap','prepare']);
});

function takeEntry(){
  window.history.replaceState(null,'','/enter');
  const marker=document.createElement('meta');
  marker.name='gar-entry';
  marker.content='once';
  document.head.append(marker);
  vi.stubGlobal('navigator',{locks:{request:async(_:string,fn:()=>unknown)=>fn()}});
  const entry=readEntry('navigate');
  expect(entry).toBeDefined();
  expect(window.location.href.endsWith('/#live')).toBe(true);
  expect(marker.isConnected).toBe(false);
  return entry;
}

it.each(['reload','back_forward','prerender',undefined])('rejects a stale document marker on %s',type=>{
  window.history.replaceState(null,'','/enter');
  document.head.insertAdjacentHTML('beforeend','<meta name="gar-entry" content="once">');
  expect(readEntry(type)).toBeUndefined();
  expect(readEntry('navigate')).toBeUndefined();
});

it('recovers the owned confirmation before considering a new admission',async()=>{
  const fetcher=mockBackend();
  render(<App mode="live-enabled" entry={takeEntry()}/>);
  await screen.findByText('Ожидается решение оператора');
  expect(mutations(fetcher)).toHaveLength(0);
});

it.each(['busy','unavailable'])('does not bootstrap on %s after the click',async availability=>{
  const fetcher=vi.fn(async(path:string,_options?:RequestInit)=>{
    if(path.includes('/runs/success.json'))return Response.json(success);
    if(path==='/api/status')return Response.json({kind:'status',version:'live.v1',provider:session.provider,
      availability,model_status:'ready',server_time:time});
    return Response.json({code:'SESSION_REQUIRED'},{status:401});
  });
  vi.stubGlobal('fetch',fetcher);
  render(<App mode="live-enabled" entry={takeEntry()}/>);
  await screen.findByRole('alert');
  expect(mutations(fetcher)).toHaveLength(0);
  fireEvent.click(screen.getByText('К началу'));
  await screen.findByText('Посмотреть пример');
});

it('allows recorded playback when the session is known but its snapshot cannot be read', async()=>{
  const fetcher=vi.fn(async(path:string,_options?:RequestInit)=>{
    if(path.includes('/runs/success.json'))return Response.json(success);
    if(path==='/api/session')return Response.json(session);
    throw Error('connection lost');
  });
  vi.stubGlobal('fetch',fetcher);
  render(<App mode="live-enabled" entry={takeEntry()}/>);
  await screen.findByText('Восстанавливаем связь…');
  fireEvent.click(screen.getByText('К началу'));
  fireEvent.click(await screen.findByText('Посмотреть пример'));
  await screen.findByText('Далее');
  expect(mutations(fetcher)).toHaveLength(0);
});

it('does not prepare after leaving during the initial read',async()=>{
  let finish!:(r:Response)=>void;
  const fetcher=vi.fn(async(path:string,_options?:RequestInit)=>{
    if(path.includes('/runs/success.json'))return Response.json(success);
    if(path==='/api/status')return Response.json({kind:'status',version:'live.v1',provider:session.provider,
      availability:'available',model_status:'ready',server_time:time});
    return new Promise<Response>(resolve=>{finish=resolve;});
  });
  vi.stubGlobal('fetch',fetcher);
  const signal=takeEntry()!()!;
  const pending=prepareEntry(signal);
  await waitFor(()=>expect(finish).toBeDefined());
  window.dispatchEvent(new Event('pagehide'));
  finish(Response.json({code:'SESSION_REQUIRED'},{status:401}));
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
  expect(mutations(fetcher)).toHaveLength(0);
});
