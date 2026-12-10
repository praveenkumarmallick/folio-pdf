import {Engine} from './engine.js';
const engine = new Engine();
self.onmessage = ({data:{id,method,args}}) => {
  try {
    const value = engine[method](...args);
    const bytes = value?.png ?? (value instanceof Uint8Array ? value : null);
    self.postMessage({id,value},bytes?[bytes.buffer]:[]);
  } catch (error) { self.postMessage({id,error:error.message}); }
};
self.postMessage({ready:true});
