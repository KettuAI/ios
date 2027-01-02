import type { DriveMessage } from '@shared/artifact-runtime/page-messages'

/** What a page's scripts send the app, and what the app sends back. None of it is to be trusted. */
export type FromPage =
  | { of: 'file'; message: { id: number; path: string } }
  /** What the page asks of the computer, and what it says of itself. */
  | { of: 'run'; message: unknown }
  | {
      of: 'page'
      message: {
        kettuSandbox: 'port-ready' | 'loaded' | 'navigate'
        path?: string
        search?: string
      }
    }
export type ToPage =
  | { of: 'file'; id: number; type?: string; bytes?: string }
  | { of: 'run'; message: unknown }
  | { of: 'drive'; message: DriveMessage }
export const tell = (message: ToPage) =>
  `window.__kettuApp&&window.__kettuApp(${JSON.stringify(message)});true`

/** Runs before all else in a page. It stands in for the window around a frame, which the scripts of
 *  the desktop's web client talk to: their two ports lead to the app. A connection from page to page
 *  heeds no policy, so there are none. A web view from 2017 lacks two things the scripts need.
 *  While the user points at a place for a comment, a tap does nothing in the page but say where. */
export const BRIDGE = `(()=>{
for(const name of ['RTCPeerConnection','webkitRTCPeerConnection','RTCDataChannel','RTCIceCandidate','RTCSessionDescription','RTCRtpSender','RTCRtpReceiver','RTCRtpTransceiver'])
  try{Object.defineProperty(window,name,{value:undefined,writable:false,configurable:false})}catch(e){}
if(!window.queueMicrotask)window.queueMicrotask=(run)=>{Promise.resolve().then(run)};
if(!window.ResizeObserver)window.ResizeObserver=class{constructor(run){this.run=()=>run([],this)}
  observe(){window.addEventListener('resize',this.run);setTimeout(this.run)}unobserve(){}disconnect(){window.removeEventListener('resize',this.run)}};
const send=(of,message)=>window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({of,message}));
const port=(of)=>({onmessage:null,start(){},close(){},postMessage(message){send(of,message)}});
const files=port('file'),run=port('run');
const drive=(data,ports=[])=>{const event=new Event('message');
  Object.defineProperties(event,{data:{value:data},source:{value:around},ports:{value:ports}});window.dispatchEvent(event)};
const around={postMessage(message){
  if(message.kettuSandbox==='port-ready')drive({v:1,kind:'transport'},[run]);
  send('page',message)}};
const hide=(name,value)=>Object.defineProperty(window,name,{value,configurable:true,writable:true});
hide('__kettuParent',around);hide('__kettuVfsPort',files);hide('__kettuSandboxNonce','app');
let picking=false,down=null;
const on=(name,take)=>window.addEventListener(name,(e)=>{if(picking){e.stopImmediatePropagation();take(e)}},{capture:true,passive:false});
for(const name of ['click','dblclick','contextmenu','mousedown','mouseup','touchstart','touchend'])on(name,(e)=>{if(name[0]!=='t')e.preventDefault()});
on('pointerdown',(e)=>{down=e.isPrimary?{x:e.clientX,y:e.clientY,at:Date.now()}:null});
on('pointercancel',()=>{down=null});
on('pointerup',(e)=>{const from=down;down=null;
  if(from&&Math.hypot(e.clientX-from.x,e.clientY-from.y)<9&&Date.now()-from.at<700)drive({v:1,kind:'select-pick',x:e.clientX,y:e.clientY})});
hide('__kettuApp',(m)=>{
  if(m.of==='drive'){if(m.message.kind==='select-mode')picking=!!m.message.mode;drive(m.message)}
  else if(m.of==='run')run.onmessage&&run.onmessage({data:m.message});
  else if(files.onmessage)files.onmessage({data:{id:m.id,ok:m.bytes!==undefined,type:m.type,
    bytes:m.bytes===undefined?undefined:Uint8Array.from(atob(m.bytes),c=>c.charCodeAt(0)).buffer}})});
})()`
